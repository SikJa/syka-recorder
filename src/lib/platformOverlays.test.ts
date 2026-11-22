import { describe, expect, it } from "vitest";
import {
	ANDROID_OVERLAYS,
	normalizePlatformOverlayPreference,
	PLATFORM_OVERLAYS,
	platformOverlay,
	platformsForFrame,
} from "./platformOverlays";

const EVERY_OVERLAY = [...Object.values(PLATFORM_OVERLAYS), ...Object.values(ANDROID_OVERLAYS)];

describe("platform overlays", () => {
	it("keeps every element and safe area inside the frame", () => {
		for (const overlay of EVERY_OVERLAY) {
			for (const box of [...overlay.elements, ...(overlay.safe ? [overlay.safe] : [])]) {
				expect(box.x).toBeGreaterThanOrEqual(0);
				expect(box.y).toBeGreaterThanOrEqual(0);
				expect(box.x + box.w).toBeLessThanOrEqual(1.0001);
				expect(box.y + box.h).toBeLessThanOrEqual(1.0001);
			}
		}
	});
	it("matches the published safe areas", () => {
		// Meta: 14% top, 35% bottom, 6% sides. TikTok: 240/660/120 px of 1080x1920.
		expect(PLATFORM_OVERLAYS.reels.safe).toEqual({ x: 0.06, y: 0.14, w: 0.88, h: 0.51 });
		const tiktok = PLATFORM_OVERLAYS.tiktok.safe!;
		expect(tiktok.y * 1920).toBeCloseTo(240, 0);
		expect((1 - tiktok.y - tiktok.h) * 1920).toBeCloseTo(660, -1);
	});
	it("offers only the apps that match the frame's shape", () => {
		expect(platformsForFrame(1080, 1920).map((overlay) => overlay.id)).toEqual([
			"tiktok",
			"reels",
			"stories",
			"shorts",
		]);
		expect(platformsForFrame(1920, 1080).map((overlay) => overlay.id)).toEqual([
			"youtube",
			"youtube-mobile",
		]);
	});
	it("restores a saved choice and ignores unknown values", () => {
		expect(
			normalizePlatformOverlayPreference({
				platform: "shorts",
				mode: "safe",
				device: "android",
			}),
		).toEqual({ platform: "shorts", mode: "safe", device: "android" });
		expect(normalizePlatformOverlayPreference({ platform: "reels" }).device).toBe("iphone");
		expect(normalizePlatformOverlayPreference({ platform: "myspace" }).platform).toBeNull();
		expect(normalizePlatformOverlayPreference("junk").mode).toBe("app");
	});
	it("draws each app in its own icon style, as measured", () => {
		const glyphs = (id: keyof typeof PLATFORM_OVERLAYS) =>
			Object.fromEntries(
				PLATFORM_OVERLAYS[id].elements
					.filter((element) => element.kind === "icon")
					.map((element) => [element.id, `${element.glyph}:${element.weight}`]),
			);
		// TikTok fills its icons; Instagram and Shorts outline them.
		expect(glyphs("tiktok").like).toBe("Heart:fill");
		expect(glyphs("reels").like).toBe("Heart:regular");
		expect(glyphs("reels").share).toBe("PaperPlaneTilt:regular");
		expect(glyphs("shorts").like).toBe("Heart:regular");
		const subscribe = PLATFORM_OVERLAYS.shorts.elements.find(
			(element) => element.id === "subscribe",
		);
		expect(subscribe).toMatchObject({ fill: "#FFFFFF", color: "#0F0F0F" });
	});
	it("only references glyphs that exist", async () => {
		const { PLATFORM_GLYPHS } = await import("./platformGlyphs");
		for (const overlay of EVERY_OVERLAY)
			for (const element of overlay.elements)
				if (element.glyph) expect(PLATFORM_GLYPHS).toHaveProperty(element.glyph);
	});
	it("draws Reels for iPhone by default, with iOS 26's floating tab bar", () => {
		const ids = (device: "iphone" | "android") =>
			platformOverlay("reels", device).elements.map((element) => element.id);
		expect(ids("iphone")).toContain("tab-bar");
		expect(ids("iphone")).toContain("tab-friends");
		expect(ids("android")).not.toContain("tab-bar");
		expect(ids("android")).toContain("follow");
		// Apps without an Android variant look the same on both phones.
		expect(platformOverlay("tiktok", "android")).toBe(PLATFORM_OVERLAYS.tiktok);
	});
});
