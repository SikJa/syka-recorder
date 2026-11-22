import { useCallback, useEffect, useState } from "react";
import antigravity from "@/assets/agents/antigravity.svg?raw";
import claudeCode from "@/assets/agents/claude-code.svg?raw";
import claudeDesktop from "@/assets/agents/claude-desktop.svg?raw";
import codex from "@/assets/agents/codex.svg?raw";
import cursor from "@/assets/agents/cursor.svg?raw";
import geminiCli from "@/assets/agents/gemini-cli.svg?raw";
import opencode from "@/assets/agents/opencode.svg?raw";
import sykaCode from "@/assets/agents/syka-code.png";
import vscode from "@/assets/agents/vscode.svg?raw";
import windsurf from "@/assets/agents/windsurf.svg?raw";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { TextSwap } from "@/components/ui/motion";
import { Switch } from "@/components/ui/switch";
import { toast } from "@/components/ui/toast";
import type { McpAgentStatus, McpAgentsStatus } from "@/lib/mcpBridge/contract";

/** Each agent's mark (the same files as Syka Studio), drawn in currentColor, and its brand tint. */
/** Syka Code's mark is its app icon, the "composing" orb, as a picture. */
const PICTURE_LOGOS: Record<string, string> = { "syka-code": sykaCode };

const AGENT_LOGOS: Record<string, { svg: string; color?: string }> = {
	"claude-code": { svg: claudeCode, color: "#D97757" },
	"claude-desktop": { svg: claudeDesktop, color: "#D97757" },
	cursor: { svg: cursor },
	vscode: { svg: vscode, color: "#3B9BFF" },
	codex: { svg: codex },
	antigravity: { svg: antigravity, color: "#4C8DF6" },
	"gemini-cli": { svg: geminiCli, color: "#4C8DF6" },
	windsurf: { svg: windsurf },
	opencode: { svg: opencode },
};

/**
 * Drawn as an image with its colour baked in: buttons restyle the SVGs inside
 * them (size and colour), which shrank and tinted the marks.
 */
export function AgentLogo({ id, className = "size-6" }: { id: string; className?: string }) {
	const picture = PICTURE_LOGOS[id];
	if (picture) {
		return (
			<img
				alt=""
				aria-hidden="true"
				draggable={false}
				className={`shrink-0 object-contain ${className}`}
				src={picture}
			/>
		);
	}
	const logo = AGENT_LOGOS[id];
	if (!logo) return null;
	const svg = logo.svg.split("currentColor").join(logo.color ?? "#F4F4F5");
	return (
		<img
			alt=""
			aria-hidden="true"
			draggable={false}
			className={`shrink-0 ${className}`}
			src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`}
		/>
	);
}

/** Through main: the renderer's own clipboard API is refused by the permission handler. */
async function copyText(text: string): Promise<boolean> {
	try {
		if (window.electronAPI?.writeClipboardText)
			return await window.electronAPI.writeClipboardText(text);
		await navigator.clipboard.writeText(text);
		return true;
	} catch {
		return false;
	}
}

/** What to paste into any agent's chat so it adds the connection itself. */
export function agentMessage(status: McpAgentsStatus): string {
	const { name, command, args, env } = status.manual;
	return [
		`Agregá el servidor MCP de Syka Recorder a tu configuración como servidor LOCAL (stdio), no como URL. Este servidor abre Syka Recorder solo cuando hace falta.`,
		``,
		`- Nombre: ${name}`,
		`- Comando: ${command}`,
		`- Argumentos: ${args.join(" ")}`,
		`- Variables de entorno: ${Object.entries(env)
			.map(([key, value]) => `${key}=${value}`)
			.join(", ")}`,
		``,
		`Si sos Claude Code (o Syka Code), alcanza con correr:`,
		status.claudeCommand,
		``,
		`Cuando termines, avisame que abra un chat nuevo para usar las herramientas de Syka Recorder.`,
	].join("\n");
}

function useMcpAgents(open: boolean) {
	const [status, setStatus] = useState<McpAgentsStatus | null>(null);
	const refresh = useCallback(async () => {
		const next = await window.electronAPI?.getMcpAgents?.().catch(() => null);
		setStatus(next ?? null);
		return next ?? null;
	}, []);
	useEffect(() => {
		if (open) void refresh();
	}, [open, refresh]);
	return [status, refresh] as const;
}

function statusLine(agent: McpAgentStatus): { text: string; tone: string } {
	if (agent.connected) return { text: "Conectado", tone: "text-success" };
	if (agent.outdated) return { text: "Hay que actualizar la conexión", tone: "text-warning" };
	if (agent.detected) return { text: "Instalado en esta compu", tone: "text-muted" };
	return { text: "No instalado", tone: "text-muted opacity-70" };
}

function AgentTile({
	agent,
	pending,
	onChange,
}: {
	agent: McpAgentStatus;
	pending: boolean | undefined;
	onChange: (connected: boolean) => void;
}) {
	const checked = pending ?? agent.connected;
	const line = statusLine(agent);
	return (
		<div className="t-stagger-line">
			<label
				className={`flex cursor-pointer items-center gap-3 rounded-xl border px-3 py-2.5 transition-colors ${
					checked
						? "border-accent/50 bg-accent/10"
						: "border-separator bg-surface-secondary hover:bg-foreground/5"
				}`}
				title={agent.config}
			>
				<span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-black/30">
					<AgentLogo id={agent.id} className="size-8" />
				</span>
				<span className="min-w-0 flex-1">
					<span className="block truncate text-sm font-medium">{agent.label}</span>
					<span className={`block truncate text-xs ${line.tone}`}>{line.text}</span>
				</span>
				<Switch
					aria-label={`Conectar ${agent.label}`}
					checked={checked}
					disabled={pending !== undefined}
					onCheckedChange={onChange}
				/>
			</label>
		</div>
	);
}

/** The window that connects Syka Recorder to every AI agent on this computer, one switch each. */
export function AgentConnectDialog({
	open,
	onOpenChange,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
}) {
	const [status, refresh] = useMcpAgents(open);
	const [pending, setPending] = useState<Record<string, boolean>>({});
	const [copied, setCopied] = useState(false);

	const apply = async (add: string[], remove: string[]) => {
		if (add.length + remove.length === 0) return;
		setPending((current) => ({
			...current,
			...Object.fromEntries(add.map((id) => [id, true])),
			...Object.fromEntries(remove.map((id) => [id, false])),
		}));
		try {
			const result = await window.electronAPI.applyMcpAgents({ add, remove });
			const label = (id: string) =>
				status?.agents.find((agent) => agent.id === id)?.label ?? id;
			if (result.failures.length > 0) {
				toast.error(
					`No se pudo cambiar: ${result.failures.map((failure) => `${label(failure.id)} (${failure.error})`).join(", ")}`,
				);
			} else if (result.added.length > 0) {
				toast.success(
					`${result.added.map(label).join(", ")} ${result.added.length > 1 ? "ya pueden" : "ya puede"} usar Syka Recorder. Si estaba abierto, reinicialo.`,
				);
			}
		} catch (error) {
			toast.error(String(error));
		} finally {
			await refresh();
			setPending((current) => {
				const next = { ...current };
				for (const id of [...add, ...remove]) delete next[id];
				return next;
			});
		}
	};

	const agents = status?.agents ?? [];
	// Installed agents first, then the rest, each group in the usual order.
	const ordered = [
		...agents.filter((agent) => agent.detected),
		...agents.filter((agent) => !agent.detected),
	];
	const connectable = agents.filter(
		(agent) => agent.detected && (!agent.connected || agent.outdated),
	);
	const copyMessage = async () => {
		if (!status) return;
		if (await copyText(agentMessage(status))) {
			setCopied(true);
			window.setTimeout(() => setCopied(false), 2000);
		} else {
			toast.error("No se pudo copiar.");
		}
	};

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent className="max-w-[640px]">
				<DialogHeader>
					<DialogTitle className="flex items-center gap-3">
						<AgentStack />
						Conectá tu agente de IA
					</DialogTitle>
					<DialogDescription>
						Syka Code, Claude Code, Cursor, Codex y los demás pueden grabar, cortar,
						exportar y pasar tus videos a Studio. Se conecta una sola vez: si Syka
						Recorder está cerrado, el agente lo abre solo. Siempre vas a ver la barra de
						grabación y podés frenarla.
					</DialogDescription>
				</DialogHeader>
				{status ? (
					<div className="t-stagger is-shown grid grid-cols-1 gap-2 sm:grid-cols-2">
						{ordered.map((agent) => (
							<AgentTile
								key={agent.id}
								agent={agent}
								pending={pending[agent.id]}
								onChange={(connected) =>
									void apply(
										connected ? [agent.id] : [],
										connected ? [] : [agent.id],
									)
								}
							/>
						))}
					</div>
				) : (
					<p className="text-sm text-muted">Buscando agentes en esta compu…</p>
				)}
				<div className="flex flex-col gap-2 rounded-xl border border-dashed border-separator px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between">
					<div className="min-w-0">
						<p className="text-sm font-medium">¿Tu agente no está en la lista?</p>
						<p className="text-xs text-muted">
							Copiá este mensaje y pegalo en su chat: el agente lo conecta solo.
						</p>
					</div>
					<Button
						variant="secondary"
						size="sm"
						className="shrink-0"
						disabled={!status}
						onClick={() => void copyMessage()}
					>
						<TextSwap text={copied ? "¡Copiado!" : "Copiar mensaje para tu agente"} />
					</Button>
				</div>
				<div className="flex justify-end pt-1">
					<Button
						disabled={connectable.length === 0}
						onClick={() =>
							void apply(
								connectable.map((agent) => agent.id),
								[],
							)
						}
					>
						{connectable.length > 0
							? `Conectar todos los instalados (${connectable.length})`
							: "Todo conectado"}
					</Button>
				</div>
			</DialogContent>
		</Dialog>
	);
}

/** Three overlapping marks: the button's and the window's badge. */
function AgentStack() {
	return (
		<span className="flex items-center -space-x-0.5">
			{["claude-code", "cursor", "codex"].map((id) => (
				<AgentLogo key={id} id={id} className="size-6" />
			))}
		</span>
	);
}

/** The editor header's entry point: the agents, in plain sight. */
export function AgentConnectButton() {
	const [open, setOpen] = useState(false);
	if (!window.electronAPI?.getMcpAgents) return null;
	return (
		<>
			<Button
				variant="secondary"
				onClick={() => setOpen(true)}
				title="Conectá Claude Code, Cursor, Codex y otros agentes"
				aria-label="Agentes IA"
				className="gap-2"
			>
				<AgentStack />
				{/* The label goes first when the window is narrow, so the header never overlaps. */}
				<span className="hidden xl:inline">Agentes IA</span>
			</Button>
			<AgentConnectDialog open={open} onOpenChange={setOpen} />
		</>
	);
}
