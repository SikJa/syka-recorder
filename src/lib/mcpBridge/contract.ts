// The MCP server lives in the main process; the recorder and the editor live
// in renderers. One request channel and one reply channel carry every command
// between them. Each window announces the commands it can answer, so main
// knows when a freshly loaded window is ready.

import type { ExportEncodingMode, ExportMp4FrameRate, ExportQuality } from "../exporter/types";

export const MCP_BRIDGE_REQUEST = "mcp-bridge-request";
export const MCP_BRIDGE_REPLY = "mcp-bridge-reply";
export const MCP_BRIDGE_READY = "mcp-bridge-ready";

/** What Settings shows next to the agent-control toggle. */
export type McpServerStatus = {
	enabled: boolean;
	running: boolean;
	url: string;
	error: string | null;
};

export type RecorderState = {
	recording: boolean;
	paused: boolean;
	finalizing: boolean;
	starting: boolean;
	countdownActive: boolean;
	countdownSeconds: number;
	microphoneEnabled: boolean;
	systemAudioEnabled: boolean;
	webcamEnabled: boolean;
};

export type RecordingInputs = {
	microphone?: boolean;
	systemAudio?: boolean;
	webcam?: boolean;
};

export type EditorState = {
	projectPath: string | null;
	videoSourcePath: string | null;
	ready: boolean;
	loading: boolean;
	exporting: boolean;
	durationSeconds: number;
	error: string | null;
	hasUnsavedChanges: boolean;
};

export type ExportMp4Args = {
	outputPath: string;
	quality: ExportQuality;
	fps: ExportMp4FrameRate;
	encodingMode: ExportEncodingMode;
};

/** The open project as an agent edits it: times in seconds on the edited timeline. */
export type EditSnapshot = {
	editor: EditorState;
	playheadSeconds: number;
	settings: Record<string, unknown>;
	clips: {
		id: string;
		startSeconds: number;
		endSeconds: number;
		sourceStartSeconds: number;
		speed: number;
		muted: boolean;
	}[];
	zooms: {
		id: string;
		startSeconds: number;
		endSeconds: number;
		depth: number;
		scale: number;
		focusX: number;
		focusY: number;
		mode: string;
	}[];
	layers: {
		id: string;
		type: string;
		startSeconds: number;
		endSeconds: number;
		text: string | null;
		x: number;
		y: number;
		width: number;
		height: number;
		track: number;
	}[];
	audio: { id: string; path: string; startSeconds: number; endSeconds: number; volume: number }[];
	/** What the last change did, in a sentence. */
	note?: string;
};

export type ZoomEdit = {
	action: "add" | "update" | "delete" | "suggest";
	id?: string;
	startSeconds?: number;
	endSeconds?: number;
	depth?: number;
	focusX?: number;
	focusY?: number;
	mode?: "auto" | "manual";
};

export type ClipEdit = {
	action: "split" | "cut" | "update" | "delete";
	id?: string;
	atSeconds?: number;
	startSeconds?: number;
	endSeconds?: number;
	speed?: number;
	muted?: boolean;
};

export type LayerEdit = {
	action: "add" | "update" | "delete";
	id?: string;
	type?: "text" | "image" | "blur" | "figure";
	startSeconds?: number;
	endSeconds?: number;
	text?: string;
	/** Data URL; main reads the file the agent named. */
	imageDataUrl?: string;
	x?: number;
	y?: number;
	width?: number;
	height?: number;
	track?: number;
	color?: string;
	backgroundColor?: string;
	fontSize?: number;
	fontWeight?: "normal" | "bold";
	textAlign?: "left" | "center" | "right";
	blurIntensity?: number;
};

export type AudioEdit = {
	action: "add" | "update" | "delete";
	id?: string;
	path?: string;
	startSeconds?: number;
	endSeconds?: number;
	volume?: number;
};

export type ExportProgressUpdate = { percentage: number; message?: string };

/** Every command, with what it takes and what it answers. */
export type McpBridgeCommands = {
	"recorder.state": { args: undefined; result: RecorderState };
	"recorder.start": { args: RecordingInputs; result: RecorderState };
	"recorder.stop": { args: undefined; result: RecorderState };
	"recorder.pause": { args: undefined; result: RecorderState };
	"recorder.resume": { args: undefined; result: RecorderState };
	"recorder.restart": { args: undefined; result: RecorderState };
	"editor.state": { args: undefined; result: EditorState };
	"editor.open_project": { args: { path: string }; result: EditorState };
	"editor.export_mp4": { args: ExportMp4Args; result: { path: string } };
	"editor.transfer_to_studio": { args: { open: boolean }; result: { path: string } };
	"editor.show_recording_hud": { args: undefined; result: { shown: true } };
	"editor.edit_state": { args: undefined; result: EditSnapshot };
	"editor.update_settings": { args: { patch: Record<string, unknown> }; result: EditSnapshot };
	"editor.zoom": { args: ZoomEdit; result: EditSnapshot };
	"editor.clip": { args: ClipEdit; result: EditSnapshot };
	"editor.layer": { args: LayerEdit; result: EditSnapshot };
	"editor.audio": { args: AudioEdit; result: EditSnapshot };
	"editor.playhead": { args: { seconds?: number; play?: boolean }; result: EditSnapshot };
	"editor.history": { args: { action: "undo" | "redo" | "save" }; result: EditSnapshot };
	"editor.preview_rect": {
		args: { seconds?: number };
		result: { x: number; y: number; width: number; height: number; playheadSeconds: number };
	};
};

export type McpBridgeCommand = keyof McpBridgeCommands;

export type McpBridgeRequest = {
	id: string;
	command: McpBridgeCommand;
	args: unknown;
};

/** A renderer answers a request once, and may send progress before that. */
export type McpBridgeReply =
	| { id: string; kind: "progress"; progress: ExportProgressUpdate }
	| { id: string; kind: "result"; ok: true; result: unknown }
	| { id: string; kind: "result"; ok: false; error: string };

export type McpBridgeContext = {
	progress: (update: ExportProgressUpdate) => void;
};

export type McpBridgeHandlers = {
	[K in McpBridgeCommand]?: (
		args: McpBridgeCommands[K]["args"],
		context: McpBridgeContext,
	) => Promise<McpBridgeCommands[K]["result"]>;
};

/** One AI agent in the "Conectar agentes" window (electron/mcp/agentInstall.ts). */
export type McpAgentStatus = {
	id: string;
	label: string;
	/** The agent is installed here. */
	detected: boolean;
	/** Its config runs this copy of the bridge. */
	connected: boolean;
	/** Its config has an entry of ours that points somewhere else (an older install or URL). */
	outdated: boolean;
	config: string;
};

export type McpAgentsStatus = {
	agents: McpAgentStatus[];
	/** For any other agent: the command and variables to paste into its MCP settings. */
	manual: { name: string; command: string; args: string[]; env: Record<string, string> };
	/** One line for a terminal, Claude Code's own command. */
	claudeCommand: string;
};

export type McpAgentsApplyResult = {
	added: string[];
	removed: string[];
	failures: { id: string; error: string }[];
};
