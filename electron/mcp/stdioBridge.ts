// What an agent runs to reach Syka Recorder: the app's own executable in Node
// mode (ELECTRON_RUN_AS_NODE=1) with this script, speaking MCP over stdio.
//
// Agents start every MCP server they know with each new chat, so the bridge
// must not need the app to say hello. It carries the server's description and
// tool list (manifest.json, written from the real tools at build time) and
// answers the whole handshake by itself. Only a tool call reaches the app: the
// bridge opens it then if it is closed, and forwards the call to its loopback
// HTTP endpoint. An app opened that way closes itself once the agents are done
// (see agentLifetime.ts); the next call opens it again.

import { spawn } from "node:child_process";
import { connect } from "node:net";
import os from "node:os";
import path from "node:path";
import { createInterface } from "node:readline";
import manifest from "./manifest.json";
import { SERVER_NAME, SERVER_TITLE } from "./serverInfo";
import {
	DEFAULT_MCP_PORT,
	MCP_HOST,
	MCP_LAUNCH_FLAG,
	MCP_PORT_ENV,
	mcpEndpointUrl,
} from "./settings";

type JsonRpcId = string | number;
type JsonRpcMessage = {
	jsonrpc: "2.0";
	id?: JsonRpcId;
	method?: string;
	params?: unknown;
	result?: unknown;
	error?: unknown;
};

/** What the bridge says about the server without asking the app. */
export type BridgeManifest = {
	instructions: string;
	capabilities: Record<string, unknown>;
	tools: unknown[];
};

const SESSION_HEADER = "mcp-session-id";
const VERSION_HEADER = "mcp-protocol-version";
/** The versions the app's MCP SDK speaks, newest first (a test keeps them in step with the SDK). */
export const SUPPORTED_PROTOCOL_VERSIONS = [
	"2025-11-25",
	"2025-06-18",
	"2025-03-26",
	"2024-11-05",
	"2024-10-07",
];
const LATEST_PROTOCOL_VERSION = SUPPORTED_PROTOCOL_VERSIONS[0];
/**
 * Asked on tool calls the agent sent without one, so the app streams progress
 * and a long export is not cut by fetch's 5-minute silence limit. Those
 * notifications are not passed on: the agent did not ask for them.
 */
const BRIDGE_PROGRESS_PREFIX = "syka-recorder-bridge:";
/** How long a closed app gets to open and start listening. */
const LAUNCH_TIMEOUT_MS = 45_000;

/** Lists the app has nothing in: answered here so they never open it. */
const EMPTY_LISTS: Record<string, Record<string, unknown[]>> = {
	"resources/list": { resources: [] },
	"resources/templates/list": { resourceTemplates: [] },
	"prompts/list": { prompts: [] },
};

export type BridgeOptions = {
	url: string;
	manifest: BridgeManifest;
	/** The app's version, shown to agents as the server version. */
	version: string;
	/** Opens Syka Recorder; called only when a tool call needs it and nothing is listening. */
	launch(): void;
	/** Whether something listens on the app's port. A busy app that answers slowly still counts. */
	probe(): Promise<boolean>;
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

/** The app stopped listening (it closed itself, or crashed) while we held a session. */
class AppGone extends Error {}

export class McpStdioBridge {
	private readonly options: BridgeOptions;
	private readonly fetch: typeof fetch;
	private readonly sleep: (ms: number) => Promise<void>;
	/** The agent's own initialize, replayed to the app whenever a session has to be opened. */
	private initialize: JsonRpcMessage | null = null;
	private protocolVersion: string | null = null;
	private session: string | null = null;
	private connecting: Promise<void> | null = null;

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
		try {
			if (this.answerLocally(message)) return;
			if (message.id === undefined) {
				// A notification (cancelled, progress…): only the app's session cares, and only if there is one.
				if (this.session !== null) await this.forward(message).catch(() => undefined);
				return;
			}
			await this.call(message);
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

	/** The agent hung up: tell the app this session is over, so an app it opened can close. */
	async close(): Promise<void> {
		const session = this.session;
		this.session = null;
		if (session === null) return;
		const headers: Record<string, string> = { [SESSION_HEADER]: session };
		if (this.protocolVersion) headers[VERSION_HEADER] = this.protocolVersion;
		try {
			const response = await this.fetch(this.options.url, {
				method: "DELETE",
				headers,
				signal: AbortSignal.timeout(1_500),
			});
			await response.body?.cancel();
		} catch {
			// The app is gone already; nothing to tell.
		}
	}

	/**
	 * Everything except a tool call, answered here from the manifest, so a new chat
	 * never touches the app. True when the message was handled.
	 */
	private answerLocally(message: JsonRpcMessage): boolean {
		const { method, id } = message;
		if (method === undefined) return id === undefined;
		if (method === "initialize") {
			this.initialize = message;
			const requested = (message.params as { protocolVersion?: unknown } | undefined)
				?.protocolVersion;
			// The same choice the app's SDK makes: a version it does not speak gets the newest it does.
			const version =
				typeof requested === "string" && SUPPORTED_PROTOCOL_VERSIONS.includes(requested)
					? requested
					: LATEST_PROTOCOL_VERSION;
			this.protocolVersion = version;
			if (id !== undefined)
				this.reply({
					jsonrpc: "2.0",
					id,
					result: {
						protocolVersion: version,
						capabilities: this.options.manifest.capabilities,
						serverInfo: {
							name: SERVER_NAME,
							title: SERVER_TITLE,
							version: this.options.version,
						},
						instructions: this.options.manifest.instructions,
					},
				});
			return true;
		}
		if (method === "notifications/initialized") return true;
		if (id === undefined) return false;
		if (method === "ping") {
			this.reply({ jsonrpc: "2.0", id, result: {} });
			return true;
		}
		if (method === "tools/list") {
			this.reply({ jsonrpc: "2.0", id, result: { tools: this.options.manifest.tools } });
			return true;
		}
		const empty = EMPTY_LISTS[method];
		if (empty) {
			this.reply({ jsonrpc: "2.0", id, result: empty });
			return true;
		}
		if (method !== "tools/call" && this.session === null) {
			this.reply({
				jsonrpc: "2.0",
				id,
				error: { code: -32601, message: `Method not found: ${method}` },
			});
			return true;
		}
		return false;
	}

	/** A request for the app: opened if needed, and opened again once if it closed meanwhile. */
	private async call(message: JsonRpcMessage): Promise<void> {
		const request = withProgressToken(message);
		for (let attempt = 0; ; attempt++) {
			await this.connect();
			try {
				await this.forward(request);
				return;
			} catch (error) {
				if (!(error instanceof AppGone) || attempt > 0) throw error;
				this.session = null;
			}
		}
	}

	/** A session with the app, opening the app first when nothing listens. */
	private connect(): Promise<void> {
		if (this.session !== null) return Promise.resolve();
		this.connecting ??= (async () => {
			if (!(await this.options.probe())) {
				this.options.log("[syka-recorder-mcp] Opening Syka Recorder for a tool call…");
				this.options.launch();
				const deadline = Date.now() + (this.options.launchTimeoutMs ?? LAUNCH_TIMEOUT_MS);
				let up = false;
				while (!up && Date.now() < deadline) {
					await this.sleep(500);
					up = await this.options.probe();
				}
				if (!up)
					throw new Error(
						"Syka Recorder no respondió. Abrilo y fijate que «Agentes de IA» esté activado en Ajustes.",
					);
			}
			await this.openSession();
		})().finally(() => {
			this.connecting = null;
		});
		return this.connecting;
	}

	/** The agent's initialize again, for the app, without echoing the reply. */
	private async openSession(): Promise<void> {
		const initialize = this.initialize ?? {
			jsonrpc: "2.0" as const,
			id: "syka-recorder-bridge",
			method: "initialize",
			params: {
				protocolVersion: LATEST_PROTOCOL_VERSION,
				capabilities: {},
				clientInfo: { name: "syka-recorder-bridge", version: this.options.version },
			},
		};
		const response = await this.post(initialize);
		const body = await response.text();
		const session = response.headers.get(SESSION_HEADER);
		if (!response.ok || !session)
			throw new Error(`Syka Recorder answered ${response.status}: ${body.slice(0, 200)}`);
		this.session = session;
		const ready = await this.post({ jsonrpc: "2.0", method: "notifications/initialized" });
		await ready.text();
	}

	private reply(message: JsonRpcMessage): void {
		this.options.write(`${JSON.stringify(message)}\n`);
	}

	private async post(message: JsonRpcMessage): Promise<Response> {
		const headers: Record<string, string> = {
			"content-type": "application/json",
			accept: "application/json, text/event-stream",
		};
		if (this.session) headers[SESSION_HEADER] = this.session;
		if (this.protocolVersion) headers[VERSION_HEADER] = this.protocolVersion;
		try {
			return await this.fetch(this.options.url, {
				method: "POST",
				headers,
				body: JSON.stringify(message),
			});
		} catch (error) {
			throw new AppGone(String(error));
		}
	}

	private async forward(message: JsonRpcMessage): Promise<void> {
		const response = await this.post(message);
		// The app restarted and no longer knows our session: open a new one and resend.
		if (response.status === 404 && this.session) {
			await response.body?.cancel();
			throw new AppGone("Session not found");
		}
		const session = response.headers.get(SESSION_HEADER);
		if (session) this.session = session;
		if (response.status === 202) return;
		if (!response.ok) {
			const body = await response.text();
			throw new Error(`Syka Recorder answered ${response.status}: ${body.slice(0, 200)}`);
		}
		const type = response.headers.get("content-type") ?? "";
		if (!type.includes("text/event-stream") || !response.body) {
			for (const reply of parseReply(type, await response.text())) this.relay(reply);
			return;
		}
		// Each event as it arrives, so progress reaches the agent while the tool runs.
		const decoder = new TextDecoder();
		let buffer = "";
		for await (const chunk of response.body as unknown as AsyncIterable<Uint8Array>) {
			buffer += decoder.decode(chunk, { stream: true });
			const events = buffer.split(/\r?\n\r?\n/);
			buffer = events.pop() ?? "";
			for (const event of events)
				for (const reply of parseReply(type, event)) this.relay(reply);
		}
		buffer += decoder.decode();
		for (const reply of parseReply(type, buffer)) this.relay(reply);
	}

	private relay(message: JsonRpcMessage): void {
		const token = (message.params as { progressToken?: unknown } | undefined)?.progressToken;
		if (
			message.method === "notifications/progress" &&
			typeof token === "string" &&
			token.startsWith(BRIDGE_PROGRESS_PREFIX)
		)
			return;
		this.reply(message);
	}
}

/** A tool call with a progress token of ours when the agent sent none. */
function withProgressToken(message: JsonRpcMessage): JsonRpcMessage {
	if (message.method !== "tools/call" || message.id === undefined) return message;
	const params = (message.params ?? {}) as { _meta?: Record<string, unknown> };
	if (params._meta?.progressToken !== undefined) return message;
	return {
		...message,
		params: {
			...params,
			_meta: { ...params._meta, progressToken: `${BRIDGE_PROGRESS_PREFIX}${message.id}` },
		},
	};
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

/**
 * The environment the app opens with. Agents start MCP servers with a trimmed one
 * (Claude Code leaves out LOCALAPPDATA, TEMP…), and the app should not inherit
 * that: what is missing comes back from the home folder.
 */
export function launchEnv(
	env: NodeJS.ProcessEnv,
	platform: NodeJS.Platform,
	home: string,
): NodeJS.ProcessEnv {
	const next: NodeJS.ProcessEnv = { ...env };
	delete next.ELECTRON_RUN_AS_NODE;
	if (platform !== "win32") return next;
	const defaults: Record<string, string> = {
		USERPROFILE: home,
		APPDATA: path.join(home, "AppData", "Roaming"),
		LOCALAPPDATA: path.join(home, "AppData", "Local"),
		TEMP: path.join(home, "AppData", "Local", "Temp"),
		TMP: path.join(home, "AppData", "Local", "Temp"),
	};
	for (const [key, value] of Object.entries(defaults)) next[key] ||= value;
	return next;
}

/** Something listens on the port: connected, or too slow to say no (busy, not closed). */
export function probePort(host: string, port: number, timeoutMs = 1_500): Promise<boolean> {
	return new Promise((resolve) => {
		const socket = connect({ host, port });
		const done = (open: boolean) => {
			socket.destroy();
			resolve(open);
		};
		socket.setTimeout(timeoutMs, () => done(true));
		socket.once("connect", () => done(true));
		socket.once("error", () => done(false));
	});
}

declare const __SYKA_RECORDER_VERSION__: string | undefined;

export function runMcpStdioBridge(): void {
	const raw = Number(process.env[MCP_PORT_ENV]);
	const port = Number.isInteger(raw) && raw >= 1024 && raw <= 65535 ? raw : DEFAULT_MCP_PORT;
	const bridge = new McpStdioBridge({
		url: mcpEndpointUrl(port),
		manifest: manifest as BridgeManifest,
		version: typeof __SYKA_RECORDER_VERSION__ === "string" ? __SYKA_RECORDER_VERSION__ : "dev",
		probe: () => probePort(MCP_HOST, port),
		launch: () => {
			const { command, args } = launchCommand(process.execPath, __dirname);
			spawn(command, args, {
				detached: true,
				stdio: "ignore",
				env: launchEnv(process.env, process.platform, os.homedir()),
				windowsHide: false,
			}).unref();
		},
		write: (line) => process.stdout.write(line),
		log: (message) => process.stderr.write(`${message}\n`),
	});
	const lines = createInterface({ input: process.stdin });
	lines.on("line", (line) => void bridge.handleLine(line));
	// The chat ended: nobody is left to read a reply, so only say goodbye to the app.
	lines.on("close", () => void bridge.close().finally(() => process.exit(0)));
}
