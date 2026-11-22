// What an agent runs to reach Syka Recorder: the app's own executable in Node
// mode (ELECTRON_RUN_AS_NODE=1) with this script, speaking MCP over stdio. It
// forwards each message to the app's loopback HTTP endpoint and, when the app
// is closed, opens it first. So an agent's config needs no URL, and nobody has
// to keep a port up by hand. Self-contained (no SDK): it is built on its own
// into dist-electron/mcp-stdio.cjs and runs outside the app.

import { spawn } from "node:child_process";
import path from "node:path";
import { createInterface } from "node:readline";
import { DEFAULT_MCP_PORT, MCP_LAUNCH_FLAG, MCP_PORT_ENV, mcpEndpointUrl } from "./settings";

type JsonRpcId = string | number;
type JsonRpcMessage = {
	jsonrpc: "2.0";
	id?: JsonRpcId;
	method?: string;
	params?: unknown;
	result?: unknown;
	error?: unknown;
};

const SESSION_HEADER = "mcp-session-id";
const VERSION_HEADER = "mcp-protocol-version";
/** How long a closed app gets to open and start listening. */
const LAUNCH_TIMEOUT_MS = 45_000;

export type BridgeOptions = {
	url: string;
	/** Opens Syka Recorder; called once, only when nothing answers at `url`. */
	launch(): void;
	write(line: string): void;
	log(message: string): void;
	fetch?: typeof fetch;
	sleep?: (ms: number) => Promise<void>;
	launchTimeoutMs?: number;
};

/** Every server message in a Streamable HTTP reply: one JSON body, or the `data:` lines of an event stream. */
export function parseReply(contentType: string, body: string): JsonRpcMessage[] {
	if (contentType.includes("text/event-stream")) {
		const messages: JsonRpcMessage[] = [];
		for (const event of body.split(/\r?\n\r?\n/)) {
			const data = event
				.split(/\r?\n/)
				.filter((line) => line.startsWith("data:"))
				.map((line) => line.slice(5).trimStart())
				.join("\n");
			if (data) messages.push(...[JSON.parse(data)].flat());
		}
		return messages;
	}
	if (!body.trim()) return [];
	return [JSON.parse(body)].flat();
}

export class McpStdioBridge {
	private readonly options: BridgeOptions;
	private readonly fetch: typeof fetch;
	private readonly sleep: (ms: number) => Promise<void>;
	private ready: Promise<boolean> | null = null;
	private session: string | null = null;
	private protocolVersion: string | null = null;
	/** Replayed when the app restarts and forgets our session. */
	private initialize: JsonRpcMessage | null = null;

	constructor(options: BridgeOptions) {
		this.options = options;
		this.fetch = options.fetch ?? fetch;
		this.sleep = options.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
	}

	/** One line from the agent. Replies go out through `write` as they arrive. */
	async handleLine(line: string): Promise<void> {
		if (!line.trim()) return;
		let message: JsonRpcMessage;
		try {
			message = JSON.parse(line) as JsonRpcMessage;
		} catch {
			this.reply({
				jsonrpc: "2.0",
				id: null as never,
				error: { code: -32700, message: "Parse error" },
			});
			return;
		}
		if (message.method === "initialize") this.initialize = message;
		try {
			if (!(await this.ensureApp())) {
				throw new Error(
					"Syka Recorder no respondió. Abrilo y fijate que «Agentes de IA» esté activado en Ajustes.",
				);
			}
			await this.forward(message, true);
		} catch (error) {
			if (message.id === undefined) {
				this.options.log(`[syka-recorder-mcp] ${String(error)}`);
				return;
			}
			this.reply({
				jsonrpc: "2.0",
				id: message.id,
				error: {
					code: -32000,
					message: error instanceof Error ? error.message : String(error),
				},
			});
		}
	}

	private reply(message: JsonRpcMessage): void {
		this.options.write(`${JSON.stringify(message)}\n`);
	}

	private async answers(): Promise<boolean> {
		try {
			await this.fetch(this.options.url, {
				method: "GET",
				signal: AbortSignal.timeout(1_500),
			});
			return true;
		} catch {
			return false;
		}
	}

	/** Whether the app is listening, opening it once if it is not. */
	private ensureApp(): Promise<boolean> {
		this.ready ??= (async () => {
			if (await this.answers()) return true;
			this.options.log("[syka-recorder-mcp] Opening Syka Recorder…");
			this.options.launch();
			const deadline = Date.now() + (this.options.launchTimeoutMs ?? LAUNCH_TIMEOUT_MS);
			while (Date.now() < deadline) {
				await this.sleep(500);
				if (await this.answers()) return true;
			}
			return false;
		})().then((up) => {
			// Try again next time instead of remembering a failure.
			if (!up) this.ready = null;
			return up;
		});
		return this.ready;
	}

	private async post(message: JsonRpcMessage): Promise<Response> {
		const headers: Record<string, string> = {
			"content-type": "application/json",
			accept: "application/json, text/event-stream",
		};
		if (this.session) headers[SESSION_HEADER] = this.session;
		if (this.protocolVersion) headers[VERSION_HEADER] = this.protocolVersion;
		return this.fetch(this.options.url, {
			method: "POST",
			headers,
			body: JSON.stringify(message),
		});
	}

	private async forward(message: JsonRpcMessage, retry: boolean): Promise<void> {
		const response = await this.post(message);
		// The app restarted and no longer knows our session: start a new one, then resend.
		if (response.status === 404 && this.session && retry && this.initialize) {
			await response.body?.cancel();
			this.session = null;
			if (message.method !== "initialize") {
				await this.reinitialize();
				await this.forward(message, false);
				return;
			}
			await this.forward(message, false);
			return;
		}
		const session = response.headers.get(SESSION_HEADER);
		if (session) this.session = session;
		if (response.status === 202) return;
		const body = await response.text();
		if (!response.ok)
			throw new Error(`Syka Recorder answered ${response.status}: ${body.slice(0, 200)}`);
		for (const reply of parseReply(response.headers.get("content-type") ?? "", body)) {
			if (message.method === "initialize" && reply.id === message.id) {
				const version = (reply.result as { protocolVersion?: unknown } | undefined)
					?.protocolVersion;
				if (typeof version === "string") this.protocolVersion = version;
			}
			this.reply(reply);
		}
	}

	/** A fresh session behind the agent's back: its initialize again, without echoing the reply. */
	private async reinitialize(): Promise<void> {
		const initialize = this.initialize;
		if (!initialize) return;
		const response = await this.post(initialize);
		const session = response.headers.get(SESSION_HEADER);
		if (session) this.session = session;
		await response.text();
		await (await this.post({ jsonrpc: "2.0", method: "notifications/initialized" })).text();
	}
}

/**
 * How to open the app from here. Packaged, this script sits in
 * resources/app.asar.unpacked/dist-electron and the executable is the app;
 * in development the executable is plain Electron and needs the project folder.
 */
export function launchCommand(
	execPath: string,
	scriptDir: string,
): { command: string; args: string[] } {
	const packaged = scriptDir.includes(`app.asar.unpacked`);
	return packaged
		? { command: execPath, args: [MCP_LAUNCH_FLAG] }
		: { command: execPath, args: [path.dirname(scriptDir), MCP_LAUNCH_FLAG] };
}

export function runMcpStdioBridge(): void {
	const raw = Number(process.env[MCP_PORT_ENV]);
	const port = Number.isInteger(raw) && raw >= 1024 && raw <= 65535 ? raw : DEFAULT_MCP_PORT;
	const bridge = new McpStdioBridge({
		url: mcpEndpointUrl(port),
		launch: () => {
			const { command, args } = launchCommand(process.execPath, __dirname);
			const env = { ...process.env };
			delete env.ELECTRON_RUN_AS_NODE;
			spawn(command, args, {
				detached: true,
				stdio: "ignore",
				env,
				windowsHide: false,
			}).unref();
		},
		write: (line) => process.stdout.write(line),
		log: (message) => process.stderr.write(`${message}\n`),
	});
	const lines = createInterface({ input: process.stdin });
	lines.on("line", (line) => void bridge.handleLine(line));
	lines.on("close", () => process.exit(0));
}
