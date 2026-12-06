import { createServer } from "node:net";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import manifest from "./manifest.json";
import {
	type BridgeManifest,
	launchCommand,
	launchEnv,
	McpStdioBridge,
	parseReply,
	probePort,
	SUPPORTED_PROTOCOL_VERSIONS,
} from "./stdioBridge";
import { SUPPORTED_PROTOCOL_VERSIONS as SDK_VERSIONS } from "@modelcontextprotocol/sdk/types.js";

const URL = "http://127.0.0.1:4171/mcp";
const MANIFEST: BridgeManifest = {
	instructions: "Records the screen.",
	capabilities: { tools: { listChanged: true } },
	tools: [{ name: "status", inputSchema: { type: "object" } }],
};

function json(body: unknown, headers: Record<string, string> = {}, status = 200): Response {
	return new Response(JSON.stringify(body), {
		status,
		headers: { "content-type": "application/json", ...headers },
	});
}

/** A fake app: closed until launched, numbering its sessions, answering every call with ok. */
function setup(
	options: {
		open?: boolean;
		launches?: boolean;
		launchTimeoutMs?: number;
		stream?: boolean;
	} = {},
) {
	const lines: string[] = [];
	const posted: Array<{ method: string | undefined; session: string | undefined }> = [];
	const versions: Array<string | undefined> = [];
	const calls: Array<Record<string, unknown>> = [];
	const deleted: string[] = [];
	const app = { open: options.open ?? false, sessions: 0, live: new Set<string>() };
	const launch = vi.fn(() => {
		if (options.launches !== false) app.open = true;
	});
	const probe = vi.fn(async () => app.open);
	const fetch = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
		if (!app.open) throw new TypeError("fetch failed");
		const headers = (init?.headers ?? {}) as Record<string, string>;
		const session = headers["mcp-session-id"];
		if (init?.method === "DELETE") {
			deleted.push(session ?? "");
			return new Response(null, { status: 200 });
		}
		const body = JSON.parse(String(init?.body));
		posted.push({ method: body.method, session });
		versions.push(headers["mcp-protocol-version"]);
		if (body.method === "initialize") {
			const id = `s${++app.sessions}`;
			app.live.add(id);
			return json(
				{ jsonrpc: "2.0", id: body.id, result: { protocolVersion: "2025-06-18" } },
				{ "mcp-session-id": id },
			);
		}
		if (session === undefined || !app.live.has(session))
			return new Response("gone", { status: 404 });
		if (body.method === "notifications/initialized") return new Response(null, { status: 202 });
		calls.push(body);
		const result = { jsonrpc: "2.0", id: body.id, result: { content: [], session } };
		if (!options.stream) return json(result);
		// A tool reporting progress over an event stream, split mid-event as a socket would.
		const token = body.params?._meta?.progressToken;
		const events = [
			{
				jsonrpc: "2.0",
				method: "notifications/progress",
				params: { progressToken: token, progress: 50 },
			},
			result,
		]
			.map(
				(event) => `event: message
data: ${JSON.stringify(event)}

`,
			)
			.join("");
		const encoder = new TextEncoder();
		const middle = Math.floor(events.length / 2);
		return new Response(
			new ReadableStream({
				start(controller) {
					controller.enqueue(encoder.encode(events.slice(0, middle)));
					controller.enqueue(encoder.encode(events.slice(middle)));
					controller.close();
				},
			}),
			{ status: 200, headers: { "content-type": "text/event-stream" } },
		);
	});
	const bridge = new McpStdioBridge({
		url: URL,
		manifest: MANIFEST,
		version: "1.4.6",
		launch,
		probe,
		write: (line) => lines.push(line),
		log: () => undefined,
		fetch: fetch as unknown as typeof globalThis.fetch,
		sleep: async () => undefined,
		launchTimeoutMs: options.launchTimeoutMs ?? 5_000,
	});
	const replies = () => lines.map((line) => JSON.parse(line));
	const send = (message: Record<string, unknown>) =>
		bridge.handleLine(JSON.stringify({ jsonrpc: "2.0", ...message }));
	return { app, bridge, launch, probe, fetch, posted, versions, calls, deleted, replies, send };
}

const initialize = {
	id: 1,
	method: "initialize",
	params: { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "claude" } },
};
const call = (id: number) => ({
	id,
	method: "tools/call",
	params: { name: "status", arguments: {} },
});

describe("stdio bridge", () => {
	it("reads JSON and event-stream replies", () => {
		expect(parseReply("application/json", '{"jsonrpc":"2.0","id":1,"result":{}}')).toHaveLength(
			1,
		);
		expect(
			parseReply(
				"text/event-stream",
				'event: message\ndata: {"jsonrpc":"2.0","id":2,"result":{"ok":true}}\n\n',
			),
		).toEqual([{ jsonrpc: "2.0", id: 2, result: { ok: true } }]);
	});

	it("a new chat is greeted by the bridge alone: the app is not asked, probed or opened", async () => {
		const { launch, probe, fetch, replies, send } = setup();
		await send(initialize);
		await send({ method: "notifications/initialized" });
		await send({ id: 2, method: "tools/list" });
		await send({ id: 3, method: "ping" });
		await send({ id: 4, method: "resources/list" });
		await send({ id: 5, method: "prompts/list" });
		expect(launch).not.toHaveBeenCalled();
		expect(probe).not.toHaveBeenCalled();
		expect(fetch).not.toHaveBeenCalled();
		expect(replies()).toEqual([
			{
				jsonrpc: "2.0",
				id: 1,
				result: {
					protocolVersion: "2025-03-26",
					capabilities: { tools: { listChanged: true } },
					serverInfo: { name: "syka-recorder", title: "Syka Recorder", version: "1.4.6" },
					instructions: "Records the screen.",
				},
			},
			{ jsonrpc: "2.0", id: 2, result: { tools: MANIFEST.tools } },
			{ jsonrpc: "2.0", id: 3, result: {} },
			{ jsonrpc: "2.0", id: 4, result: { resources: [] } },
			{ jsonrpc: "2.0", id: 5, result: { prompts: [] } },
		]);
	});

	it("something unknown without the app is refused, without opening it", async () => {
		const { launch, replies, send } = setup();
		await send(initialize);
		await send({ id: 2, method: "logging/setLevel", params: { level: "info" } });
		expect(launch).not.toHaveBeenCalled();
		expect(replies().at(-1).error.code).toBe(-32601);
	});

	it("a tool call opens the closed app, introduces the agent and runs", async () => {
		const { launch, posted, replies, send } = setup();
		await send(initialize);
		await send(call(2));
		expect(launch).toHaveBeenCalledTimes(1);
		expect(posted).toEqual([
			{ method: "initialize", session: undefined },
			{ method: "notifications/initialized", session: "s1" },
			{ method: "tools/call", session: "s1" },
		]);
		expect(replies().at(-1)).toEqual({
			jsonrpc: "2.0",
			id: 2,
			result: { content: [], session: "s1" },
		});
	});

	it("with the app open, a call uses it without opening it again", async () => {
		const { launch, replies, send } = setup({ open: true });
		await send(initialize);
		await send(call(2));
		await send(call(3));
		expect(launch).not.toHaveBeenCalled();
		expect(replies().map((reply) => reply.id)).toEqual([1, 2, 3]);
	});

	it("calls at the same time open the app once and share one session", async () => {
		const { app, launch, replies, send } = setup();
		await send(initialize);
		await Promise.all([send(call(2)), send(call(3))]);
		expect(launch).toHaveBeenCalledTimes(1);
		expect(app.sessions).toBe(1);
		expect(replies().filter((reply) => reply.result?.session === "s1")).toHaveLength(2);
	});

	it("when the app closed itself between calls, the next call opens it again", async () => {
		const { app, launch, replies, send } = setup();
		await send(initialize);
		await send(call(2));
		app.open = false;
		app.live.clear();
		await send(call(3));
		expect(launch).toHaveBeenCalledTimes(2);
		expect(replies().at(-1)).toEqual({
			jsonrpc: "2.0",
			id: 3,
			result: { content: [], session: "s2" },
		});
	});

	it("when the app restarted and forgot the session, it opens a new one and resends", async () => {
		const { app, launch, replies, send } = setup({ open: true });
		await send(initialize);
		await send(call(2));
		app.live.clear();
		await send(call(3));
		expect(launch).not.toHaveBeenCalled();
		expect(replies().at(-1).result.session).toBe("s2");
	});

	it("answers with an error the agent can show when the app never comes up", async () => {
		const { replies, send } = setup({ launches: false, launchTimeoutMs: 0 });
		await send(initialize);
		await send(call(2));
		expect(replies().at(-1).error.message).toContain("Syka Recorder no respondió");
	});

	it("when the chat ends it tells the app, so an app it opened can close", async () => {
		const { bridge, deleted, send } = setup();
		await send(initialize);
		await bridge.close();
		expect(deleted).toEqual([]);
		await send(call(2));
		await bridge.close();
		expect(deleted).toEqual(["s1"]);
	});

	it("offers only a protocol version the app speaks, and tells the app the same one", async () => {
		expect(SUPPORTED_PROTOCOL_VERSIONS).toEqual(SDK_VERSIONS);
		const { versions, replies, send } = setup({ open: true });
		await send({
			...initialize,
			params: { ...initialize.params, protocolVersion: "2099-01-01" },
		});
		expect(replies()[0].result.protocolVersion).toBe(SDK_VERSIONS[0]);
		await send(call(2));
		expect(replies().at(-1).result.session).toBe("s1");
		expect(new Set(versions)).toEqual(new Set([SDK_VERSIONS[0]]));
	});

	it("asks for progress on a tool call so a long export keeps talking, and keeps it from the agent", async () => {
		const { calls, replies, send } = setup({ open: true, stream: true });
		await send(initialize);
		await send(call(2));
		expect(calls[0]).toMatchObject({
			params: { _meta: { progressToken: "syka-recorder-bridge:2" } },
		});
		expect(replies().slice(1)).toEqual([
			{ jsonrpc: "2.0", id: 2, result: { content: [], session: "s1" } },
		]);
	});

	it("passes progress on when the agent asked for it", async () => {
		const { calls, replies, send } = setup({ open: true, stream: true });
		await send(initialize);
		await send({
			...call(2),
			params: { name: "status", arguments: {}, _meta: { progressToken: 7 } },
		});
		expect(calls[0]).toMatchObject({ params: { _meta: { progressToken: 7 } } });
		expect(
			replies()
				.slice(1)
				.map((reply) => reply.method ?? reply.id),
		).toEqual(["notifications/progress", 2]);
	});

	it("opens the packaged app by itself and the development one with its folder", () => {
		expect(
			launchCommand(
				"C:\\Apps\\Syka Recorder.exe",
				"C:\\Apps\\resources\\app.asar.unpacked\\dist-electron",
			),
		).toEqual({ command: "C:\\Apps\\Syka Recorder.exe", args: ["--mcp-launch"] });
		expect(launchCommand("electron.exe", "B:\\repo\\dist-electron").args).toEqual([
			"B:\\repo",
			"--mcp-launch",
		]);
	});

	it("opens the app with a whole environment even when the agent trimmed it", () => {
		const env = launchEnv(
			{ PATH: "x", ELECTRON_RUN_AS_NODE: "1", TEMP: "D:/t" },
			"win32",
			"C:/Users/a",
		);
		expect(env.ELECTRON_RUN_AS_NODE).toBeUndefined();
		expect(env.TEMP).toBe("D:/t");
		expect(env.LOCALAPPDATA).toBe(path.join("C:/Users/a", "AppData", "Local"));
		expect(env.APPDATA).toBe(path.join("C:/Users/a", "AppData", "Roaming"));
	});

	it("knows whether something listens on the port", async () => {
		const server = createServer((socket) => socket.end());
		await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
		const { port } = server.address() as { port: number };
		expect(await probePort("127.0.0.1", port)).toBe(true);
		await new Promise<void>((resolve) => server.close(() => resolve()));
		expect(await probePort("127.0.0.1", port)).toBe(false);
	});

	it("ships the app's real tools", () => {
		const names = (manifest.tools as Array<{ name: string }>).map((tool) => tool.name);
		expect(names).toContain("status");
		expect(names).toContain("start_recording");
		expect(manifest.instructions).toContain("Syka Recorder");
	});
});
