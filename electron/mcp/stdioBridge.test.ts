import { describe, expect, it, vi } from "vitest";
import { mkdtempSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import {
	type BridgeCache,
	fileCache,
	handshakeCacheDir,
	launchCommand,
	McpStdioBridge,
	parseReply,
} from "./stdioBridge";

const URL = "http://127.0.0.1:4171/mcp";

function json(body: unknown, headers: Record<string, string> = {}, status = 200): Response {
	return new Response(JSON.stringify(body), {
		status,
		headers: { "content-type": "application/json", ...headers },
	});
}

function setup(
	answer: (init: RequestInit) => Response,
	up = true,
	cache?: { value: BridgeCache | null },
) {
	const lines: string[] = [];
	const launch = vi.fn();
	let listening = up;
	const fetch = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
		if (!listening) throw new Error("ECONNREFUSED");
		if (!init || init.method === "GET") return new Response("", { status: 405 });
		return answer(init);
	});
	const bridge = new McpStdioBridge({
		url: URL,
		launch: () => {
			launch();
			listening = true;
		},
		write: (line) => lines.push(line),
		log: () => undefined,
		fetch: fetch as unknown as typeof globalThis.fetch,
		sleep: async () => undefined,
		launchTimeoutMs: 5_000,
		...(cache === undefined
			? {}
			: {
					cache: {
						read: () => cache.value,
						write: (next: BridgeCache) => {
							cache.value = next;
						},
					},
				}),
	});
	const replies = () => lines.map((line) => JSON.parse(line));
	return { bridge, launch, fetch, replies };
}

const initialize = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: {} });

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

	it("forwards a request and keeps the session for the next ones", async () => {
		const { bridge, replies, fetch, launch } = setup((init) =>
			JSON.parse(String(init.body)).method === "initialize"
				? json(
						{ jsonrpc: "2.0", id: 1, result: { protocolVersion: "2025-06-18" } },
						{ "mcp-session-id": "s1" },
					)
				: json({ jsonrpc: "2.0", id: 2, result: { tools: [] } }),
		);
		await bridge.handleLine(initialize);
		await bridge.handleLine(JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/list" }));
		expect(replies().map((reply) => reply.id)).toEqual([1, 2]);
		const last = fetch.mock.calls.at(-1)?.[1] as RequestInit;
		expect(last.headers).toMatchObject({
			"mcp-session-id": "s1",
			"mcp-protocol-version": "2025-06-18",
		});
		expect(launch).not.toHaveBeenCalled();
	});

	it("opens the app when nothing answers, once", async () => {
		const { bridge, launch, replies } = setup(
			() => json({ jsonrpc: "2.0", id: 1, result: {} }, { "mcp-session-id": "s1" }),
			false,
		);
		await Promise.all([bridge.handleLine(initialize), bridge.handleLine(initialize)]);
		expect(launch).toHaveBeenCalledTimes(1);
		expect(replies()).toHaveLength(2);
	});

	it("starts a new session when the app restarted", async () => {
		let sessions = 0;
		const { bridge, replies } = setup((init) => {
			const headers = init.headers as Record<string, string>;
			const body = JSON.parse(String(init.body));
			if (body.method === "initialize")
				return json(
					{ jsonrpc: "2.0", id: body.id, result: {} },
					{ "mcp-session-id": `s${++sessions}` },
				);
			if (body.method === "notifications/initialized")
				return new Response(null, { status: 202 });
			if (headers["mcp-session-id"] === "s1") return new Response("gone", { status: 404 });
			return json({ jsonrpc: "2.0", id: body.id, result: { ok: true } });
		});
		await bridge.handleLine(initialize);
		await bridge.handleLine(JSON.stringify({ jsonrpc: "2.0", id: 7, method: "tools/call" }));
		expect(sessions).toBe(2);
		expect(replies().at(-1)).toEqual({ jsonrpc: "2.0", id: 7, result: { ok: true } });
	});

	it("answers with an error the agent can show when the app never comes up", async () => {
		const lines: string[] = [];
		const bridge = new McpStdioBridge({
			url: URL,
			launch: () => undefined,
			write: (line) => lines.push(line),
			log: () => undefined,
			fetch: (async () => {
				throw new Error("ECONNREFUSED");
			}) as unknown as typeof fetch,
			sleep: async () => undefined,
			launchTimeoutMs: 0,
		});
		await bridge.handleLine(initialize);
		expect(JSON.parse(lines[0]).error.message).toContain("Syka Recorder no respondió");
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

	it("greets a new chat from the cache without opening the app, and opens it for a real call", async () => {
		const cache = {
			value: {
				initialize: {
					protocolVersion: "2025-06-18",
					capabilities: { tools: {} },
					serverInfo: { name: "Syka Recorder", version: "1.4.5" },
				},
				tools: { tools: [{ name: "status" }] },
			} as BridgeCache | null,
		};
		const posted: string[] = [];
		const { bridge, launch, replies } = setup(
			(init) => {
				const body = JSON.parse(String(init.body));
				posted.push(body.method);
				if (body.method === "initialize")
					return json(
						{ jsonrpc: "2.0", id: body.id, result: {} },
						{ "mcp-session-id": "s1" },
					);
				if (body.method === "notifications/initialized")
					return new Response(null, { status: 202 });
				return json({ jsonrpc: "2.0", id: body.id, result: { content: [] } });
			},
			false,
			cache,
		);
		await bridge.handleLine(
			JSON.stringify({
				jsonrpc: "2.0",
				id: 1,
				method: "initialize",
				params: { protocolVersion: "2025-03-26" },
			}),
		);
		await bridge.handleLine(
			JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }),
		);
		await bridge.handleLine(JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/list" }));
		expect(launch).not.toHaveBeenCalled();
		expect(replies()).toEqual([
			{
				jsonrpc: "2.0",
				id: 1,
				result: {
					protocolVersion: "2025-03-26",
					capabilities: { tools: {} },
					serverInfo: { name: "Syka Recorder", version: "1.4.5" },
				},
			},
			{ jsonrpc: "2.0", id: 2, result: { tools: [{ name: "status" }] } },
		]);
		await bridge.handleLine(
			JSON.stringify({
				jsonrpc: "2.0",
				id: 3,
				method: "tools/call",
				params: { name: "status" },
			}),
		);
		expect(launch).toHaveBeenCalledTimes(1);
		// The app meets the agent first (its own initialize), then gets the call.
		expect(posted).toEqual(["initialize", "notifications/initialized", "tools/call"]);
		expect(replies().at(-1)).toEqual({ jsonrpc: "2.0", id: 3, result: { content: [] } });
	});

	it("with the app open it answers itself, and the cache learns its handshake", async () => {
		const cache = { value: null as BridgeCache | null };
		const { bridge } = setup(
			(init) => {
				const body = JSON.parse(String(init.body));
				if (body.method === "initialize")
					return json(
						{ jsonrpc: "2.0", id: body.id, result: { protocolVersion: "2025-06-18" } },
						{ "mcp-session-id": "s1" },
					);
				return json({
					jsonrpc: "2.0",
					id: body.id,
					result: { tools: [{ name: "export_mp4" }] },
				});
			},
			true,
			cache,
		);
		await bridge.handleLine(initialize);
		await bridge.handleLine(JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/list" }));
		expect(cache.value).toEqual({
			initialize: { protocolVersion: "2025-06-18" },
			tools: { tools: [{ name: "export_mp4" }] },
		});
	});

	it("the cache on disk belongs to one build: after an update it asks the app again", () => {
		const file = path.join(mkdtempSync(path.join(os.tmpdir(), "bridge-")), "cache.json");
		const saved = { initialize: { protocolVersion: "x" }, tools: { tools: [] } };
		fileCache(file, "build-1").write(saved);
		expect(fileCache(file, "build-1").read()).toEqual(saved);
		expect(fileCache(file, "build-2").read()).toBeNull();
	});

	it("with a cache it greets from there even when the app is open, without touching it", async () => {
		const cache = {
			value: {
				initialize: { protocolVersion: "2025-06-18" },
				tools: { tools: [{ name: "status" }] },
			} as BridgeCache | null,
		};
		const { bridge, fetch, launch, replies } = setup(() => json({}), true, cache);
		await bridge.handleLine(initialize);
		await bridge.handleLine(JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/list" }));
		expect(replies().map((reply) => reply.id)).toEqual([1, 2]);
		expect(fetch).not.toHaveBeenCalled();
		expect(launch).not.toHaveBeenCalled();
	});

	it("a busy app that answers slowly counts as open: it is not opened again", async () => {
		const lines: string[] = [];
		const launch = vi.fn();
		const bridge = new McpStdioBridge({
			url: URL,
			launch,
			write: (line) => lines.push(line),
			log: () => undefined,
			fetch: (async (_url: string, init?: RequestInit) => {
				if (init?.method === "GET")
					throw Object.assign(new Error("timed out"), { name: "TimeoutError" });
				return json({ jsonrpc: "2.0", id: 1, result: {} }, { "mcp-session-id": "s1" });
			}) as unknown as typeof fetch,
			sleep: async () => undefined,
			launchTimeoutMs: 0,
		});
		await bridge.handleLine(initialize);
		expect(launch).not.toHaveBeenCalled();
		expect(JSON.parse(lines[0] ?? "{}").id).toBe(1);
	});

	it("finds the cache folder without LOCALAPPDATA, as agents start the bridge with a trimmed environment", () => {
		expect(
			handshakeCacheDir({ LOCALAPPDATA: "C:/Users/a/AppData/Local" }, "win32", "C:/Users/a"),
		).toBe("C:/Users/a/AppData/Local");
		expect(handshakeCacheDir({}, "win32", "C:/Users/a")).toBe(
			path.join("C:/Users/a", "AppData", "Local"),
		);
		expect(handshakeCacheDir({}, "darwin", "/Users/a")).toBe(path.join("/Users/a", ".cache"));
	});
});
