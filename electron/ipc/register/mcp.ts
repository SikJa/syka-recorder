import { clipboard, ipcMain } from "electron";
import { applyMcpAgents, mcpAgentsStatus } from "../../mcp/agentInstall";
import type { McpController } from "../../mcp/controller";

/** The Settings toggle: read the agent endpoint's state and turn it on or off. */
export function registerMcpHandlers(controller: McpController) {
	ipcMain.handle("mcp-server-status", () => controller.status());
	ipcMain.handle("mcp-server-set-enabled", (_event, enabled: unknown) => {
		if (typeof enabled !== "boolean") return controller.status();
		return controller.setEnabled(enabled);
	});
	ipcMain.handle("mcp-agents-status", () => mcpAgentsStatus());
	// The renderer's navigator.clipboard is refused by the permission handler, so copying goes through main.
	ipcMain.handle("clipboard-write-text", (_event, text: unknown) => {
		if (typeof text !== "string") return false;
		clipboard.writeText(text);
		return true;
	});
	ipcMain.handle("mcp-agents-apply", async (_event, request: unknown) => {
		const { add, remove } = (request ?? {}) as { add?: unknown; remove?: unknown };
		const ids = (value: unknown) =>
			Array.isArray(value) ? value.filter((id): id is string => typeof id === "string") : [];
		const result = applyMcpAgents({ add: ids(add), remove: ids(remove) });
		// Connecting an agent is asking for the endpoint: turn it on if it was off.
		if (result.added.length > 0 && !controller.status().enabled)
			await controller.setEnabled(true);
		return result;
	});
}
