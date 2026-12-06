// How Syka Recorder is written into each agent's MCP config, as pure text
// transforms: no file system, no Electron, so the merge rules are testable.
// agentInstall.ts decides which files and does the I/O. Same rules as Syka
// Studio's apps/desktop/src/mcp-config.ts, with one difference: every agent
// gets the stdio bridge (stdioBridge.ts), which opens the app when it is
// closed, so no agent depends on a port being up.

/** The app's executable in Node mode running the bridge script. */
export type McpServerSpec = { command: string; args: string[]; env: Record<string, string> };

/** The key our entry lives under in every agent's server map: tools show up as `mcp__syka-recorder__<tool>`. */
export const SERVER_NAME = "syka-recorder";

export type ServerEntry = Record<string, string | string[] | boolean | Record<string, string>>;

export type AgentId =
	| "syka-code"
	| "claude-code"
	| "claude-desktop"
	| "cursor"
	| "vscode"
	| "codex"
	| "antigravity"
	| "gemini-cli"
	| "windsurf"
	| "opencode";

/** How a config file spells its server map: JSON under `mcpServers` (VS Code: `servers`, OpenCode: `mcp`), or Codex's TOML tables. */
export type ConfigFormat = "mcpServers" | "servers" | "mcp" | "toml";

/** A path under the home folder, the desktop apps' folder (%APPDATA% on Windows) or %LOCALAPPDATA%. */
export type AgentPath = { root: "home" | "appData" | "localAppData"; path: string };

export type AgentTarget = {
	id: AgentId;
	label: string;
	/** Path whose presence means the agent is set up on this machine. */
	marker: AgentPath;
	/** The config file our entry goes into. */
	config: AgentPath;
	format: ConfigFormat;
	entry(spec: McpServerSpec): ServerEntry;
};

const stdio =
	(extra: ServerEntry = {}) =>
	(spec: McpServerSpec): ServerEntry => ({
		...extra,
		command: spec.command,
		args: [...spec.args],
		env: { ...spec.env },
	});

const home = (path: string): AgentPath => ({ root: "home", path });
const appData = (path: string): AgentPath => ({ root: "appData", path });
const localAppData = (path: string): AgentPath => ({ root: "localAppData", path });

// The same agents and files as Syka Studio, in the order the UI lists them.
// Claude Code's user scope is the top-level `mcpServers` of ~/.claude.json,
// the file `claude mcp add --scope user` edits. OpenCode spells a stdio
// server as one `command` array and its variables as `environment`.
export const AGENT_TARGETS: readonly AgentTarget[] = [
	// Syka Code reads its connectors from Claude Code's user config: one
	// entry serves both, so their switches move together.
	{
		id: "syka-code",
		label: "Syka Code",
		marker: localAppData("Syka Code"),
		config: home(".claude.json"),
		format: "mcpServers",
		entry: stdio({ type: "stdio" }),
	},
	{
		id: "claude-code",
		label: "Claude Code",
		marker: home(".claude"),
		config: home(".claude.json"),
		format: "mcpServers",
		entry: stdio({ type: "stdio" }),
	},
	{
		id: "claude-desktop",
		label: "Claude Desktop",
		marker: appData("Claude"),
		config: appData("Claude/claude_desktop_config.json"),
		format: "mcpServers",
		entry: stdio(),
	},
	{
		id: "cursor",
		label: "Cursor",
		marker: home(".cursor"),
		config: home(".cursor/mcp.json"),
		format: "mcpServers",
		entry: stdio(),
	},
	{
		id: "vscode",
		label: "VS Code (Copilot)",
		marker: appData("Code"),
		config: appData("Code/User/mcp.json"),
		format: "servers",
		entry: stdio({ type: "stdio" }),
	},
	{
		id: "codex",
		label: "Codex",
		marker: home(".codex"),
		config: home(".codex/config.toml"),
		format: "toml",
		entry: stdio(),
	},
	{
		id: "antigravity",
		label: "Antigravity",
		marker: home(".gemini/antigravity"),
		config: home(".gemini/config/mcp_config.json"),
		format: "mcpServers",
		entry: stdio(),
	},
	{
		id: "gemini-cli",
		label: "Gemini CLI",
		marker: home(".gemini"),
		config: home(".gemini/settings.json"),
		format: "mcpServers",
		entry: stdio(),
	},
	{
		id: "windsurf",
		label: "Windsurf",
		marker: home(".codeium/windsurf"),
		config: home(".codeium/windsurf/mcp_config.json"),
		format: "mcpServers",
		entry: stdio(),
	},
	{
		id: "opencode",
		label: "OpenCode",
		marker: home(".config/opencode"),
		config: home(".config/opencode/opencode.json"),
		format: "mcp",
		entry: (spec) => ({
			type: "local",
			command: [spec.command, ...spec.args],
			environment: { ...spec.env },
			enabled: true,
		}),
	},
];

export function agentTarget(id: string): AgentTarget {
	const target = AGENT_TARGETS.find((candidate) => candidate.id === id);
	if (!target) throw new Error(`Unknown agent: ${id}`);
	return target;
}

/**
 * The config with our entry set, everything else as it was. `text` is the
 * file's content, or null when there is none yet. Throws when the file
 * cannot be parsed: a config we cannot read is not one we should overwrite.
 */
export function upsertServer(
	text: string | null,
	format: ConfigFormat,
	entry: ServerEntry,
): string {
	return format === "toml" ? upsertToml(text, entry) : upsertJson(text, format, entry);
}

/** The config without our entry; null when it has none (or cannot be parsed), so there is nothing to write. */
export function removeServer(text: string | null, format: ConfigFormat): string | null {
	if (readServer(text, format) === null) return null;
	return format === "toml" ? removeToml(text as string) : removeJson(text as string, format);
}

/** The command our entry runs, whichever way the agent spells it; null when there is no entry. */
export type Registered = { command: string; args: string[]; env: Record<string, string> };

export function readServer(text: string | null, format: ConfigFormat): Registered | null {
	if (text === null) return null;
	const entry = format === "toml" ? readToml(text) : readJson(text, format);
	if (!entry) return null;
	const strings = (value: unknown) =>
		Array.isArray(value)
			? value.filter((item): item is string => typeof item === "string")
			: [];
	const variables = entry.env ?? entry.environment;
	const env: Record<string, string> = {};
	if (typeof variables === "object" && variables !== null && !Array.isArray(variables))
		for (const [key, value] of Object.entries(variables))
			if (typeof value === "string") env[key] = value;
	if (Array.isArray(entry.command)) {
		const [command, ...args] = strings(entry.command);
		return command ? { command, args, env } : null;
	}
	if (typeof entry.command === "string")
		return { command: entry.command, args: strings(entry.args), env };
	// An older HTTP entry (a URL): ours, but it needs the app open.
	const url = entry.url ?? entry.httpUrl ?? entry.serverUrl;
	return typeof url === "string" ? { command: "", args: [url], env } : null;
}

/**
 * Whether a registered entry runs exactly what `spec` would write, variables
 * included: without ELECTRON_RUN_AS_NODE the executable opens the whole app
 * with every new chat instead of running the bridge.
 */
export function sameCommand(registered: Registered, spec: McpServerSpec): boolean {
	return (
		registered.command === spec.command &&
		registered.args.length === spec.args.length &&
		registered.args.every((arg, index) => arg === spec.args[index]) &&
		Object.entries(spec.env).every(([key, value]) => registered.env[key] === value)
	);
}

/** Whether an entry runs our bridge, from wherever the app was installed when it was written. */
export function runsOurBridge(registered: Registered): boolean {
	return registered.args.some((arg) =>
		arg.split("\\").join("/").endsWith("dist-electron/mcp-stdio.cjs"),
	);
}

// --- JSON ------------------------------------------------------------------

type JsonFormat = Exclude<ConfigFormat, "toml">;
type JsonConfig = Record<string, unknown>;

function parseJson(text: string | null): JsonConfig {
	if (text === null || text.trim() === "") return {};
	const parsed: unknown = JSON.parse(text);
	if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
		throw new Error("expected a JSON object at the top level");
	}
	return parsed as JsonConfig;
}

function serverMap(config: JsonConfig, root: JsonFormat): Record<string, unknown> {
	const servers = config[root];
	return typeof servers === "object" && servers !== null && !Array.isArray(servers)
		? (servers as Record<string, unknown>)
		: {};
}

function upsertJson(text: string | null, root: JsonFormat, entry: ServerEntry): string {
	const config = parseJson(text);
	config[root] = { ...serverMap(config, root), [SERVER_NAME]: entry };
	return `${JSON.stringify(config, null, 2)}\n`;
}

function removeJson(text: string, root: JsonFormat): string {
	const config = parseJson(text);
	const { [SERVER_NAME]: _ours, ...servers } = serverMap(config, root);
	config[root] = servers;
	return `${JSON.stringify(config, null, 2)}\n`;
}

function readJson(text: string, root: JsonFormat): Record<string, unknown> | null {
	let config: JsonConfig;
	try {
		config = parseJson(text);
	} catch {
		return null;
	}
	const entry = serverMap(config, root)[SERVER_NAME];
	return typeof entry === "object" && entry !== null ? (entry as Record<string, unknown>) : null;
}

// --- TOML (Codex) ----------------------------------------------------------

// Our table, from its header up to the next table header or the end. A
// header line is `[...]` at column 0; indented or commented ones are not.
const TOML_TABLE = new RegExp(
	String.raw`^\[mcp_servers\."?${SERVER_NAME}"?\][^\n]*\n(?:(?!\[)[^\n]*\n?)*`,
	"m",
);

function tomlString(value: string): string {
	return `"${value.split("\\").join("\\\\").split('"').join('\\"')}"`;
}

function tomlValue(value: ServerEntry[string]): string {
	if (typeof value === "boolean") return String(value);
	if (typeof value === "string") return tomlString(value);
	if (Array.isArray(value)) return `[${value.map(tomlString).join(", ")}]`;
	return `{ ${Object.entries(value)
		.map(([key, item]) => `${key} = ${tomlString(item)}`)
		.join(", ")} }`;
}

function tomlTable(entry: ServerEntry): string {
	const lines = Object.entries(entry).map(([key, value]) => `${key} = ${tomlValue(value)}`);
	return [`[mcp_servers.${SERVER_NAME}]`, ...lines, ""].join("\n");
}

function upsertToml(text: string | null, entry: ServerEntry): string {
	const current = text ?? "";
	const table = tomlTable(entry);
	if (TOML_TABLE.test(current)) return current.replace(TOML_TABLE, table);
	const separator =
		current === "" || current.endsWith("\n\n") ? "" : current.endsWith("\n") ? "\n" : "\n\n";
	return `${current}${separator}${table}`;
}

// Drops our table, then the blank lines it sat between, so connecting and
// disconnecting again does not leave a growing gap.
function removeToml(text: string): string {
	const rest = text
		.replace(TOML_TABLE, "")
		.replace(/\n{3,}/g, "\n\n")
		.trimEnd();
	return rest === "" ? "" : `${rest}\n`;
}

function untomlString(value: string): string {
	return value.split('\\"').join('"').split("\\\\").join("\\");
}

function readToml(text: string): Record<string, unknown> | null {
	const table = text.match(TOML_TABLE)?.[0];
	if (!table) return null;
	const entry: Record<string, unknown> = {};
	for (const line of table.split("\n").slice(1)) {
		const scalar = line.match(/^(\w+)\s*=\s*"((?:[^"\\]|\\.)*)"\s*$/);
		if (scalar) {
			entry[scalar[1]] = untomlString(scalar[2]);
			continue;
		}
		const list = line.match(/^(\w+)\s*=\s*\[([^\]]*)\]\s*$/);
		if (list) {
			entry[list[1]] = [...list[2].matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((match) =>
				untomlString(match[1]),
			);
			continue;
		}
		const inline = line.match(/^(\w+)\s*=\s*\{(.*)\}\s*$/);
		if (inline) entry[inline[1]] = tomlPairs(inline[2]);
	}
	// Variables written by hand as their own table instead of an inline one.
	const envTable = text.match(TOML_ENV_TABLE)?.[1];
	if (envTable !== undefined && entry.env === undefined) entry.env = tomlPairs(envTable);
	return entry;
}

const TOML_ENV_TABLE = new RegExp(
	String.raw`^\[mcp_servers\."?${SERVER_NAME}"?\.env\][^\n]*\n((?:(?!\[)[^\n]*\n?)*)`,
	"m",
);

function tomlPairs(text: string): Record<string, string> {
	return Object.fromEntries(
		[...text.matchAll(/(\w+)\s*=\s*"((?:[^"\\]|\\.)*)"/g)].map((match) => [
			match[1],
			untomlString(match[2]),
		]),
	);
}
