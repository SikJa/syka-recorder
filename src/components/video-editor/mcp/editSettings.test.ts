import { describe, expect, it } from "vitest";
import { DEFAULT_CROP_REGION, type WebcamOverlaySettings } from "../types";
import { applySettingsPatch, readSettings, type SettingsTarget } from "./editSettings";

function target() {
	const values: Record<string, unknown> = {
		wallpaper: "#101014",
		backgroundBlur: 1,
		borderRadius: 8,
		padding: { top: 9, bottom: 9, left: 9, right: 9, linked: true },
		cropRegion: { ...DEFAULT_CROP_REGION },
		webcam: {
			enabled: false,
			sourcePath: "C:/cam.webm",
			positionPreset: "bottom-right",
			corner: "bottom-right",
			positionX: 1,
			positionY: 1,
			size: 30,
		} as unknown as WebcamOverlaySettings,
	};
	let aspect = "16:9";
	const t: SettingsTarget = {
		values: values as SettingsTarget["values"],
		set: (key, value) => {
			values[key] = value;
		},
		setPadding: (padding) => {
			values.padding = padding;
		},
		setCropRegion: (crop) => {
			values.cropRegion = crop;
		},
		setWebcam: (webcam) => {
			values.webcam = webcam;
		},
		setAspectRatio: (next) => {
			aspect = next;
		},
	};
	return { t, values, aspect: () => aspect };
}

describe("MCP settings patch", () => {
	it("clamps numbers to the panel's ranges", () => {
		const { t, values } = target();
		expect(
			applySettingsPatch({ backgroundBlur: 40, cursorSize: 0.1, padding: 999 }, t),
		).toEqual(["backgroundBlur", "cursorSize", "padding"]);
		expect(values.backgroundBlur).toBe(8);
		expect(values.cursorSize).toBe(0.5);
		expect(values.padding).toEqual({
			top: 250,
			bottom: 250,
			left: 100,
			right: 100,
			linked: false,
		});
	});

	it("changes nothing when one value does not fit", () => {
		const { t, values } = target();
		expect(() =>
			applySettingsPatch({ backgroundBlur: 2, cursorClickEffect: "fireworks" }, t),
		).toThrow(/cursorClickEffect/);
		expect(values.backgroundBlur).toBe(1);
	});

	it("sets the frame: aspect ratio, crop and removing the background", () => {
		const { t, values, aspect } = target();
		applySettingsPatch({ aspectRatio: "9:16", crop: { x: 0.9, width: 0.5 } }, t);
		expect(aspect()).toBe("9:16");
		expect(values.cropRegion).toEqual({ x: 0.9, y: 0, width: 0.1, height: 1 });
		applySettingsPatch({ removeBackground: true }, t);
		expect(aspect()).toBe("native");
		expect(() => applySettingsPatch({ aspectRatio: "wide" }, t)).toThrow(/aspectRatio/);
	});

	it("moves the camera to a preset and reads the settings back by group", () => {
		const { t, values } = target();
		applySettingsPatch({ webcam: { enabled: true, position: "top-left", size: 500 } }, t);
		const webcam = values.webcam as WebcamOverlaySettings;
		expect(webcam).toMatchObject({
			enabled: true,
			positionPreset: "top-left",
			corner: "top-left",
			size: 100,
		});
		const read = readSettings(values as SettingsTarget["values"], "9:16");
		expect(read.frame.aspectRatio).toBe("9:16");
		expect(read.webcam).toMatchObject({ hasFootage: true, position: "top-left" });
		expect(read.scene).toHaveProperty("wallpaper", "#101014");
	});

	it("describes an uploaded background instead of returning its base64", () => {
		const { values } = target();
		values.wallpaper = `data:image/jpeg;base64,${"A".repeat(400_000)}`;
		const read = readSettings(values as SettingsTarget["values"], "16:9");
		expect(read.scene.wallpaper).toBe("custom image/jpeg uploaded by the person (293 KB)");
		expect(JSON.stringify(read).length).toBeLessThan(10_000);
	});

	it("applies a motion preset's values", () => {
		const { t, values } = target();
		applySettingsPatch({ motionPreset: "focused" }, t);
		expect(values.zoomInDurationMs).toBe(200);
		expect(values).not.toHaveProperty("label");
	});
});
