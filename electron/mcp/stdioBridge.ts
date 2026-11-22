// What an agent runs to reach Syka Recorder: the app's own executable in Node
// mode (ELECTRON_RUN_AS_NODE=1) with this script, speaking MCP over stdio. It
// forwards each message to the app's loopback HTTP endpoint and, when the app
// is closed, opens it first. So an agent's config needs no URL, and nobody has
// to keep a port up by hand. Self-contained (no SDK): it is built on its own
// into dist-electron/mcp-stdio.cjs and runs outside the app.
//
// Agents start their MCP servers with every new chat and only ask for the tool
// list. With the app closed, the bridge answers that handshake from a cache of
// the last one the app gave, and opens Syka Recorder only for a real call.

import { spawn } from "node:child_process";
import { mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import os from "node:os";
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

/** What the app answered to `initialize` and `tools/list`: enough to greet an agent without it. */
export type BridgeCache = { initialize: Record<string, unknown>; tools: Record<string, unknown> };

/** The handshake the app answers without anything open: served from the cache while it is closed. */
const HANDSHAKE = new Set(["initialize", "notifications/initialized", "tools/list", "ping"]);

export type BridgeOptions = {
	url: string;
	/** Opens Syka Recorder; called once, only when nothing answers at `url` and a real call needs it. */
	launch(): void;
	/** The last handshake the app gave; without it the first chat opens the app once to learn it. */
	cache?: { read(): BridgeCache | null; write(cache: BridgeCache): void };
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
	/** The handshake was answered from the cache: the app gets the agent's initialize before the first real call. */
	private servedLocally = false;
	/** What the app answered this time, to refresh the cache once both parts arrive. */
	private fresh: Partial<BridgeCache> = {};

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
			if (await this.answerLocally(message)) return;
			if (!(await this.ensureApp())) {
				throw new Error(
					"Syka Recorder no respondió. Abrilo y fijate que «Agentes de IA» esté activado en Ajustes.",
				);
			}
			// The handshake came from the cache: the app has not met this agent yet.
			if (this.servedLocally && this.session === null && message.method !== "initialize") {
				this.servedLocally = false;
				await this.reinitialize();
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

	/**
	 * The handshake from the cache while the app is closed, so a new chat does not open it.
	 * True when the message was answered here.
	 */
	private async answerLocally(message: JsonRpcMessage): Promise<boolean> {
		const method = message.method;
		if (method === undefined || !HANDSHAKE.has(method) || this.session !== null) return false;
		const cache = this.options.cache?.read() ?? null;
		if (cache === null) return false;
		// Always from the cache, also with the app open: asking it first meant a slow or busy app
		// looked closed and got "opened" again, which brought its window to the front.
		this.servedLocally = true;
		if (method === "notifications/initialized") return true;
		if (message.id === undefined) return true;
		if (method === "initialize") {
			const requested = (message.params as { protocolVersion?: unknown } | undefined)
				?.protocolVersion;
			const version =
				typeof requested === "string" ? requested : cache.initialize.protocolVersion;
			if (typeof version === "string") this.protocolVersion = version;
			this.reply({
				jsonrpc: "2.0",
				id: message.id,
				result: { ...cache.initialize, protocolVersion: version },
			});
			return true;
		}
		this.reply({
			jsonrpc: "2.0",
			id: message.id,
			result: method === "tools/list" ? cache.tools : {},
		});
		return true;
	}

	/** Keeps what the app answered to the handshake, for the next chat. */
	private remember(message: JsonRpcMessage, reply: JsonRpcMessage): void {
		if (
			this.options.cache === undefined ||
			reply.id !== message.id ||
			typeof reply.result !== "object" ||
			reply.result === null
		)
			return;
		const result = reply.result as Record<string, unknown>;
		if (message.method === "initialize") this.fresh.initialize = result;
		// Only the first page: the cache answers a plain `tools/list`.
		else if (
			message.method === "tools/list" &&
			(message.params as { cursor?: unknown } | undefined)?.cursor === undefined
		)
			this.fresh.tools = result;
		else return;
		if (this.fresh.initialize !== undefined && this.fresh.tools !== undefined) {
			this.options.cache.write({
				initialize: this.fresh.initialize,
				tools: this.fresh.tools,
			});
		}
	}

	private reply(message: JsonRpcMessage): void {
		this.options.write(`${JSON.stringify(message)}\n`);
	}

	/**
	 * Whether the app is there. A slow answer still means it is open (busy recording or
	 * exporting): only a refused connection means it is closed and has to be opened.
	 */
	private async answers(): Promise<boolean> {
		try {
			await this.fetch(this.options.url, {
				method: "GET",
				signal: AbortSignal.timeout(1_500),
			});
			return true;
		} catch (error) {
			const name = error instanceof Error ? error.name : "";
			return name === "TimeoutError" || name === "AbortError";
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
			this.remember(message, reply);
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

/**
 * The handshake cache on disk, tied to this build of the bridge: after an update
 * the tool list may have changed, so the first chat asks the app again.
 */
export function fileCache(file: string, build: string): NonNullable<BridgeOptions["cache"]> {
	return {
		read: () => {
			try {
				const saved = JSON.parse(readFileSync(file, "utf8")) as {
					build?: unknown;
				} & Partial<BridgeCache>;
				return saved.build === build && saved.initialize && saved.tools
					? { initialize: saved.initialize, tools: saved.tools }
					: null;
			} catch {
				return null;
			}
		},
		write: (cache) => {
			try {
				mkdirSync(path.dirname(file), { recursive: true });
				writeFileSync(file, JSON.stringify({ build, ...cache }));
			} catch {
				// Without a cache the next chat just opens the app, as before.
			}
		},
	};
}

/**
 * Where the handshake cache lives. Agents start MCP servers with a trimmed environment
 * (Claude Code leaves LOCALAPPDATA out), so on Windows the folder also comes from the home
 * folder: otherwise each bridge looked elsewhere, found no cache and opened the app.
 */
export function handshakeCacheDir(
	env: NodeJS.ProcessEnv,
	platform: NodeJS.Platform,
	home: string,
): string {
	if (env.LOCALAPPDATA) return env.LOCALAPPDATA;
	return platform === "win32" ? path.join(home, "AppData", "Local") : path.join(home, ".cache");
}

/** This script's build, from its own file: an update replaces it. */
function bridgeBuild(): string {
	try {
		const info = statSync(__filename);
		return `${process.execPath}|${info.size}|${Math.round(info.mtimeMs)}`;
	} catch {
		return process.execPath;
	}
}

export function runMcpStdioBridge(): void {
	const raw = Number(process.env[MCP_PORT_ENV]);
	const port = Number.isInteger(raw) && raw >= 1024 && raw <= 65535 ? raw : DEFAULT_MCP_PORT;
	const cacheDir = handshakeCacheDir(process.env, process.platform, os.homedir());
	const bridge = new McpStdioBridge({
		url: mcpEndpointUrl(port),
		cache: fileCache(path.join(cacheDir, "SykaRecorder", "mcp-handshake.json"), bridgeBuild()),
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
