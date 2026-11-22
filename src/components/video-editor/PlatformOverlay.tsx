import { useCallback, useState } from "react";
import { Button } from "@/components/ui/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Check, DeviceMobile } from "@/components/ui/icons";
import { glyphPaths } from "@/lib/platformGlyphs";
import {
	DEFAULT_PLATFORM_OVERLAY,
	normalizePlatformOverlayPreference,
	type OverlayElement,
	PLATFORM_OVERLAYS,
	type PlatformDevice,
	type PlatformOverlay,
	type PlatformOverlayPreference,
	platformOverlay,
} from "@/lib/platformOverlays";
import type { AspectRatio } from "@/utils/aspectRatioUtils";

const STORAGE_KEY = "syka.preview.platformOverlay.v1";

/** The app preview choice is per computer, like CapCut's: it never changes the project. */
export function usePlatformOverlayPreference() {
	const [preference, setState] = useState<PlatformOverlayPreference>(() => {
		try {
			return normalizePlatformOverlayPreference(
				JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null"),
			);
		} catch {
			return DEFAULT_PLATFORM_OVERLAY;
		}
	});
	const setPreference = useCallback((next: PlatformOverlayPreference) => {
		setState(next);
		try {
			localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
		} catch {
			/* Still applies for this session. */
		}
	}, []);
	return [preference, setPreference] as const;
}

/** Overlays are drawn for the exact formats the apps use: 9:16 and 16:9. */
export function overlaysForAspect(
	aspectRatio: AspectRatio,
	device: PlatformDevice,
): PlatformOverlay[] {
	const orientation =
		aspectRatio === "9:16" ? "portrait" : aspectRatio === "16:9" ? "landscape" : null;
	return Object.values(PLATFORM_OVERLAYS)
		.filter((overlay) => overlay.orientation === orientation)
		.map((overlay) => platformOverlay(overlay.id, device));
}

/**
 * The tool-row button: pick an app and see its interface over the video. Picking a
 * vertical app from a wide project switches to 9:16 (and YouTube to 16:9), so one
 * click shows the result.
 */
export function PlatformOverlayMenu({
	aspectRatio,
	preference,
	onChange,
	onNeedsAspect,
}: {
	aspectRatio: AspectRatio;
	preference: PlatformOverlayPreference;
	onChange: (next: PlatformOverlayPreference) => void;
	onNeedsAspect: (aspect: "9:16" | "16:9") => void;
}) {
	const shown = overlaysForAspect(aspectRatio, preference.device).find(
		(overlay) => overlay.id === preference.platform,
	);
	const item =
		"flex cursor-pointer items-center justify-between gap-3 text-muted-foreground hover:bg-foreground/10 hover:text-foreground";
	const choose = (overlay: PlatformOverlay) => {
		onChange({ ...preference, platform: overlay.id });
		const needed = overlay.orientation === "portrait" ? "9:16" : "16:9";
		if (aspectRatio !== needed) onNeedsAspect(needed);
	};
	const mark = (on: boolean) => (on ? <Check className="h-3 w-3 text-[#2563EB]" /> : null);
	return (
		<DropdownMenu>
			<DropdownMenuTrigger asChild>
				<Button
					variant="ghost"
					size="icon"
					className={`relative h-9 w-9 ${shown ? "text-accent" : ""}`}
					title={
						shown
							? `${shown.label}: medido de ${shown.measuredFrom}. Solo se ve acá; no se exporta.`
							: "Vista de app: TikTok, Instagram, YouTube. Solo se ve acá; no se exporta."
					}
					aria-label="Vista de app"
				>
					<DeviceMobile className="h-4 w-4" weight={shown ? "fill" : "regular"} />
					{shown ? (
						<span className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-[#2563EB]" />
					) : null}
				</Button>
			</DropdownMenuTrigger>
			<DropdownMenuContent align="start">
				<DropdownMenuItem
					className={item}
					onClick={() => onChange({ ...preference, platform: null })}
				>
					<span>Sin vista de app</span>
					{mark(!shown)}
				</DropdownMenuItem>
				{Object.values(PLATFORM_OVERLAYS).map((overlay) => (
					<DropdownMenuItem
						key={overlay.id}
						className={item}
						onClick={() => choose(overlay)}
					>
						<span>
							{overlay.label}
							<span className="ml-2 text-[11px] opacity-60">
								{overlay.orientation === "portrait" ? "9:16" : "16:9"}
							</span>
						</span>
						{mark(shown?.id === overlay.id)}
					</DropdownMenuItem>
				))}
				<DropdownMenuSeparator />
				<DropdownMenuItem
					className={item}
					onClick={() => onChange({ ...preference, mode: "app" })}
				>
					<span>Mostrar likes, comentarios y botones</span>
					{mark(preference.mode === "app")}
				</DropdownMenuItem>
				<DropdownMenuItem
					className={item}
					onClick={() => onChange({ ...preference, mode: "safe" })}
				>
					<span>Solo zonas seguras</span>
					{mark(preference.mode === "safe")}
				</DropdownMenuItem>
				<DropdownMenuSeparator />
				<DropdownMenuItem
					className={item}
					onClick={() => onChange({ ...preference, device: "iphone" })}
				>
					<span>Como en iPhone</span>
					{mark(preference.device === "iphone")}
				</DropdownMenuItem>
				<DropdownMenuItem
					className={item}
					onClick={() => onChange({ ...preference, device: "android" })}
				>
					<span>Como en Android</span>
					{mark(preference.device === "android")}
				</DropdownMenuItem>
			</DropdownMenuContent>
		</DropdownMenu>
	);
}

const SHADOW = "url(#syka-app-shadow)";

/** One element in frame pixels (W×H), the way the app draws it. */
function OverlayPart({ element, W, H }: { element: OverlayElement; W: number; H: number }) {
	const x = element.x * W,
		y = element.y * H,
		w = element.w * W,
		h = element.h * H;
	const color = element.color ?? "#FFFFFF";
	const opacity = element.opacity ?? 1;
	switch (element.kind) {
		case "icon": {
			const size = Math.min(w, h);
			const cx = x + w / 2,
				cy = y + h / 2;
			const glyph = element.glyph
				? glyphPaths(element.glyph, element.weight ?? "regular")
				: [];
			const scale = (size * (element.disc ? 0.55 : 1)) / 256;
			return (
				<g opacity={opacity}>
					{element.disc && <circle cx={cx} cy={cy} r={size / 2} fill="rgba(0,0,0,0.3)" />}
					<g
						transform={`translate(${cx} ${cy}) scale(${element.mirror ? -scale : scale} ${scale}) translate(-128 -128)`}
						fill={color}
						filter={element.disc ? undefined : SHADOW}
					>
						{glyph.map((d) => (
							<path key={d} d={d} />
						))}
					</g>
				</g>
			);
		}
		case "text":
			return (
				<text
					x={element.align === "center" ? x + w / 2 : x}
					y={y + h / 2}
					dominantBaseline="central"
					textAnchor={element.align === "center" ? "middle" : "start"}
					fontSize={(element.fontSize ?? 0.02) * H}
					fontWeight={element.fontWeight ?? 400}
					fill={color}
					opacity={opacity}
					filter={SHADOW}
				>
					{element.text}
				</text>
			);
		case "avatar": {
			const cx = x + w / 2,
				cy = y + h / 2;
			const size = Math.min(w, h);
			const badge = size * 0.32;
			return (
				<g>
					{element.shape === "rounded" ? (
						<rect
							x={cx - size / 2}
							y={cy - size / 2}
							width={size}
							height={size}
							rx={size * 0.18}
							fill="url(#syka-app-photo)"
							stroke={element.border ? "#FFFFFF" : "none"}
							strokeWidth={size * 0.05}
						/>
					) : (
						<circle
							cx={cx}
							cy={cy}
							r={size / 2}
							fill={element.glyph ? "#2B2B2B" : "url(#syka-app-photo)"}
							stroke={element.border ? "#FFFFFF" : "none"}
							strokeWidth={size * 0.035}
						/>
					)}
					{element.glyph && (
						<g
							transform={`translate(${cx} ${cy}) scale(${(size * 0.5) / 256}) translate(-128 -128)`}
							fill="#FFFFFF"
						>
							{glyphPaths(element.glyph, "fill").map((d) => (
								<path key={d} d={d} />
							))}
						</g>
					)}
					{element.badge === "follow" && (
						<g>
							<circle cx={cx} cy={cy + size / 2} r={badge / 2} fill="#FE2C55" />
							<g
								transform={`translate(${cx} ${cy + size / 2}) scale(${(badge * 0.7) / 256}) translate(-128 -128)`}
								fill="#FFFFFF"
							>
								{glyphPaths("Plus", "bold").map((d) => (
									<path key={d} d={d} />
								))}
							</g>
						</g>
					)}
				</g>
			);
		}
		case "pill": {
			const radius = (element.radius ?? 0.5) * h;
			return (
				<g opacity={opacity}>
					<rect
						x={x}
						y={y}
						width={w}
						height={h}
						rx={radius}
						fill={element.fill ?? "none"}
						stroke={element.stroke ?? "none"}
						strokeWidth={element.stroke ? Math.max(2, h * 0.045) : 0}
					/>
					{element.text && (
						<text
							x={x + w / 2}
							y={y + h / 2}
							dominantBaseline="central"
							textAnchor="middle"
							fontSize={(element.fontSize ?? 0.02) * H}
							fontWeight={element.fontWeight ?? 600}
							fill={color}
						>
							{element.text}
						</text>
					)}
				</g>
			);
		}
		case "progress": {
			const played = element.played ?? 0;
			const track = "rgba(255,255,255,0.3)";
			const fill = element.playedColor ?? "#FFFFFF";
			const segments = element.segments ?? 0;
			if (segments > 0) {
				const gap = W * 0.006;
				const segment = (w - gap * (segments - 1)) / segments;
				return (
					<g>
						{Array.from({ length: segments }, (_, index) => {
							const left = x + index * (segment + gap);
							const share = Math.min(1, Math.max(0, played * segments - index));
							return (
								<g key={`segment-${left}`}>
									<rect
										x={left}
										y={y}
										width={segment}
										height={h}
										rx={h / 2}
										fill={track}
									/>
									<rect
										x={left}
										y={y}
										width={segment * share}
										height={h}
										rx={h / 2}
										fill={fill}
									/>
								</g>
							);
						})}
					</g>
				);
			}
			return (
				<g>
					<rect x={x} y={y} width={w} height={h} fill={track} />
					<rect x={x} y={y} width={w * played} height={h} fill={fill} />
					{element.knob && (
						<circle
							cx={x + w * played}
							cy={y + h / 2}
							r={Math.max(h * 1.6, 6)}
							fill={fill}
						/>
					)}
				</g>
			);
		}
		case "scrim":
			return (
				<rect x={x} y={y} width={w} height={h} fill={element.fill ?? "rgba(0,0,0,0.35)"} />
			);
		case "area":
			return (
				<g>
					<rect
						x={x}
						y={y}
						width={w}
						height={h}
						rx={8}
						fill="rgba(255,255,255,0.06)"
						stroke="rgba(255,255,255,0.75)"
						strokeWidth={2}
						strokeDasharray="10 8"
					/>
					<text
						x={x + 14}
						y={y + 34}
						fontSize={26}
						fontWeight={600}
						fill="rgba(255,255,255,0.9)"
					>
						{element.text}
					</text>
				</g>
			);
	}
}

/** Drawn over the preview frame only; pointer events pass through to the editor. */
export function PlatformOverlayLayer({
	aspectRatio,
	preference,
}: {
	aspectRatio: AspectRatio;
	preference: PlatformOverlayPreference;
}) {
	const overlay = overlaysForAspect(aspectRatio, preference.device).find(
		(candidate) => candidate.id === preference.platform,
	);
	if (!overlay) return null;
	const portrait = overlay.orientation === "portrait";
	const W = portrait ? 1080 : 1920,
		H = portrait ? 1920 : 1080;
	const safe = overlay.safe;
	return (
		<svg
			className="pointer-events-none absolute inset-0 z-30 h-full w-full"
			viewBox={`0 0 ${W} ${H}`}
			preserveAspectRatio="none"
			aria-hidden="true"
			data-platform-overlay={overlay.id}
			style={{
				fontFamily: overlay.font ?? "Roboto, Helvetica Neue, Inter, system-ui, sans-serif",
			}}
		>
			<defs>
				<filter id="syka-app-shadow" x="-20%" y="-20%" width="140%" height="140%">
					<feDropShadow
						dx="0"
						dy="1"
						stdDeviation="2"
						floodColor="#000"
						floodOpacity="0.45"
					/>
				</filter>
				<linearGradient id="syka-app-photo" x1="0" y1="0" x2="1" y2="1">
					<stop offset="0" stopColor="#8a8f98" />
					<stop offset="1" stopColor="#3d4148" />
				</linearGradient>
			</defs>
			{preference.mode === "app" ? (
				overlay.elements
					.filter((element) => !element.guide)
					.map((element) => (
						<OverlayPart key={element.id} element={element} W={W} H={H} />
					))
			) : (
				<g>
					{safe && (
						<>
							<path
								d={`M0 0H${W}V${H}H0Z M${safe.x * W} ${safe.y * H}v${safe.h * H}h${safe.w * W}v${-safe.h * H}Z`}
								fill="rgba(244,53,53,0.22)"
								fillRule="evenodd"
							/>
							<rect
								x={safe.x * W}
								y={safe.y * H}
								width={safe.w * W}
								height={safe.h * H}
								fill="none"
								stroke="rgba(244,53,53,0.85)"
								strokeWidth={3}
								strokeDasharray="14 10"
							/>
							<text
								x={safe.x * W + 16}
								y={safe.y * H + 40}
								fontSize={30}
								fontWeight={600}
								fill="#fff"
								filter={SHADOW}
							>
								{`Zona segura · ${overlay.label}`}
							</text>
						</>
					)}
					{overlay.elements
						.filter((element) => element.guide)
						.map((element) => (
							<OverlayPart key={element.id} element={element} W={W} H={H} />
						))}
				</g>
			)}
		</svg>
	);
}
