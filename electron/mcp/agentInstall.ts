// Registers Syka Recorder with the AI agents on this computer, one at a time
// as the "Conectar agentes" window asks. Every agent gets the stdio bridge:
// this executable in Node mode running dist-electron/mcp-stdio.cjs, which
// opens the app when it is closed (see stdioBridge.ts).

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { app } from "electron";
import type {
	McpAgentStatus,
	McpAgentsApplyResult,
	McpAgentsStatus,
} from "../../src/lib/mcpBridge/contract";
import {
	AGENT_TARGETS,
	type AgentPath,
	type AgentTarget,
	agentTarget,
	type McpServerSpec,
	readServer,
	removeServer,
	runsOurBridge,
	SERVER_NAME,
	sameCommand,
	upsertServer,
} from "./agentConfig";
import { MCP_PORT_ENV } from "./settings";

/** QA only: write agent configs under this folder instead of the real home. */
const AGENT_HOME_ENV = "SYKA_RECORDER_AGENT_HOME";

function bridgeScript(): string {
	return app.isPackaged
		? path.join(process.resourcesPath, "app.asar.unpacked", "dist-electron", "mcp-stdio.cjs")
		: path.join(app.getAppPath(), "dist-electron", "mcp-stdio.cjs");
}

export function bridgeSpec(): McpServerSpec {
	const env: Record<string, string> = { ELECTRON_RUN_AS_NODE: "1" };
	// A second copy of the app (QA) listens elsewhere and keeps its own profile.
	for (const key of [MCP_PORT_ENV, "SYKA_RECORDER_USER_DATA"]) {
		const value = process.env[key];
		if (value) env[key] = value;
	}
	return { command: process.execPath, args: [bridgeScript()], env };
}

function resolvePath(location: AgentPath): string {
	const qaHome = process.env[AGENT_HOME_ENV];
	if (qaHome) return path.join(qaHome, location.root, location.path);
	const root =
		location.root === "home"
			? homedir()
			: location.root === "appData"
				? app.getPath("appData")
				: (process.env.LOCALAPPDATA ?? path.join(homedir(), "AppData", "Local"));
	return path.join(root, location.path);
}

function readConfig(target: AgentTarget): string | null {
	const file = resolvePath(target.config);
	return existsSync(file) ? readFileSync(file, "utf8") : null;
}

function writeConfig(target: AgentTarget, text: string): void {
	const file = resolvePath(target.config);
	mkdirSync(path.dirname(file), { recursive: true });
	writeFileSync(file, text);
}

function quote(value: string): string {
	return /[\s"]/.test(value) ? `"${value.split('"').join('\\"')}"` : value;
}

export function mcpAgentsStatus(): McpAgentsStatus {
	const spec = bridgeSpec();
	const agents = AGENT_TARGETS.map((target): McpAgentStatus => {
		const registered = readServer(readConfig(target), target.format);
		const connected = registered !== null && sameCommand(registered, spec);
		return {
			id: target.id,
			label: target.label,
			detected: existsSync(resolvePath(target.marker)),
			connected,
			outdated: registered !== null && !connected,
			config: resolvePath(target.config),
		};
	});
	const envFlags = Object.entries(spec.env)
		.map(([key, value]) => `--env ${key}=${quote(value)}`)
		.join(" ");
	return {
		agents,
		manual: { name: SERVER_NAME, ...spec },
		claudeCommand: `claude mcp add --scope user ${envFlags} ${SERVER_NAME} -- ${[spec.command, ...spec.args].map(quote).join(" ")}`,
	};
}

/**
 * Writes our entry into the configs of `add` and takes it out of those of
 * `remove`, one file at a time, so one unreadable config does not stop the
 * rest. Other servers in the same file are left alone.
 */
export function applyMcpAgents(request: { add: string[]; remove: string[] }): McpAgentsApplyResult {
	const spec = bridgeSpec();
	const result: McpAgentsApplyResult = { added: [], removed: [], failures: [] };
	for (const id of request.add) {
		try {
			const target = agentTarget(id);
			writeConfig(
				target,
				upsertServer(readConfig(target), target.format, target.entry(spec)),
			);
			result.added.push(id);
		} catch (error) {
			result.failures.push({ id, error: (error as Error).message });
		}
	}
	for (const id of request.remove) {
		try {
			const target = agentTarget(id);
			const next = removeServer(readConfig(target), target.format);
			if (next !== null) writeConfig(target, next);
			result.removed.push(id);
		} catch (error) {
			result.failures.push({ id, error: (error as Error).message });
		}
	}
	return result;
}

/**
 * At launch: an entry that runs our bridge from where the app used to be
 * installed is pointed at this copy. Entries written by hand for anything
 * else are left alone.
 */
export function healMcpAgents(): void {
	if (!app.isPackaged) return;
	const spec = bridgeSpec();
	for (const target of AGENT_TARGETS) {
		try {
			const text = readConfig(target);
			const registered = readServer(text, target.format);
			if (!registered || !runsOurBridge(registered) || sameCommand(registered, spec))
				continue;
			writeConfig(target, upsertServer(text, target.format, target.entry(spec)));
		} catch {
			// Best effort: the window still shows it as needing an update.
		}
	}
}
