// The editor's settings as agents see and change them over MCP: one flat
// patch, every value checked and clamped to the same range as its control in
// the panel, so an agent can never put the editor in a state a person could
// not reach by hand.

import type { AspectRatio } from "@/utils/aspectRatioUtils";
import { isCustomAspectRatio } from "@/utils/aspectRatioUtils";
import { CURSOR_MOTION_PRESETS, type CursorMotionPresetId } from "../cursorMotionPresets";
import type { CropRegion, Padding, WebcamOverlaySettings, WebcamPositionPreset } from "../types";
import type { VerticalFramingMode } from "../videoPlayback/verticalFraming";

/** Numbers: the panel's range for each. */
export const NUMBER_SETTINGS = {
	backgroundBlur: [0, 8],
	shadowIntensity: [0, 1],
	borderRadius: [0, 50],
	zoomInDurationMs: [60, 4000],
	zoomOutDurationMs: [60, 4000],
	zoomInOverlapMs: [0, 4000],
	connectedZoomGapMs: [0, 5000],
	connectedZoomDurationMs: [60, 4000],
	zoomMotionBlur: [0, 2],
	zoomSmoothness: [0, 1],
	cameraSpringStiffnessMultiplier: [0.25, 3],
	cameraSpringDampingMultiplier: [0.25, 3],
	cameraSpringMassMultiplier: [0.25, 3],
	cursorSize: [0.5, 10],
	cursorSmoothing: [0, 2],
	cursorSpringStiffnessMultiplier: [0.25, 3],
	cursorSpringDampingMultiplier: [0.25, 3],
	cursorSpringMassMultiplier: [0.25, 3],
	cursorMotionBlur: [0, 2],
	cursorClickEffectScale: [0.5, 2],
	cursorClickEffectOpacity: [0, 1],
	cursorClickEffectDurationMs: [100, 3000],
	cursorClickBounce: [0, 5],
	cursorClickBounceDuration: [50, 2000],
	cursorSway: [0, 2],
} as const satisfies Record<string, readonly [number, number]>;

export const BOOLEAN_SETTINGS = [
	"showCursor",
	"loopCursor",
	"connectZooms",
	"zoomClassicMode",
	"autoApplyFreshRecordingAutoZooms",
] as const;

export const CHOICE_SETTINGS = {
	verticalFraming: ["follow", "fit"],
	cursorStyle: ["figma", "macos", "tahoe", "tahoe-inverted", "windows11", "dot"],
	cursorClickEffect: ["none", "spotlight", "ripple", "echo"],
	zoomInEasing: ["recordly", "glide", "smooth", "snappy", "linear"],
	zoomOutEasing: ["recordly", "glide", "smooth", "snappy", "linear"],
	connectedZoomEasing: ["recordly", "glide", "smooth", "snappy", "linear"],
} as const;

export const WEBCAM_POSITIONS: readonly WebcamPositionPreset[] = [
	"top-left",
	"top-center",
	"top-right",
	"center-left",
	"center",
	"center-right",
	"bottom-left",
	"bottom-center",
	"bottom-right",
];

type NumberKey = keyof typeof NUMBER_SETTINGS;
type BooleanKey = (typeof BOOLEAN_SETTINGS)[number];
type ChoiceKey = keyof typeof CHOICE_SETTINGS;

export type WebcamPatch = Partial<
	Pick<
		WebcamOverlaySettings,
		| "enabled"
		| "mirror"
		| "positionX"
		| "positionY"
		| "size"
		| "reactToZoom"
		| "roundness"
		| "shadow"
		| "margin"
		| "timeOffsetMs"
	> & { position: WebcamPositionPreset }
>;

/** What an agent may send: any subset. */
export type SettingsPatch = Partial<Record<NumberKey, number>> &
	Partial<Record<BooleanKey, boolean>> &
	Partial<Record<ChoiceKey, string>> & {
		/** Hex color, gradient CSS, or a path to an image or video. */
		wallpaper?: string;
		cursorClickEffectColor?: string;
		/** One number for every side, or each side. Top and bottom 0–250, sides 0–100. */
		padding?: number | Partial<Omit<Padding, "linked">>;
		/** The scene without background: the recording alone, at its own shape. */
		removeBackground?: boolean;
		aspectRatio?: string;
		/** Shares of the recording (0–1) kept by "Recortar video". */
		crop?: Partial<CropRegion>;
		webcam?: WebcamPatch;
		motionPreset?: CursorMotionPresetId;
	};

/** The setters the patch needs, by name: the editor's appearance state, plus a few from elsewhere. */
export type SettingsTarget = {
	values: Record<string, unknown> & {
		padding: Padding;
		cropRegion: CropRegion;
		webcam: WebcamOverlaySettings;
	};
	set(key: string, value: unknown): void;
	setPadding(padding: Padding): void;
	setCropRegion(crop: CropRegion): void;
	setWebcam(webcam: WebcamOverlaySettings): void;
	setAspectRatio(aspect: AspectRatio): void;
};

const clamp = (value: number, [min, max]: readonly [number, number]) =>
	Math.min(max, Math.max(min, value));

const HEX = /^#[0-9a-f]{6}([0-9a-f]{2})?$/i;
const PRESET_ASPECTS = ["native", "16:9", "9:16", "1:1", "4:3", "4:5", "16:10", "10:16"];

/**
 * Applies a patch, returning the names it changed. Throws on a value that
 * does not fit its setting, before changing anything, so a bad patch is all
 * or nothing.
 */
export function applySettingsPatch(patch: SettingsPatch, target: SettingsTarget): string[] {
	const writes: (() => void)[] = [];
	const changed: string[] = [];
	const write = (name: string, run: () => void) => {
		changed.push(name);
		writes.push(run);
	};

	if (patch.motionPreset !== undefined) {
		const preset = CURSOR_MOTION_PRESETS[patch.motionPreset];
		if (!preset)
			throw new Error(
				`motionPreset must be one of: ${Object.keys(CURSOR_MOTION_PRESETS).join(", ")}.`,
			);
		write("motionPreset", () => {
			for (const [key, value] of Object.entries(preset)) {
				if (key !== "id" && key !== "label") target.set(key, value);
			}
		});
	}
	for (const [key, range] of Object.entries(NUMBER_SETTINGS) as [
		NumberKey,
		readonly [number, number],
	][]) {
		const value = patch[key];
		if (value === undefined) continue;
		if (typeof value !== "number" || !Number.isFinite(value))
			throw new Error(`${key} must be a number.`);
		write(key, () => target.set(key, clamp(value, range)));
	}
	for (const key of BOOLEAN_SETTINGS) {
		const value = patch[key];
		if (value === undefined) continue;
		if (typeof value !== "boolean") throw new Error(`${key} must be true or false.`);
		write(key, () => target.set(key, value));
	}
	for (const [key, options] of Object.entries(CHOICE_SETTINGS) as [
		ChoiceKey,
		readonly string[],
	][]) {
		const value = patch[key];
		if (value === undefined) continue;
		if (!options.includes(value))
			throw new Error(`${key} must be one of: ${options.join(", ")}.`);
		write(key, () => target.set(key, value as VerticalFramingMode));
	}
	if (patch.wallpaper !== undefined) {
		if (typeof patch.wallpaper !== "string" || !patch.wallpaper.trim())
			throw new Error("wallpaper must be a color, gradient or file path.");
		const wallpaper = patch.wallpaper.trim();
		// The description readSettings gives for an uploaded image means "keep it".
		if (wallpaper !== describeWallpaper(target.values.wallpaper))
			write("wallpaper", () => target.set("wallpaper", wallpaper));
	}
	if (patch.cursorClickEffectColor !== undefined) {
		if (!HEX.test(patch.cursorClickEffectColor))
			throw new Error("cursorClickEffectColor must be a hex color like #2563EB.");
		const color = patch.cursorClickEffectColor;
		write("cursorClickEffectColor", () => target.set("cursorClickEffectColor", color));
	}
	if (patch.padding !== undefined) {
		const current = target.values.padding;
		const sides =
			typeof patch.padding === "number"
				? {
						top: patch.padding,
						bottom: patch.padding,
						left: patch.padding,
						right: patch.padding,
					}
				: patch.padding;
		const next: Padding = { ...current };
		for (const side of ["top", "bottom", "left", "right"] as const) {
			const value = sides[side];
			if (value === undefined) continue;
			if (typeof value !== "number" || !Number.isFinite(value))
				throw new Error(`padding.${side} must be a number.`);
			next[side] = clamp(value, side === "top" || side === "bottom" ? [0, 250] : [0, 100]);
		}
		next.linked =
			next.top === next.bottom && next.bottom === next.left && next.left === next.right;
		write("padding", () => target.setPadding(next));
	}
	if (patch.aspectRatio !== undefined) {
		const aspect = patch.aspectRatio.trim();
		if (!PRESET_ASPECTS.includes(aspect) && !isCustomAspectRatio(aspect)) {
			throw new Error(`aspectRatio must be one of ${PRESET_ASPECTS.join(", ")} or "W:H".`);
		}
		write("aspectRatio", () => target.setAspectRatio(aspect as AspectRatio));
	}
	if (patch.removeBackground !== undefined) {
		const remove = patch.removeBackground;
		write("removeBackground", () => {
			if (remove) {
				target.setAspectRatio("native");
				target.setPadding({ top: 0, bottom: 0, left: 0, right: 0, linked: true });
			} else if (patch.aspectRatio === undefined) {
				target.setAspectRatio("16:9");
			}
		});
	}
	if (patch.crop !== undefined) {
		const next = { ...target.values.cropRegion, ...patch.crop };
		for (const key of ["x", "y", "width", "height"] as const) {
			if (!Number.isFinite(next[key])) throw new Error(`crop.${key} must be a number.`);
		}
		const x = clamp(next.x, [0, 0.95]);
		const y = clamp(next.y, [0, 0.95]);
		const round = (value: number) => Math.round(value * 10_000) / 10_000;
		const crop = {
			x: round(x),
			y: round(y),
			width: round(clamp(next.width, [0.05, 1 - x])),
			height: round(clamp(next.height, [0.05, 1 - y])),
		};
		write("crop", () => target.setCropRegion(crop));
	}
	if (patch.webcam !== undefined) {
		const { position, ...rest } = patch.webcam;
		const next: WebcamOverlaySettings = { ...target.values.webcam };
		if (position !== undefined) {
			if (!WEBCAM_POSITIONS.includes(position))
				throw new Error(`webcam.position must be one of: ${WEBCAM_POSITIONS.join(", ")}.`);
			next.positionPreset = position;
			if (position.includes("-") && !position.includes("center"))
				next.corner = position as WebcamOverlaySettings["corner"];
		}
		const ranges: Record<string, readonly [number, number]> = {
			positionX: [0, 1],
			positionY: [0, 1],
			size: [10, 100],
			roundness: [0, 100],
			shadow: [0, 1],
			margin: [0, 200],
			timeOffsetMs: [-600_000, 600_000],
		};
		for (const [key, value] of Object.entries(rest)) {
			if (value === undefined) continue;
			if (key in ranges) {
				if (typeof value !== "number" || !Number.isFinite(value))
					throw new Error(`webcam.${key} must be a number.`);
				(next as unknown as Record<string, unknown>)[key] = clamp(value, ranges[key]);
				if (key === "positionX" || key === "positionY") next.positionPreset = "custom";
			} else if (key === "enabled" || key === "mirror" || key === "reactToZoom") {
				if (typeof value !== "boolean")
					throw new Error(`webcam.${key} must be true or false.`);
				(next as unknown as Record<string, unknown>)[key] = value;
			} else {
				throw new Error(`webcam.${key} is not a camera setting.`);
			}
		}
		if (next.enabled && !next.sourcePath)
			throw new Error("This project has no camera footage to show.");
		write("webcam", () => target.setWebcam(next));
	}
	for (const run of writes) run();
	return changed;
}

/**
 * A background the person uploaded is kept inline as a data URL, a megabyte
 * or more of base64 that tells an agent nothing: it is described instead.
 */
export function describeWallpaper(wallpaper: unknown): unknown {
	if (typeof wallpaper !== "string" || !wallpaper.startsWith("data:")) return wallpaper;
	const type = wallpaper.slice(5, wallpaper.indexOf(";") > 0 ? wallpaper.indexOf(";") : 30);
	const kb = Math.round(((wallpaper.length - wallpaper.indexOf(",") - 1) * 0.75) / 1024);
	return `custom ${type || "image"} uploaded by the person (${kb} KB)`;
}

/** Every setting an agent can change, with its current value. */
export function readSettings(values: SettingsTarget["values"], aspectRatio: string) {
	const pick = (keys: readonly string[]) =>
		Object.fromEntries(keys.map((key) => [key, values[key]]));
	const webcam = values.webcam;
	return {
		scene: {
			wallpaper: describeWallpaper(values.wallpaper),
			...pick(["backgroundBlur", "shadowIntensity", "borderRadius", "verticalFraming"]),
			padding: values.padding,
			removeBackground:
				aspectRatio === "native" &&
				values.padding.top === 0 &&
				values.padding.bottom === 0 &&
				values.padding.left === 0 &&
				values.padding.right === 0,
		},
		frame: { aspectRatio, crop: values.cropRegion },
		zoomMotion: pick([
			"connectZooms",
			"zoomInDurationMs",
			"zoomOutDurationMs",
			"zoomInOverlapMs",
			"connectedZoomGapMs",
			"connectedZoomDurationMs",
			"zoomInEasing",
			"zoomOutEasing",
			"connectedZoomEasing",
			"zoomMotionBlur",
			"zoomSmoothness",
			"zoomClassicMode",
			"cameraSpringStiffnessMultiplier",
			"cameraSpringDampingMultiplier",
			"cameraSpringMassMultiplier",
			"autoApplyFreshRecordingAutoZooms",
		]),
		cursor: pick([
			"showCursor",
			"loopCursor",
			"cursorStyle",
			"cursorSize",
			"cursorSmoothing",
			"cursorSpringStiffnessMultiplier",
			"cursorSpringDampingMultiplier",
			"cursorSpringMassMultiplier",
			"cursorMotionBlur",
			"cursorClickEffect",
			"cursorClickEffectColor",
			"cursorClickEffectScale",
			"cursorClickEffectOpacity",
			"cursorClickEffectDurationMs",
			"cursorClickBounce",
			"cursorClickBounceDuration",
			"cursorSway",
		]),
		webcam: {
			hasFootage: Boolean(webcam.sourcePath),
			enabled: webcam.enabled,
			mirror: webcam.mirror,
			position: webcam.positionPreset,
			positionX: webcam.positionX,
			positionY: webcam.positionY,
			size: webcam.size,
			reactToZoom: webcam.reactToZoom,
			roundness: webcam.roundness,
			shadow: webcam.shadow,
			margin: webcam.margin,
			timeOffsetMs: webcam.timeOffsetMs,
		},
	};
}
