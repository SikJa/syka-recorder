import { describe, expect, it } from "vitest";
import {
	AGENT_TARGETS,
	agentTarget,
	type McpServerSpec,
	readServer,
	removeServer,
	runsOurBridge,
	sameCommand,
	upsertServer,
} from "./agentConfig";

const spec: McpServerSpec = {
	command: "C:\\Users\\Ana\\AppData\\Local\\Programs\\Syka Recorder\\Syka Recorder.exe",
	args: [
		"C:\\Users\\Ana\\AppData\\Local\\Programs\\Syka Recorder\\resources\\app.asar.unpacked\\dist-electron\\mcp-stdio.cjs",
	],
	env: { ELECTRON_RUN_AS_NODE: "1" },
};

const write = (id: string, text: string | null = null) => {
	const target = agentTarget(id);
	return upsertServer(text, target.format, target.entry(spec));
};

describe("agent configs", () => {
	it("gives every agent the stdio bridge, never a URL", () => {
		for (const target of AGENT_TARGETS) {
			const entry = target.entry(spec);
			expect(entry).not.toHaveProperty("url");
			expect(JSON.stringify(entry)).toContain("ELECTRON_RUN_AS_NODE");
		}
	});

	it("has a unique id per agent", () => {
		const ids = AGENT_TARGETS.map((target) => target.id);
		expect(new Set(ids).size).toBe(ids.length);
	});

	it("writes Claude Code's user scope and keeps the rest of ~/.claude.json", () => {
		const text = write(
			"claude-code",
			JSON.stringify({ numStartups: 4, mcpServers: { other: { url: "http://x" } } }),
		);
		const config = JSON.parse(text);
		expect(config.numStartups).toBe(4);
		expect(config.mcpServers.other).toEqual({ url: "http://x" });
		expect(config.mcpServers["syka-recorder"]).toEqual({
			type: "stdio",
			command: spec.command,
			args: spec.args,
			env: { ELECTRON_RUN_AS_NODE: "1" },
		});
	});

	it("uses VS Code's and OpenCode's own spellings", () => {
		expect(JSON.parse(write("vscode")).servers["syka-recorder"].type).toBe("stdio");
		const opencode = JSON.parse(write("opencode")).mcp["syka-recorder"];
		expect(opencode).toEqual({
			type: "local",
			command: [spec.command, ...spec.args],
			environment: { ELECTRON_RUN_AS_NODE: "1" },
			enabled: true,
		});
		expect(readServer(write("opencode"), "mcp")).toEqual({
			command: spec.command,
			args: spec.args,
			env: spec.env,
		});
	});

	it("writes Codex's TOML with the variables as an inline table, and reads it back", () => {
		const text = write("codex", 'model = "gpt-5"\n\n[mcp_servers.other]\ncommand = "x"\n');
		expect(text).toContain("[mcp_servers.other]");
		expect(text).toContain('env = { ELECTRON_RUN_AS_NODE = "1" }');
		expect(text).toContain('"C:\\\\Users\\\\Ana');
		const registered = readServer(text, "toml");
		expect(registered && sameCommand(registered, spec)).toBe(true);
		expect(write("codex", text)).toBe(text);
	});

	it("refuses to overwrite a file it cannot parse", () => {
		expect(() => write("cursor", "{ not json")).toThrow();
	});

	it("removes our entry and nothing else", () => {
		const text = write("cursor", JSON.stringify({ mcpServers: { other: { command: "x" } } }));
		expect(JSON.parse(removeServer(text, "mcpServers") as string)).toEqual({
			mcpServers: { other: { command: "x" } },
		});
		expect(removeServer(JSON.stringify({ mcpServers: {} }), "mcpServers")).toBeNull();
		const toml = write("codex", 'model = "gpt-5"\n');
		expect(removeServer(toml, "toml")).toBe('model = "gpt-5"\n');
	});

	it("sees an entry without ELECTRON_RUN_AS_NODE as outdated, in JSON and in TOML", () => {
		const bare = JSON.stringify({
			mcpServers: { "syka-recorder": { command: spec.command, args: spec.args } },
		});
		const registered = readServer(bare, "mcpServers");
		expect(registered && runsOurBridge(registered)).toBe(true);
		expect(registered && sameCommand(registered, spec)).toBe(false);
		const table = [
			"[mcp_servers.syka-recorder]",
			`command = ${JSON.stringify(spec.command)}`,
			`args = [${JSON.stringify(spec.args[0])}]`,
			"",
			"[mcp_servers.syka-recorder.env]",
			'ELECTRON_RUN_AS_NODE = "1"',
			"",
		].join("\n");
		const fromTable = readServer(table, "toml");
		expect(fromTable?.env).toEqual({ ELECTRON_RUN_AS_NODE: "1" });
		expect(fromTable && sameCommand(fromTable, spec)).toBe(true);
	});

	it("recognises our bridge from an older install, and an old URL entry as outdated", () => {
		const moved = {
			command: "D:\\Old\\Syka Recorder.exe",
			args: ["D:\\Old\\resources\\app.asar.unpacked\\dist-electron\\mcp-stdio.cjs"],
		};
		expect(runsOurBridge(moved)).toBe(true);
		expect(sameCommand(moved, spec)).toBe(false);
		const url = readServer(
			JSON.stringify({
				mcpServers: { "syka-recorder": { url: "http://127.0.0.1:4171/mcp" } },
			}),
			"mcpServers",
		);
		expect(url).not.toBeNull();
		expect(url && sameCommand(url, spec)).toBe(false);
	});
});
