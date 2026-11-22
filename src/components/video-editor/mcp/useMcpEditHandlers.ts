// The editor's editing commands for MCP agents: settings, zooms, cuts,
// layers, audio, the playhead, undo and save. Each one goes through the same
// commands as the editor's own buttons, so the timeline, undo history and
// autosave treat an agent's edit like a person's.

import type { MutableRefObject, RefObject } from "react";
import type {
	AudioEdit,
	ClipEdit,
	EditorState,
	EditSnapshot,
	LayerEdit,
	McpBridgeHandlers,
	ZoomEdit,
} from "@/lib/mcpBridge/contract";
import { waitFor } from "@/lib/mcpBridge/useMcpBridge";
import type { AspectRatio } from "@/utils/aspectRatioUtils";
import type { useTimelineEditingController } from "../hooks/useTimelineEditingController";
import type { useEditorProjectController } from "../project/useEditorProjectController";
import type { useAppearanceState } from "../state/useAppearanceState";
import type { useTimelineState } from "../state/useTimelineState";
import type { TimelineEditorHandle } from "../timeline/TimelineEditor";
import {
	type AnnotationRegion,
	clampFocusToDepth,
	ZOOM_DEPTH_SCALES,
	type ZoomDepth,
} from "../types";
import { applySettingsPatch, readSettings, type SettingsPatch } from "./editSettings";

export type EditInput = {
	appearance: ReturnType<typeof useAppearanceState>;
	timeline: ReturnType<typeof useTimelineState>;
	editing: ReturnType<typeof useTimelineEditingController>;
	projectController: ReturnType<typeof useEditorProjectController>;
	timelineRef: RefObject<TimelineEditorHandle | null>;
	aspectRatio: AspectRatio;
	setAspectRatio: (aspect: AspectRatio) => void;
	currentTime: number;
	duration: number;
	handleShowCursorChange: (show: boolean) => void;
};

type Helpers = {
	state: () => EditorState;
	whenReady: (what: string) => Promise<void>;
	refuseWhileBusy: () => void;
};

const RENDER_TIMEOUT_MS = 5_000;
const ms = (seconds: number) => Math.round(seconds * 1000);
const sec = (milliseconds: number) => Math.round(milliseconds) / 1000;
const capitalize = (key: string) => key.charAt(0).toUpperCase() + key.slice(1);

function requireNumber(value: number | undefined, name: string): number {
	if (typeof value !== "number" || !Number.isFinite(value))
		throw new Error(`${name} is required.`);
	return value;
}

export function createMcpEditHandlers(
	latest: MutableRefObject<EditInput>,
	{ state, whenReady, refuseWhileBusy }: Helpers,
): McpBridgeHandlers {
	const snapshot = (note?: string): EditSnapshot => {
		const { appearance, timeline, aspectRatio, currentTime } = latest.current;
		const values = appearance as unknown as Parameters<typeof readSettings>[0];
		return {
			editor: state(),
			playheadSeconds: currentTime,
			settings: readSettings(values, aspectRatio),
			clips: timeline.clipRegions.map((clip) => ({
				id: clip.id,
				startSeconds: sec(clip.startMs),
				endSeconds: sec(clip.endMs),
				sourceStartSeconds: sec(clip.sourceStartMs ?? clip.startMs),
				speed: clip.speed,
				muted: Boolean(clip.muted),
			})),
			zooms: timeline.zoomRegions.map((zoom) => ({
				id: zoom.id,
				startSeconds: sec(zoom.startMs),
				endSeconds: sec(zoom.endMs),
				depth: zoom.depth,
				scale: ZOOM_DEPTH_SCALES[zoom.depth],
				focusX: zoom.focus.cx,
				focusY: zoom.focus.cy,
				mode: zoom.mode ?? "auto",
			})),
			layers: timeline.annotationRegions.map((layer) => ({
				id: layer.id,
				type: layer.type,
				startSeconds: sec(layer.startMs),
				endSeconds: sec(layer.endMs),
				text: layer.type === "text" ? (layer.textContent ?? layer.content) : null,
				x: layer.position.x,
				y: layer.position.y,
				width: layer.size.width,
				height: layer.size.height,
				track: layer.trackIndex ?? 0,
			})),
			audio: timeline.audioRegions.map((audio) => ({
				id: audio.id,
				path: audio.audioPath,
				startSeconds: sec(audio.startMs),
				endSeconds: sec(audio.endMs),
				volume: audio.volume,
			})),
			...(note ? { note } : {}),
		};
	};

	/** Before an edit: the project is loaded and not exporting. */
	const begin = async () => {
		refuseWhileBusy();
		await whenReady("edit");
	};
	/** After an edit: the next render, so the answer shows the new state. */
	const settle = () => new Promise<void>((resolve) => window.setTimeout(resolve, 50));

	const span = (
		edit: { startSeconds?: number; endSeconds?: number },
		fallback?: { startMs: number; endMs: number },
	) => {
		const durationMs = ms(latest.current.duration);
		const start = edit.startSeconds !== undefined ? ms(edit.startSeconds) : fallback?.startMs;
		const end = edit.endSeconds !== undefined ? ms(edit.endSeconds) : fallback?.endMs;
		if (start === undefined || end === undefined)
			throw new Error("startSeconds and endSeconds are required.");
		const clampedStart = Math.max(0, Math.min(start, durationMs));
		const clampedEnd = Math.max(0, Math.min(end, durationMs));
		if (clampedEnd - clampedStart < 50)
			throw new Error("The range must be at least 0.05 s long and inside the video.");
		return { start: clampedStart, end: clampedEnd };
	};

	const newId = async (read: () => { id: string }[], before: Set<string>, what: string) => {
		let found: string | undefined;
		await waitFor(
			() => {
				found = read().find((item) => !before.has(item.id))?.id;
				return Boolean(found);
			},
			RENDER_TIMEOUT_MS,
			`The ${what} was not added.`,
		);
		return found as string;
	};

	const requireId = <T extends { id: string }>(
		items: T[],
		id: string | undefined,
		what: string,
	): T => {
		const item = items.find((candidate) => candidate.id === id);
		if (!item) throw new Error(`No ${what} with id "${id}". Read the ids with get_edit_state.`);
		return item;
	};

	const applyLayerFields = (id: string, edit: LayerEdit) => {
		const commands = latest.current.editing.annotationCommands;
		if (edit.type) commands.handleAnnotationTypeChange(id, edit.type);
		if (edit.text !== undefined) commands.handleAnnotationContentChange(id, edit.text);
		if (edit.imageDataUrl !== undefined)
			commands.handleAnnotationContentChange(id, edit.imageDataUrl);
		const current = latest.current.timeline.annotationRegions.find((layer) => layer.id === id);
		if (edit.x !== undefined || edit.y !== undefined) {
			commands.handleAnnotationPositionChange(id, {
				x: Math.min(100, Math.max(0, edit.x ?? current?.position.x ?? 50)),
				y: Math.min(100, Math.max(0, edit.y ?? current?.position.y ?? 50)),
			});
		}
		if (edit.width !== undefined || edit.height !== undefined) {
			commands.handleAnnotationSizeChange(id, {
				width: Math.min(100, Math.max(1, edit.width ?? current?.size.width ?? 30)),
				height: Math.min(100, Math.max(1, edit.height ?? current?.size.height ?? 20)),
			});
		}
		const style: Partial<AnnotationRegion["style"]> = {};
		if (edit.color) style.color = edit.color;
		if (edit.backgroundColor) style.backgroundColor = edit.backgroundColor;
		if (edit.fontSize !== undefined) style.fontSize = Math.min(200, Math.max(8, edit.fontSize));
		if (edit.fontWeight) style.fontWeight = edit.fontWeight;
		if (edit.textAlign) style.textAlign = edit.textAlign;
		if (Object.keys(style).length > 0) commands.handleAnnotationStyleChange(id, style);
		if (edit.blurIntensity !== undefined) {
			commands.handleAnnotationBlurIntensityChange(
				id,
				Math.min(100, Math.max(1, edit.blurIntensity)),
			);
		}
	};

	return {
		"editor.edit_state": async () => {
			await whenReady("read the edit");
			return snapshot();
		},

		"editor.update_settings": async ({ patch }) => {
			await begin();
			const current = latest.current;
			const settings = patch as SettingsPatch;
			const changed = applySettingsPatch(settings, {
				values: current.appearance as unknown as Parameters<typeof readSettings>[0],
				set: (key, value) => {
					if (key === "showCursor") {
						latest.current.handleShowCursorChange(Boolean(value));
						return;
					}
					const setter = (
						latest.current.appearance as unknown as Record<string, unknown>
					)[`set${capitalize(key)}`];
					if (typeof setter !== "function") throw new Error(`${key} cannot be changed.`);
					(setter as (next: unknown) => void)(value);
				},
				setPadding: (padding) => latest.current.appearance.setPadding(padding),
				setCropRegion: (crop) => latest.current.appearance.setCropRegion(crop),
				setWebcam: (webcam) => latest.current.appearance.setWebcam(webcam),
				setAspectRatio: (aspect) => latest.current.setAspectRatio(aspect),
			});
			await settle();
			return snapshot(
				changed.length ? `Changed ${changed.join(", ")}.` : "Nothing to change.",
			);
		},

		"editor.zoom": async (edit: ZoomEdit) => {
			const added = edit.action === "add";
			await begin();
			const { timeline, editing } = latest.current;
			const depthOf = (value: number | undefined, fallback: ZoomDepth): ZoomDepth =>
				value === undefined
					? fallback
					: (Math.min(6, Math.max(1, Math.round(value))) as ZoomDepth);
			if (edit.action === "suggest") {
				const before = timeline.zoomRegions.length;
				latest.current.timelineRef.current?.suggestZooms();
				await waitFor(
					() => latest.current.timeline.zoomRegions.length !== before,
					15_000,
					"No zooms were suggested for this recording.",
				).catch(() => undefined);
				return snapshot(
					`${latest.current.timeline.zoomRegions.length - before} zooms suggested from the cursor.`,
				);
			}
			if (edit.action === "add") {
				const range = span(edit);
				const before = new Set(timeline.zoomRegions.map((zoom) => zoom.id));
				editing.zoomCommands.handleZoomAdded(range);
				const id = await newId(() => latest.current.timeline.zoomRegions, before, "zoom");
				edit = {
					...edit,
					id,
					action: "update",
					startSeconds: undefined,
					endSeconds: undefined,
				};
			}
			const zoom = requireId(latest.current.timeline.zoomRegions, edit.id, "zoom");
			if (edit.action === "delete") {
				latest.current.editing.zoomCommands.handleZoomDelete(zoom.id);
				await settle();
				return snapshot(`Deleted ${zoom.id}.`);
			}
			if (edit.startSeconds !== undefined || edit.endSeconds !== undefined) {
				latest.current.editing.zoomCommands.handleZoomSpanChange(zoom.id, span(edit, zoom));
			}
			const depth = depthOf(edit.depth, zoom.depth);
			latest.current.timeline.setZoomRegions((current) =>
				current.map((region) =>
					region.id === zoom.id
						? {
								...region,
								depth,
								mode: edit.mode ?? region.mode,
								focus: clampFocusToDepth(
									{
										cx: Math.min(
											1,
											Math.max(0, edit.focusX ?? region.focus.cx),
										),
										cy: Math.min(
											1,
											Math.max(0, edit.focusY ?? region.focus.cy),
										),
									},
									depth,
								),
							}
						: region,
				),
			);
			await settle();
			return snapshot(`${added ? "Added" : "Updated"} ${zoom.id}.`);
		},

		"editor.clip": async (edit: ClipEdit) => {
			await begin();
			const clipsNow = () => latest.current.timeline.clipRegions;
			const splitAt = async (seconds: number) => {
				const before = clipsNow().length;
				latest.current.editing.clipCommands.handleClipSplit(ms(seconds));
				await waitFor(
					() => clipsNow().length > before,
					RENDER_TIMEOUT_MS,
					`Could not split at ${seconds} s (too close to a clip edge?).`,
				);
			};
			if (edit.action === "split") {
				await splitAt(requireNumber(edit.atSeconds, "atSeconds"));
				return snapshot(`Split at ${edit.atSeconds} s.`);
			}
			if (edit.action === "cut") {
				const start = requireNumber(edit.startSeconds, "startSeconds");
				const end = requireNumber(edit.endSeconds, "endSeconds");
				if (end - start < 0.05) throw new Error("endSeconds must be after startSeconds.");
				const edges = (value: number) =>
					clipsNow().some(
						(clip) =>
							Math.abs(clip.startMs - ms(value)) < 20 ||
							Math.abs(clip.endMs - ms(value)) < 20,
					);
				if (!edges(start)) await splitAt(start);
				if (!edges(end)) await splitAt(end);
				const removed = clipsNow().filter(
					(clip) => clip.startMs >= ms(start) - 20 && clip.endMs <= ms(end) + 20,
				);
				if (removed.length === 0) throw new Error("Nothing to cut in that range.");
				for (const clip of removed) {
					const count = clipsNow().length;
					latest.current.editing.clipCommands.handleClipDelete(clip.id);
					await waitFor(
						() => clipsNow().length < count,
						RENDER_TIMEOUT_MS,
						"The cut did not apply.",
					);
				}
				return snapshot(`Cut ${start}–${end} s out; what came after moved back.`);
			}
			const clip = requireId(clipsNow(), edit.id, "clip");
			if (edit.action === "delete") {
				latest.current.editing.clipCommands.handleClipDelete(clip.id);
				await settle();
				return snapshot(`Deleted ${clip.id}.`);
			}
			if (edit.startSeconds !== undefined || edit.endSeconds !== undefined) {
				latest.current.editing.clipCommands.handleClipSpanChange(clip.id, {
					start: edit.startSeconds !== undefined ? ms(edit.startSeconds) : clip.startMs,
					end: edit.endSeconds !== undefined ? ms(edit.endSeconds) : clip.endMs,
				});
				await settle();
			}
			if (edit.muted !== undefined) {
				const muted = edit.muted;
				latest.current.timeline.setClipRegions((current) =>
					current.map((region) =>
						region.id === clip.id ? { ...region, muted } : region,
					),
				);
			}
			if (edit.speed !== undefined) {
				const speed = Math.min(16, Math.max(0.1, edit.speed));
				latest.current.editing.clipCommands.handleSelectClip(clip.id);
				await waitFor(
					() => latest.current.timeline.selectedClipId === clip.id,
					RENDER_TIMEOUT_MS,
					"Could not select the clip.",
				);
				latest.current.editing.clipCommands.handleClipSpeedChange(speed);
			}
			await settle();
			return snapshot(`Updated ${clip.id}.`);
		},

		"editor.layer": async (edit: LayerEdit) => {
			await begin();
			const layersNow = () => latest.current.timeline.annotationRegions;
			if (edit.action === "add") {
				const range = span(edit);
				if (edit.type === "image" && !edit.imageDataUrl)
					throw new Error("An image layer needs imagePath.");
				const before = new Set(layersNow().map((layer) => layer.id));
				latest.current.editing.annotationCommands.handleAnnotationAdded(
					range,
					Math.max(0, Math.round(edit.track ?? 0)),
				);
				const id = await newId(layersNow, before, "layer");
				applyLayerFields(id, {
					...edit,
					type: edit.type ?? "text",
					text: edit.text ?? (edit.type && edit.type !== "text" ? undefined : "Texto"),
				});
				await settle();
				return snapshot(`Added ${id}.`);
			}
			const layer = requireId(layersNow(), edit.id, "layer");
			if (edit.action === "delete") {
				latest.current.editing.annotationCommands.handleAnnotationDelete(layer.id);
				await settle();
				return snapshot(`Deleted ${layer.id}.`);
			}
			if (
				edit.startSeconds !== undefined ||
				edit.endSeconds !== undefined ||
				edit.track !== undefined
			) {
				latest.current.editing.annotationCommands.handleAnnotationSpanChange(
					layer.id,
					span(edit, layer),
					edit.track,
				);
			}
			applyLayerFields(layer.id, edit);
			await settle();
			return snapshot(`Updated ${layer.id}.`);
		},

		"editor.audio": async (edit: AudioEdit) => {
			const added = edit.action === "add";
			await begin();
			const audioNow = () => latest.current.timeline.audioRegions;
			if (edit.action === "add") {
				if (!edit.path) throw new Error("path is required.");
				const range = span({
					startSeconds: edit.startSeconds ?? 0,
					endSeconds: edit.endSeconds ?? latest.current.duration,
				});
				const before = new Set(audioNow().map((audio) => audio.id));
				latest.current.editing.audioCommands.handleAudioAdded(range, edit.path);
				const id = await newId(audioNow, before, "audio");
				edit = {
					...edit,
					id,
					action: "update",
					startSeconds: undefined,
					endSeconds: undefined,
				};
			}
			const audio = requireId(audioNow(), edit.id, "audio");
			if (edit.action === "delete") {
				latest.current.editing.audioCommands.handleAudioDelete(audio.id);
				await settle();
				return snapshot(`Deleted ${audio.id}.`);
			}
			if (edit.startSeconds !== undefined || edit.endSeconds !== undefined) {
				latest.current.editing.audioCommands.handleAudioSpanChange(
					audio.id,
					span(edit, audio),
				);
			}
			if (edit.volume !== undefined) {
				const volume = Math.min(1, Math.max(0, edit.volume));
				latest.current.timeline.setAudioRegions((current) =>
					current.map((region) =>
						region.id === audio.id ? { ...region, volume } : region,
					),
				);
			}
			await settle();
			return snapshot(`${added ? "Added" : "Updated"} ${audio.id}.`);
		},

		"editor.playhead": async ({ seconds, play }) => {
			await whenReady("move the playhead");
			const playback = latest.current.editing.playback;
			if (seconds !== undefined) {
				const target = Math.min(latest.current.duration, Math.max(0, seconds));
				playback.handleSeek(target, { pause: play !== true });
			}
			if (play === true) playback.startPlayback();
			if (play === false && seconds === undefined)
				playback.handleSeek(latest.current.currentTime, { pause: true });
			await settle();
			return snapshot();
		},

		"editor.preview_rect": async ({ seconds }) => {
			await whenReady("show a frame");
			const playback = latest.current.editing.playback;
			if (seconds !== undefined) {
				playback.handleSeek(Math.min(latest.current.duration, Math.max(0, seconds)), {
					pause: true,
				});
			}
			// The preview draws the frame after the seek lands.
			await new Promise<void>((resolve) => window.setTimeout(resolve, 600));
			const frame = document.querySelector(".editor-preview-frame");
			if (!frame) throw new Error("The preview is not on screen.");
			const rect = frame.getBoundingClientRect();
			const x = Math.max(0, rect.left);
			const y = Math.max(0, rect.top);
			const right = Math.min(window.innerWidth, rect.right);
			const bottom = Math.min(window.innerHeight, rect.bottom);
			if (right - x < 10 || bottom - y < 10)
				throw new Error("The preview is hidden; open the editor window.");
			return {
				x: Math.round(x),
				y: Math.round(y),
				width: Math.round(right - x),
				height: Math.round(bottom - y),
				playheadSeconds: latest.current.currentTime,
			};
		},

		"editor.history": async ({ action }) => {
			await begin();
			const { history, saveActions } = latest.current.projectController;
			if (action === "undo") {
				if (!history.canUndo) throw new Error("Nothing to undo.");
				history.handleUndo();
			} else if (action === "redo") {
				if (!history.canRedo) throw new Error("Nothing to redo.");
				history.handleRedo();
			} else {
				await saveActions.saveProject(false, {
					silent: true,
					remountPreviewAfterSave: false,
				});
			}
			await settle();
			return snapshot(
				action === "save"
					? "Saved."
					: `${action === "undo" ? "Undid" : "Redid"} the last timeline change.`,
			);
		},
	};
}
