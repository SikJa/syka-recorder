// The tool list the stdio bridge answers with while the app is closed
// (manifest.json) must be exactly what the app serves. `npm run build:mcp-stdio`
// rewrites it (UPDATE_MCP_MANIFEST=1); this test fails when it is stale.

import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { describe, expect, it, vi } from "vitest";

vi.mock("electron", () => ({
	app: { getPath: () => "/tmp", getVersion: () => "0.0.0", isPackaged: false },
	BrowserWindow: { getAllWindows: () => [] },
	desktopCapturer: { getSources: async () => [] },
	ipcMain: { on: () => undefined, off: () => undefined, handle: () => undefined },
	screen: { getAllDisplays: () => [], getPrimaryDisplay: () => ({}) },
	systemPreferences: { getMediaAccessStatus: () => "granted" },
	shell: {},
}));

const MANIFEST = path.join(__dirname, "manifest.json");

async function liveManifest() {
	const { McpTools } = await import("./tools");
	const { RendererBridge } = await import("./rendererBridge");
	const { INSTRUCTIONS, SERVER_NAME, SERVER_TITLE } = await import("./serverInfo");
	const server = new McpServer(
		{ name: SERVER_NAME, title: SERVER_TITLE, version: "0.0.0" },
		{ instructions: INSTRUCTIONS },
	);
	new McpTools({
		version: "0.0.0",
		url: "http://127.0.0.1:4171/mcp",
		bridge: new RendererBridge(),
		hudWindow: () => null,
		editorWindow: () => null,
		openEditor: () => null,
	}).register(server);
	const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
	await server.connect(serverSide);
	const client = new Client({ name: "manifest", version: "0" });
	await client.connect(clientSide);
	const { tools } = await client.listTools();
	const capabilities = client.getServerCapabilities() ?? {};
	await client.close();
	return { instructions: INSTRUCTIONS, capabilities, tools };
}

describe("MCP manifest", () => {
	it("matches the tools the app serves", async () => {
		const live = await liveManifest();
		if (process.env.UPDATE_MCP_MANIFEST === "1") {
			writeFileSync(MANIFEST, `${JSON.stringify(live, null, "\t")}\n`);
		}
		const saved = JSON.parse(readFileSync(MANIFEST, "utf8"));
		expect(saved, "Run npm run build:mcp-stdio to refresh electron/mcp/manifest.json").toEqual(
			live,
		);
	});
});
