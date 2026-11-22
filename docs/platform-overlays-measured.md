# Platform overlays: measured from real screenshots

Measured 2026-11-21. This replaces the **EST** element boxes in `docs/platform-overlays-research.md`; the safe-zone numbers there (from the ad specs) are still valid.

## Method

- **Sources.** I could not find enough clean press images, so most references are frames from recent YouTube tutorials that show a **direct screen recording** of the app, either full screen or pasted into a phone mockup. Videos that film a phone with a camera were rejected for measurement, because of perspective and blur; a few were used only to confirm which elements appear. Official images were used where they exist: the YouTube blog (Jun 2026), Android Authority and 9to5Google (Oct 2025), and the live youtube.com DOM.
- **Files.** Frames are in `.tmp/qa/ui-refs/` (untrusted downloads, images and video only), grids and annotated sheets in `.tmp/qa/grid/`, and measuring scripts in `.tmp/qa/tools/` (`grid.py`, `profile.py`, `convert.py`, `annotate.py`). `.tmp/` is not committed; re-run `tools/grab.sh <youtube-id> <name>` to fetch a source again.
- **Measuring.**
  1. Find the edges of the visible video area from brightness profiles across the bezel, status bar and nav bar (`profile.py`).
  2. Crop to that area and read every box against a 0.05 grid, with 0.01 zoom grids where needed (`grid.py`).
  3. Draw the boxes back over the frames to check them (`grid/annotated_reels_shorts.jpg`).
- **Normalizing to the 9:16 frame.**
  - On every 2025–2026 tall phone I measured, the visible video area is *taller* than 9:16, and none of the sampled posts showed black bars.
  - **Main assumption:** the app scales the 9:16 video to the area's height and crops the sides (fill). That gives `vx = a·ax + (1−a)/2`, `vw = a·aw`, and y unchanged, where `a = areaW / (areaH·9/16)`. The value of `a` is given for each source.
  - **If the app fits the video instead,** x values move by at most `(1−a)/2`, which is 0.017–0.09 depending on the source. This matters most for the iOS Reels source: there the video runs full screen under the status bar *and* the floating tab bar, so a = 0.82.
- **Typography.**
  - Font sizes are the em size as a fraction of frame height, estimated from cap and x-heights, about ±15 %.
  - Fonts were identified by eye: TikTok Sans for TikTok; SF Pro (iOS) and Roboto (Android) for Instagram chrome; Roboto / YouTube Sans for YouTube.
- **Text.** All overlay text is white with a soft dark drop shadow unless noted.
- **Field shape.** Each element has the same shape as our `OverlayElement` (`id, kind, x, y, w, h, label`), plus `glyph`, `style` ("outline" | "filled"), `text`, `fontSize` (fraction of frame height), `fontWeight` and `color`, and sometimes `optional` or `src`.

## Summary of what is wrong in the current overlays

| App | Biggest errors in `platformOverlays.ts` |
|---|---|
| TikTok | The rail starts too low (0.47 vs real 0.35 on iOS, 0.43 on Android) and its icons are too big. There is no spinning disc: the rail ends in a round album-art thumbnail, or a white mute button. The top tabs are now 3–5: Explore / (Local) / Following / (Shop) / For You. The caption block sits lower (0.85–0.98). We are missing the "Search · …" bar and the counts under every icon. Our nav bar inside the frame is wrong on tall phones. |
| Reels | Icons must be **outline**, not filled; share is a **paper plane**. Every rail item has a number under it, including share and save on Android. Top bar: iOS shows "+", **Reels \| Friends** tabs with friend avatars, and a sliders icon. Android shows "+", a centred "Reels ⌄" and a feed-controls icon. There is no camera icon. Follow is an outlined rounded rectangle after the username, not a pill around the account. There is no audio line under the caption any more; the audio is a square cover at the bottom of the rail. On iOS 26 the tab bar floats over the video. |
| Stories | The reply bar, heart and paper plane sit **below** the 9:16 frame on tall phones. The header has no pill behind it. iOS has "…" plus a thin ✕; Android has only ⋮. |
| Shorts | Since Jun 2026 the like button is an outline **heart** and dislike is gone. Rail order: heart (count), comment (count), [Save], Share, Remix, then the sound tile, with *words* under Save, Share and Remix. The channel row and title sit much lower (0.895–0.975) than ours (0.82–0.935). Subscribe is a **white** pill with dark text, not red. There is no sound line. |
| YouTube 16:9 | There is no full-width control bar or bottom gradient any more: since the Oct 2025 redesign the controls are floating translucent pills. Mobile shows centred prev/play/next circles. Each mode (portrait, landscape, desktop) needs its own layout. |

## 1. TikTok, For You feed

### Screenshots

| # | Source | Upload date | Local file(s) | Platform | Use |
|---|---|---|---|---|---|
| T1 | https://www.youtube.com/watch?v=Hzv4kyO_lk0 ("How To Guide") | 2026-09-30 | `tt_howtoguide_2026-09_t14.png` (also t12, t15) | iOS, iPhone 19.5:9 | Direct screen recording. Main iOS measurement |
| T2 | https://www.youtube.com/watch?v=S4sPaVNv6jo ("Ask Daniel Fix") | 2026-11-14 | `tt_askdaniel_2026-11_t14/t18/t40.png` | Android, Samsung, 3-button nav | Screen recording in a mockup. Main Android measurement |
| T3 | https://www.youtube.com/watch?v=4TeAxwBTRzs ("Gauging Gadgets") | 2026-04-10 | `tt_gauging_2026-04_t5.png` | iOS | Phone filmed by a camera. Used only to confirm which elements appear |

### Assumptions

- **Nav bar.** It is opaque black and sits *below* the video on both phones.
- **iOS video area.** It runs from the top of the screen (under a transparent status bar) to the top of the nav bar, and is 1.910·W tall. Fill-crop gives `vx = 0.9308·sx + 0.0346`, `vy = sy / 0.8806`.
- **Android video area.** It runs from below a black status bar to the nav bar, and is 1.841·W tall. Fill-crop gives `vx = 0.9657·ax + 0.0172`.
- **Rail.** It is bottom-anchored and grows upward. Android's rail is tighter: pitch about 0.087 of frame height, against about 0.105 on iOS, and its icons are smaller.
- **Font.** TikTok Sans, white with a soft shadow.

### Elements, iOS (T1), as fractions of the video frame

```json
[
  {"id":"live","kind":"icon","x":0.081,"y":0.077,"w":0.065,"h":0.036,"label":"LIVE","glyph":"tv-with-antenna + 'LIVE' wordmark","style":"outline","color":"#FFFFFF","src":"T1"},
  {"id":"tabs","kind":"text","x":0.156,"y":0.085,"w":0.642,"h":0.034,"label":"Top tabs","text":"(STEM, cut off) Explore  Following  For You","fontSize":0.0227,"fontWeight":"500 inactive (white ~65%) / 700 active","color":"#FFFFFF","src":"T1; T3 shows 'Explore Local Following Shop For You'"},
  {"id":"tab-underline","kind":"bar","x":0.695,"y":0.126,"w":0.065,"h":0.003,"label":"Active-tab underline under 'For You'","color":"#FFFFFF","src":"T1"},
  {"id":"search","kind":"icon","x":0.854,"y":0.079,"w":0.065,"h":0.040,"glyph":"magnifier","style":"outline","color":"#FFFFFF","src":"T1"},
  {"id":"avatar","kind":"avatar","x":0.821,"y":0.354,"w":0.115,"h":0.065,"label":"Creator avatar, thin white border","src":"T1"},
  {"id":"follow-plus","kind":"icon","x":0.847,"y":0.403,"w":0.063,"h":0.035,"glyph":"plus in a circle","style":"filled","color":"#FE2C55 disc, white plus","src":"T1"},
  {"id":"like","kind":"icon","x":0.831,"y":0.478,"w":0.084,"h":0.041,"glyph":"heart","style":"filled","color":"#FFFFFF with drop shadow (red #FE2C55 when liked)","src":"T1"},
  {"id":"like-count","kind":"text","x":0.835,"y":0.527,"w":0.074,"h":0.018,"text":"35","fontSize":0.0175,"fontWeight":600,"color":"#FFFFFF","src":"T1"},
  {"id":"comment","kind":"icon","x":0.831,"y":0.589,"w":0.084,"h":0.040,"glyph":"speech bubble (tail bottom-left) with 3 dots cut out","style":"filled","color":"#FFFFFF","src":"T1"},
  {"id":"comment-count","kind":"text","x":0.854,"y":0.639,"w":0.037,"h":0.014,"text":"1","fontSize":0.0175,"fontWeight":600,"src":"T1"},
  {"id":"bookmark","kind":"icon","x":0.843,"y":0.697,"w":0.061,"h":0.036,"glyph":"bookmark ribbon","style":"filled","color":"#FFFFFF (yellow #FACE15 when saved)","src":"T1"},
  {"id":"bookmark-count","kind":"text","x":0.854,"y":0.749,"w":0.037,"h":0.017,"text":"2","fontSize":0.0175,"fontWeight":600,"src":"T1"},
  {"id":"share","kind":"icon","x":0.831,"y":0.803,"w":0.081,"h":0.041,"glyph":"curved arrow pointing right (TikTok share arrow)","style":"filled","color":"#FFFFFF","src":"T1"},
  {"id":"share-count","kind":"text","x":0.854,"y":0.855,"w":0.037,"h":0.016,"text":"3","fontSize":0.0175,"fontWeight":600,"src":"T1"},
  {"id":"rail-bottom","kind":"avatar","x":0.821,"y":0.911,"w":0.115,"h":0.065,"label":"Sound on: round album-art thumbnail. Muted: white circle with speaker-x","glyph":"music thumbnail / speaker-mute","style":"filled","src":"T1 (mute), T3 (thumbnail)"},
  {"id":"context-pill","kind":"pill","x":0.071,"y":0.813,"w":0.385,"h":0.033,"label":"Optional context tag","text":"People you may know","fontSize":0.019,"fontWeight":500,"color":"white ~90% fill, black text, radius ~4pt","optional":true,"src":"T1"},
  {"id":"username","kind":"text","x":0.071,"y":0.864,"w":0.466,"h":0.028,"text":"Tu Nombre","fontSize":0.0227,"fontWeight":600,"color":"#FFFFFF","src":"T1"},
  {"id":"caption","kind":"text","x":0.071,"y":0.913,"w":0.587,"h":0.065,"text":"2 lines ending '… more' ('more' bold)","fontSize":0.020,"fontWeight":400,"color":"#FFFFFF","src":"T1"},
  {"id":"progress","kind":"progress","x":0.069,"y":0.990,"w":0.862,"h":0.004,"label":"Thin track; played part white, rest white ~30%; small white knob","src":"T1, T3"},
  {"id":"navbar","kind":"bar","x":0,"y":1.0,"w":1,"h":0.135,"optional":true,"label":"Opaque black, BELOW the video: Home (filled house), Friends (outline people), + (white rounded pill with cyan/red offset edges), Inbox (outline bubble, red badge), Profile (outline person); labels ~10pt","src":"T1, T2, T3"}
]
```

### Elements, Android (T2), as fractions of the video frame

The glyphs and colours are the same as on iOS.

```json
[
  {"id":"tabs","kind":"text","x":0.017,"y":0.030,"w":0.816,"h":0.022,"text":"(STEM, cut off) Drama  Community  Following  For You","fontSize":0.021,"fontWeight":"400 inactive / 700 active","src":"T2 t40 (LIVE icon scrolled off on this device)"},
  {"id":"tab-underline","kind":"bar","x":0.737,"y":0.067,"w":0.058,"h":0.004,"src":"T2"},
  {"id":"search","kind":"icon","x":0.891,"y":0.022,"w":0.053,"h":0.034,"glyph":"magnifier","style":"outline","src":"T2"},
  {"id":"avatar","kind":"avatar","x":0.867,"y":0.437,"w":0.092,"h":0.047,"label":"Cyan ring (x 0.849 w 0.128 y 0.425 h 0.069) when the creator has a story","src":"T2"},
  {"id":"follow-plus","kind":"icon","x":0.893,"y":0.478,"w":0.041,"h":0.026,"glyph":"plus in a circle","style":"filled","color":"#FE2C55","src":"T2"},
  {"id":"like","kind":"icon","x":0.877,"y":0.531,"w":0.076,"h":0.036,"glyph":"heart","style":"filled","src":"T2"},
  {"id":"like-count","kind":"text","x":0.857,"y":0.575,"w":0.116,"h":0.017,"text":"26.2K","fontWeight":600,"src":"T2"},
  {"id":"comment","kind":"icon","x":0.877,"y":0.618,"w":0.076,"h":0.037,"glyph":"bubble with 3 dots","style":"filled","src":"T2"},
  {"id":"comment-count","kind":"text","x":0.877,"y":0.663,"w":0.077,"h":0.015,"text":"481","src":"T2"},
  {"id":"bookmark","kind":"icon","x":0.886,"y":0.704,"w":0.056,"h":0.036,"glyph":"bookmark","style":"filled","src":"T2"},
  {"id":"bookmark-count","kind":"text","x":0.848,"y":0.752,"w":0.126,"h":0.016,"text":"2,515","src":"T2"},
  {"id":"share","kind":"icon","x":0.877,"y":0.792,"w":0.076,"h":0.035,"glyph":"curved right arrow","style":"filled","src":"T2"},
  {"id":"share-count","kind":"text","x":0.877,"y":0.838,"w":0.077,"h":0.014,"text":"267","src":"T2"},
  {"id":"rail-bottom","kind":"avatar","x":0.865,"y":0.877,"w":0.105,"h":0.056,"label":"Mute button or music thumbnail","src":"T2"},
  {"id":"username","kind":"text","x":0.041,"y":0.854,"w":0.256,"h":0.023,"text":"Tu Nombre","fontWeight":600,"src":"T2 t40"},
  {"id":"caption","kind":"text","x":0.041,"y":0.888,"w":0.724,"h":0.052,"text":"2 lines '…more'","fontWeight":400,"src":"T2 t40"},
  {"id":"sound-line","kind":"text","x":0.046,"y":0.865,"w":0.483,"h":0.020,"text":"♫ sonido original - …","glyph":"music note","fontWeight":400,"optional":true,"src":"T2 t18 (in that post: username 0.77, caption 0.80–0.84, sound 0.865)"},
  {"id":"search-bar","kind":"bar","x":0.017,"y":0.895,"w":0.966,"h":0.055,"text":"Search · <suggested query>  >","fontWeight":"500 'Search', 400 query","color":"dark translucent band, white text","optional":true,"src":"T2 t18; T3 shows it on iOS with 'See more >'"},
  {"id":"navbar","kind":"bar","x":0,"y":1.0,"w":1,"h":0.075,"optional":true,"label":"Same 5 items as iOS, below the video","src":"T2 t14"}
]
```

**Other elements that show up on some posts** (positions not measured):
- a "Find similar" pill (translucent, with a lens icon) around y 0.65;
- a location pill (green pin, "Place · City");
- an AI/assistant face circle above the avatar (T3).

### Differences from our current `tiktok` entry

- **Rail.**
  - Ours runs 0.47–0.89; the real one runs 0.35–0.98 (iOS) and 0.43–0.93 (Android).
  - Icons are about 0.08×0.04, not 0.10×0.055.
  - Every icon has a number under it.
  - Avatar: we have none of the red #FE2C55 "+" badge.
  - No vinyl disc: the bottom is a round thumbnail or a mute button.
- **Icon style.** Our filled style is *correct for TikTok*. Share is TikTok's curved arrow, and the comment bubble has 3 dots cut out.
- **Top bar.** It has 3–5 tabs, the active one bold with a white underline. The LIVE glyph is a TV outline with the "LIVE" wordmark. The row sits at y 0.03–0.13, not 0.035–0.075.
- **Bottom stack.** Username at 0.85–0.86, a 2-line caption, and the ♫ sound line only on some posts. Add the optional "Search · …" bar and the context pills.
- **Progress bar.** Inset about 0.07 on each side, with a knob, at y ≈ 0.99.
- **Nav bar.** It sits outside the frame on tall phones, so `y ≥ 1`. Keep it as optional, for 16:9 phones only.

**Confidence.**
- Which elements appear, and their order: high.
- Positions: medium-high (±0.01, plus up to ±0.035 in x from the fill assumption).
- Font sizes: medium.
- Android vs iOS spacing: one device each, so DPI may explain part of the difference.

## 2. Instagram Reels (Reels tab)

### Screenshots

| # | Source | Upload date | Local file | Platform | Use |
|---|---|---|---|---|---|
| R1 | https://www.youtube.com/watch?v=8yJlsOGyRQ8 (JustBOZ, "How To Repost Instagram Reels") | 2026-06-25 | `ig_justboz_t30.png` (also t58/t66/t74), grids `grid/ig30_*.png` | iOS 26 (Dynamic Island iPhone, liquid-glass tab bar) | Screen recording pasted into a phone mockup. Screen 630×1367 px. **Main iOS source** |
| R2 | https://www.youtube.com/watch?v=N6xa_szqWLA (Sulotion Clip, "How To Fix Instagram Reels Likes Not Showing") | 2026-07-03 | `ig_sulotion_2026-07_t32.png` (also t8, t10), grids `grid/sul32_*.png` | Android (Samsung, 3-button nav) | Screen recording in a mockup. Video area 607×1116 px. **Main Android source** |

I found no official Meta press image of the current Reels viewer from 2026. Meta's newsroom images are mockups of single features.

### Assumptions

- **iOS (R1).** The reel fills the **whole screen**: it runs under the status bar at the top, and under the floating glass tab bar at the bottom. The area is 2.17:1, so fill-crop gives `a = 0.819`. **Each side of the 9:16 upload loses about 9 %** on this iPhone, which is the biggest uncertainty in this document. Coordinates below are video-frame fractions under that assumption. Divide back with `ax = (vx − 0.0903) / 0.8193` to get screen fractions.
- **Android (R2).** The video sits between the status bar and an opaque black nav bar. The area is 1.84:1, giving `a = 0.967`.
- **Rail content.**
  - The iOS reel shows "Likes" instead of a number, because the creator hid the like count. Normally it is a number, as on Android.
  - The iOS rail has no save item, while the Android rail has a bookmark with a count. Instagram is still testing the rail contents.
  - The Android "Not interested / Interested" bar is a temporary prompt.
- **Fonts.** SF Pro on iOS and Roboto on Android (system font for the chrome; Instagram Sans is not used here). The title is bold; the username and Follow are semibold.

### Elements, iOS (R1): `vx = 0.8193·ax + 0.0903`
```json
[
  {"id": "create", "kind": "icon", "x": 0.127, "y": 0.09, "w": 0.041, "h": 0.022, "glyph": "plus", "style": "outline", "color": "#FFFFFF"},
  {"id": "tab-reels", "kind": "text", "x": 0.281, "y": 0.09, "w": 0.125, "h": 0.021, "text": "Reels", "fontSize": 0.026, "fontWeight": 700, "color": "#FFFFFF"},
  {"id": "tab-friends", "kind": "text", "x": 0.443, "y": 0.09, "w": 0.168, "h": 0.021, "text": "Friends", "fontSize": 0.026, "fontWeight": 700, "color": "#FFFFFF @60% (inactive)"},
  {"id": "friends-avatars", "kind": "avatar", "x": 0.623, "y": 0.09, "w": 0.105, "h": 0.022, "label": "3 overlapping friend avatars"},
  {"id": "filter", "kind": "icon", "x": 0.828, "y": 0.09, "w": 0.045, "h": 0.025, "glyph": "sliders (two knobs)", "style": "outline", "color": "#FFFFFF"},
  {"id": "like", "kind": "icon", "x": 0.832, "y": 0.488, "w": 0.049, "h": 0.025, "glyph": "heart", "style": "outline", "color": "#FFFFFF"},
  {"id": "like-count", "kind": "text", "x": 0.824, "y": 0.528, "w": 0.066, "h": 0.015, "text": "Likes (count hidden by creator; otherwise a number)", "fontSize": 0.014, "fontWeight": 500},
  {"id": "comment", "kind": "icon", "x": 0.832, "y": 0.568, "w": 0.049, "h": 0.03, "glyph": "round speech bubble, tail bottom-right", "style": "outline"},
  {"id": "comment-count", "kind": "text", "x": 0.832, "y": 0.612, "w": 0.049, "h": 0.015, "text": "290", "fontSize": 0.014, "fontWeight": 500},
  {"id": "repost", "kind": "icon", "x": 0.832, "y": 0.655, "w": 0.049, "h": 0.032, "glyph": "two arrows in a loop (repost)", "style": "outline"},
  {"id": "repost-count", "kind": "text", "x": 0.832, "y": 0.7, "w": 0.049, "h": 0.015, "text": "258", "fontSize": 0.014, "fontWeight": 500},
  {"id": "share", "kind": "icon", "x": 0.832, "y": 0.745, "w": 0.049, "h": 0.03, "glyph": "paper plane (Instagram direct)", "style": "outline"},
  {"id": "more", "kind": "icon", "x": 0.84, "y": 0.8, "w": 0.033, "h": 0.006, "glyph": "ellipsis horizontal", "style": "filled"},
  {"id": "audio", "kind": "avatar", "x": 0.828, "y": 0.84, "w": 0.057, "h": 0.035, "label": "Audio cover, rounded square ~6pt radius, 2px white border"},
  {"id": "context-pill", "kind": "pill", "x": 0.123, "y": 0.745, "w": 0.41, "h": 0.035, "text": "From Texas Tech University", "glyph": "pencil", "fontSize": 0.014, "fontWeight": 600, "color": "dark translucent fill, white text", "optional": true},
  {"id": "avatar", "kind": "avatar", "x": 0.123, "y": 0.805, "w": 0.072, "h": 0.035, "label": "Creator avatar circle"},
  {"id": "username", "kind": "text", "x": 0.213, "y": 0.813, "w": 0.197, "h": 0.018, "text": "tu_usuario", "fontSize": 0.016, "fontWeight": 600},
  {"id": "verified", "kind": "icon", "x": 0.418, "y": 0.815, "w": 0.025, "h": 0.014, "glyph": "verified badge", "style": "filled", "optional": true},
  {"id": "follow", "kind": "pill", "x": 0.475, "y": 0.808, "w": 0.123, "h": 0.03, "text": "Follow", "fontSize": 0.015, "fontWeight": 600, "style": "outline", "color": "1px white @60% border, r ~8pt, no fill"},
  {"id": "caption", "kind": "text", "x": 0.123, "y": 0.855, "w": 0.606, "h": 0.02, "text": "Así se ve tu descripción #tag …", "fontSize": 0.015, "fontWeight": "400 (hashtags 600)"},
  {"id": "progress", "kind": "progress", "x": 0.123, "y": 0.896, "w": 0.762, "h": 0.002, "color": "played #FFFFFF, track #FFFFFF @30%"},
  {"id": "navbar", "kind": "bar", "x": 0.14, "y": 0.918, "w": 0.729, "h": 0.068, "label": "iOS 26 floating glass tab bar OVER the video: Home, Reels (active, lighter capsule), DMs (paper plane), Search, Profile avatar", "optional": true}
]
```

### Elements, Android (R2): `vx = 0.9669·ax + 0.0165`
```json
[
  {"id": "create", "kind": "icon", "x": 0.036, "y": 0.03, "w": 0.058, "h": 0.03, "glyph": "plus", "style": "outline"},
  {"id": "title", "kind": "text", "x": 0.374, "y": 0.03, "w": 0.203, "h": 0.03, "text": "Reels ⌄", "fontSize": 0.026, "fontWeight": 700, "label": "title with dropdown chevron, centred"},
  {"id": "filter", "kind": "icon", "x": 0.877, "y": 0.03, "w": 0.068, "h": 0.03, "glyph": "heart + sliders (feed controls)", "style": "outline"},
  {"id": "like", "kind": "icon", "x": 0.877, "y": 0.245, "w": 0.073, "h": 0.045, "glyph": "heart", "style": "outline"},
  {"id": "like-count", "kind": "text", "x": 0.867, "y": 0.3, "w": 0.092, "h": 0.02, "text": "195K", "fontSize": 0.016, "fontWeight": 500},
  {"id": "comment", "kind": "icon", "x": 0.877, "y": 0.355, "w": 0.073, "h": 0.04, "glyph": "round speech bubble", "style": "outline"},
  {"id": "comment-count", "kind": "text", "x": 0.867, "y": 0.41, "w": 0.092, "h": 0.015, "text": "5,851", "fontSize": 0.016, "fontWeight": 500},
  {"id": "repost", "kind": "icon", "x": 0.877, "y": 0.455, "w": 0.073, "h": 0.04, "glyph": "repost loop arrows", "style": "outline"},
  {"id": "repost-count", "kind": "text", "x": 0.867, "y": 0.515, "w": 0.092, "h": 0.015, "text": "28.2K", "fontSize": 0.016, "fontWeight": 500},
  {"id": "share", "kind": "icon", "x": 0.877, "y": 0.565, "w": 0.073, "h": 0.035, "glyph": "paper plane", "style": "outline"},
  {"id": "share-count", "kind": "text", "x": 0.867, "y": 0.62, "w": 0.092, "h": 0.015, "text": "14.7K", "fontSize": 0.016, "fontWeight": 500},
  {"id": "save", "kind": "icon", "x": 0.882, "y": 0.67, "w": 0.063, "h": 0.045, "glyph": "bookmark", "style": "outline"},
  {"id": "save-count", "kind": "text", "x": 0.867, "y": 0.725, "w": 0.092, "h": 0.02, "text": "12.8K", "fontSize": 0.016, "fontWeight": 500},
  {"id": "more", "kind": "icon", "x": 0.887, "y": 0.785, "w": 0.053, "h": 0.01, "glyph": "ellipsis / two lines", "style": "filled"},
  {"id": "audio", "kind": "avatar", "x": 0.877, "y": 0.84, "w": 0.073, "h": 0.045, "label": "Audio cover, rounded square, white border"},
  {"id": "avatar", "kind": "avatar", "x": 0.046, "y": 0.76, "w": 0.102, "h": 0.05},
  {"id": "username", "kind": "text", "x": 0.166, "y": 0.775, "w": 0.256, "h": 0.02, "text": "tu_usuario", "fontSize": 0.019, "fontWeight": 600},
  {"id": "verified", "kind": "icon", "x": 0.456, "y": 0.775, "w": 0.039, "h": 0.02, "glyph": "verified badge", "style": "filled", "optional": true},
  {"id": "follow", "kind": "pill", "x": 0.529, "y": 0.765, "w": 0.184, "h": 0.045, "text": "Follow", "fontSize": 0.019, "fontWeight": 600, "style": "outline", "color": "1px white border, r ~8dp, no fill"},
  {"id": "caption", "kind": "text", "x": 0.046, "y": 0.845, "w": 0.774, "h": 0.02, "text": "Así se ve tu descripción …", "fontSize": 0.018, "fontWeight": 400},
  {"id": "feedback", "kind": "pill", "x": 0.046, "y": 0.915, "w": 0.909, "h": 0.04, "text": "✕ Not interested | ✓ Interested", "optional": true, "label": "temporary prompt, not always shown"},
  {"id": "progress", "kind": "progress", "x": 0.017, "y": 0.997, "w": 0.116, "h": 0.003, "label": "thin white line at the very bottom of the video (played part)"}
]
```

### Bottom navigation
- **iOS 26 (R1).** A floating, rounded "liquid glass" capsule *over* the video, at x 0.06–0.95 and y 0.918–0.986 of the screen. Five outline icons, centred at screen x 0.163 / 0.333 / 0.503 / 0.672 / 0.843: Home, **Reels** (filled play square on a lighter capsule when active), DMs (paper plane), Search, and the profile avatar. There are no labels.
- **Android (R2).** An opaque black bar **below** the video, with the same five icons and no labels.
- **Opened from a profile** (R1, t ≈ 70 s). An "Add comment…" field replaces the nav bar.

### Glyphs and style (both platforms)
- **Outline icons, about 2 px strokes at phone resolution, white with a soft shadow:**
  - heart;
  - comment: a round speech bubble with its tail at the bottom-right;
  - repost: two arrows chasing each other in a rounded square loop;
  - share: Instagram's paper plane, tilted;
  - save: bookmark (Android).
- **More menu.** "…" on iOS; on Android it shows as a short double line.
- **Audio.** A rounded-square cover with a white border, at the bottom of the rail.
- **Counts.** Every item has a number under it (like, comment, repost, share, save), medium weight, about 0.014–0.016 of frame height.

### Differences from our current `reels` entry
- **Icon style.** Ours are filled; the real ones are **outline**. Our share is an arrow; the real one is a **paper plane**. Instagram shows no labels, only counts.
- **Top bar.** We draw "Reels" at the left and a camera at the right. iOS shows "+" / **Reels · Friends** (+ avatars) / a sliders icon. Android shows "+" / centred **Reels ⌄** / a feed-controls icon. Neither has a camera.
- **Rail.**
  - iOS: x ≈ 0.83–0.88, icons ≈ 0.05w × 0.03h, running y 0.49–0.875.
  - Android: rail starts at y 0.245 when it has 5 items.
  - Ours: x 0.875 with oversized icons.
- **Account row.** Ours is one pill. The real row is an avatar circle (≈ 0.07–0.10 w), a **semibold username**, an optional verified badge and an **outlined rounded-rectangle "Follow"** button. It sits at y ≈ 0.805–0.84 (iOS) and 0.76–0.81 (Android).
- **Under the caption.** There is no "♫ audio" line. The caption is one line ending "…".
- **Progress bar.** iOS: a thin line at y 0.896, between the caption and the tab bar. Android: at the bottom edge.
- **Context pill.** An optional pill ("From …", "Suggested", location) above the account row.

**Confidence.**
- Element set, glyphs and order: high (2 platforms, Jun–Jul 2026).
- Positions: ±0.01 in screen space. In video-frame space, iOS x depends on the full-screen fill assumption (±0.09 worst case).
- Font sizes: medium.

## 2b. Instagram Reels iPhone, second pass

Measured 2026-11-21 from Instagram's own App Store screenshots, cross-checked against R1.

### Sources

| # | Source | Date | License | Use |
|---|---|---|---|---|
| A1 | App Store listing, Instagram (id389801252), US storefront, 6.5" screenshot 1 "Discover entertaining videos with Reels". Base URL `https://is1-ssl.mzstatic.com/image/thumb/PurpleSource221/v4/03/86/38/03863849-4a6c-5c2e-1b1f-40e5a113be39/1_iOS_6.5.jpg`, fetched as `/1284x2778bb.png`. Local: `.tmp/qa/ui-refs-ios/as_1_iOS_6.5.png` | Live in the listing for v456.0.0 (released 2026-11-16). Upload date not exposed. It shows the iOS 26 floating glass tab bar, so it dates from late 2025 or later | © Meta, all rights reserved. Use for measurement only; do not ship it | **Main source.** Official full-resolution render of the Reels viewer on a Dynamic Island iPhone. The phone screen inside the marketing image is 920×1988 px (aspect 2.161) |
| A1b | Same listing, 5.5" set, screenshot `1_iOS_5.5.jpg` (`.../ef/2a/8b/ef2a8b44-.../1_iOS_5.5.jpg/1242x2208bb.png`). Local: `as55_1b.png` | Same | Same | Same reel, edited username ("matisse.world"). Screen 773×1673 (2.164). All boxes match A1 within ±0.001, so it is **not** an independent capture; it only confirms the A1 numbers survive re-scaling |
| R1 | See section 2 (JustBOZ, YouTube, 2026-06-25) | 2026-06-25 | Standard YouTube license | Second source: a real screen recording of someone else's reel |

The other listing images (`as55_1a.png`, older opaque tab bar with "Liked by" and a Follow button) show an older UI and were not used.

**Measuring.** Screen edges come from brightness profiles (`tools/profile.py`). The box of every white element comes from `tools/bbox.py` (pixels with min(R,G,B) ≥ 240 inside a hand-picked region). Elements over a white background (comment bubble), grey ones (inactive "Friends") and the glass bar were read by eye from 0.01 zoom grids (`.tmp/qa/grid-ios/as1_*.png`).

### Screen to frame mapping

- A1 shows the reel **edge to edge**. It runs under the status bar, the top bar and the floating glass tab bar, and there are no black bars at the top, bottom or sides. R1 (a real recording) shows the same.
- The screen is 2.16:1, which is taller than 9:16. A 9:16 upload can only cover it by **scaling to the screen height and cropping the sides (fill)**. y is unchanged, and `vx = a·sx + (1−a)/2` with `a = 920 / (1988·9/16) = 0.8227`, so **`vx = 0.8227·sx + 0.0886`** and `vw = 0.8227·sw`. Each side of the upload loses **8.9 %** of the frame width on this iPhone. R1 gave a = 0.8193, which agrees.
- Caveat: A1 is a marketing image, so I cannot prove its source asset was exactly 9:16. Meta's own wording, as quoted by third parties (Lilach Bullock, Billo), is that on phones taller than 9:16 Meta "may zoom your creative to fill the screen". That says fill, but it comes from ad guidance, not from organic Reels.
- Text and icons have a fixed size in points, so their *widths* as a fraction of the frame change with the phone's width in points (393, 402, 430 or 440 pt). A1 looks like a 428/430 pt Pro Max-class phone, because the text is narrower than in R1. Positions anchored to the edges (rail, left margin, tab bar) change much less.

### Elements, iOS (A1): `vx = 0.8227·sx + 0.0886`, y unchanged

```json
[
  {"id":"status-time","kind":"text","x":0.191,"y":0.025,"w":0.075,"h":0.015,"text":"5:26","fontSize":0.021,"fontWeight":600,"color":"#FFFFFF","label":"iOS status bar, over the video","optional":true},
  {"id":"status-icons","kind":"icon","x":0.689,"y":0.025,"w":0.156,"h":0.014,"glyph":"signal + wifi + battery","style":"filled","color":"#FFFFFF","optional":true},
  {"id":"create","kind":"icon","x":0.127,"y":0.078,"w":0.043,"h":0.023,"glyph":"plus","style":"outline","color":"#FFFFFF"},
  {"id":"tab-reels","kind":"text","x":0.333,"y":0.081,"w":0.106,"h":0.018,"text":"Reels","fontSize":0.025,"fontWeight":700,"color":"#FFFFFF"},
  {"id":"tab-friends","kind":"text","x":0.468,"y":0.080,"w":0.151,"h":0.019,"text":"Friends","fontSize":0.025,"fontWeight":700,"color":"#FFFFFF @ ~60% (inactive)"},
  {"id":"friends-avatars","kind":"avatar","x":0.637,"y":0.078,"w":0.075,"h":0.024,"label":"2 overlapping friend avatars (R1 shows 3)"},
  {"id":"filter","kind":"icon","x":0.831,"y":0.079,"w":0.042,"h":0.021,"glyph":"sliders (two horizontal lines with knobs)","style":"outline","color":"#FFFFFF"},
  {"id":"like","kind":"icon","x":0.828,"y":0.512,"w":0.054,"h":0.026,"glyph":"heart","style":"outline","color":"#FFFFFF"},
  {"id":"like-count","kind":"text","x":0.822,"y":0.550,"w":0.063,"h":0.010,"text":"823K","fontSize":0.014,"fontWeight":600},
  {"id":"comment","kind":"icon","x":0.833,"y":0.591,"w":0.047,"h":0.029,"glyph":"round speech bubble, tail bottom-right","style":"outline","label":"read by eye: background is white here"},
  {"id":"comment-count","kind":"text","x":0.831,"y":0.630,"w":0.046,"h":0.011,"text":"952","fontSize":0.014,"fontWeight":600},
  {"id":"repost","kind":"icon","x":0.832,"y":0.669,"w":0.046,"h":0.033,"glyph":"two arrows in a loop (repost)","style":"outline"},
  {"id":"repost-count","kind":"text","x":0.828,"y":0.711,"w":0.052,"h":0.010,"text":"2.7K","fontSize":0.014,"fontWeight":600},
  {"id":"share","kind":"icon","x":0.830,"y":0.755,"w":0.050,"h":0.026,"glyph":"paper plane (Instagram direct)","style":"outline"},
  {"id":"share-count","kind":"text","x":0.823,"y":0.792,"w":0.062,"h":0.010,"text":"15.1K","fontSize":0.014,"fontWeight":600},
  {"id":"audio","kind":"avatar","x":0.819,"y":0.828,"w":0.071,"h":0.040,"label":"Audio cover, rounded square, 2px white border"},
  {"id":"avatar","kind":"avatar","x":0.126,"y":0.793,"w":0.067,"h":0.037,"label":"Creator avatar circle"},
  {"id":"username","kind":"text","x":0.212,"y":0.805,"w":0.142,"h":0.016,"text":"tu_usuario","fontSize":0.0175,"fontWeight":600},
  {"id":"verified","kind":"icon","x":0.367,"y":0.806,"w":0.022,"h":0.013,"glyph":"verified badge (white scalloped seal with check)","style":"filled","optional":true,"label":"x follows the end of the username"},
  {"id":"caption","kind":"text","x":0.126,"y":0.850,"w":0.333,"h":0.015,"text":"Así se ve tu descripción","fontSize":0.016,"fontWeight":400,"label":"w is this caption's length; one line"},
  {"id":"progress","kind":"progress","x":0.126,"y":0.888,"w":0.766,"h":0.002,"color":"played #FFFFFF, track #FFFFFF @ ~30%","label":"played part in A1: w 0.174"},
  {"id":"navbar","kind":"bar","x":0.145,"y":0.903,"w":0.708,"h":0.070,"optional":true,"label":"iOS 26 floating glass capsule OVER the video, dark translucent, fully rounded. Icon centres x 0.224 / 0.361 / 0.499 / 0.638 / 0.777, icon box ~0.046×0.026 at y 0.925: Home (outline), Reels (filled rounded square with play, active), DMs (paper plane, red dot), Search, Profile (person in circle, red dot). Active item sits on a lighter capsule x 0.289 w 0.142 y 0.910 h 0.061"}
]
```

Rail glyph centre: x 0.855 of the frame. Rail pitch (icon top to next icon top): 0.079, 0.078, 0.086.

### What to change in R1 (section 2, iOS)

| Element | R1 now | A1 | Change? |
|---|---|---|---|
| Top row y | 0.09 for all | glyph tops 0.078–0.081, bottoms ≈ 0.10 | **Yes**: y 0.078 (icons), 0.081 (text) |
| tab-reels | x 0.281 w 0.125, fs 0.026 | x 0.333 w 0.106, fs 0.025 | **Yes** (the R1 text is wider because of a narrower phone; take A1) |
| tab-friends | x 0.443 w 0.168 | x 0.468 w 0.151 | **Yes** |
| friends-avatars | x 0.623 w 0.105 (3) | x 0.637 w 0.075 (2) | Yes, the count varies: keep w as a function of count |
| create / filter | x 0.127 / 0.828 | 0.127 / 0.831 | No (filter +0.003) |
| like | y 0.488, 0.049×0.025 | y 0.512, 0.054×0.026 | **Yes** |
| like-count | y 0.528 | y 0.550, h 0.010 | **Yes** |
| comment / count | 0.568 / 0.612 | 0.591 / 0.630 | **Yes** |
| repost / count | 0.655 / 0.700 | 0.669 / 0.711 | **Yes** |
| share | y 0.745, h 0.030 | y 0.755, h 0.026 | **Yes** |
| share-count | absent | y 0.792, "15.1K" | **Add** it |
| more (…) | y 0.800 | absent in A1 | Make **optional** (R1 has it, A1 does not) |
| audio | x 0.828 y 0.840, 0.057×0.035 | x 0.819 y 0.828, 0.071×0.040 | **Yes** |
| avatar | y 0.805, 0.072×0.035 | y 0.793, 0.067×0.037 | **Yes** |
| username | y 0.813, fs 0.016 | y 0.805, fs 0.0175 | **Yes** |
| follow | outlined pill at x 0.475 y 0.808 | absent (A1 creator is already followed) | Keep from R1, mark optional |
| caption | y 0.855 | y 0.850, fs 0.016 | Small: y −0.005 |
| progress | y 0.896, x 0.123 w 0.762 | y 0.888, x 0.126 w 0.766 | **Yes**: y 0.888 |
| navbar | x 0.14 y 0.918 w 0.729 h 0.068 | x 0.145 y 0.903 w 0.708 h 0.070 | **Yes** |
| Counts weight | 500 | looks semibold, about 600 | Optional |

The rail and the account row sit about 0.01–0.025 lower in A1 than in R1. R1 was read from a 630 px-wide mockup on a 0.05 grid, and A1 from a 920 px official render with pixel bounding boxes, so **prefer A1**. The R1 rail also had an extra item ("…") and a hidden like count, which shifts its stack.

### Confidence

- Element set, glyphs and order: high (official image plus R1).
- Screen-space positions in A1: ±0.003 for white elements measured by bounding box; ±0.01 for the comment bubble, Friends, the avatars and the glass capsule (read by eye).
- Frame-space x: depends on the fill assumption. That assumption is consistent with both sources, but it is not proven for organic Reels: medium-high. Under "fit", x would move by up to 0.089.
- Widths of text and icons across iPhone models: about ±10 %, because sizes are fixed in points and the width in points varies with the model.
- Font sizes: medium (from cap/x-height and ascender ratios of SF Pro, ±10 %).

### Open-source or free template sets found

None of these ships a **measured, element-level app UI overlay for several devices** (no SVG/JSON of icons, text and rail per iPhone model). I found none that does.

| Repo / page | License | Updated | Contents |
|---|---|---|---|
| https://github.com/TimemmYT/Time-to-Grid | MIT | 2026-10-29 | AE/Premiere CEP panel. Safe-zone margins as frame fractions: Reels top 0.055 / bottom 0.135 / left 0.02 / right 0.105; TikTok 0.065 / 0.17 / 0.02 / 0.115; Shorts 0.05 / 0.12 / 0.02 / 0.105; plus "Instagram display" bands 0.031 at the top and bottom, and a 4:5 feed crop. One device-agnostic rectangle set, no source given for the numbers |
| https://github.com/crieck2010/survey-layout (archived, moved into earthwatch-suite) | MIT | 2026-10-10 | Python safe-zone rects for TikTok, Reels and Shorts on 1080×1920 (`docs/PLATFORMS.md`). Its own docs call them "community-measured approximations". The Reels data still has the camera-icon header, so it is out of date |
| https://github.com/dylanfoster/SafeZones | Apache-2.0 | 2026-09-02 | DaVinci Resolve `.drfx` generator that draws Reels safe zones. Zones only, no UI elements |
| Kapwing, Flixier, bundle.social, merginit, adkit.so, Jon Loomer, rightblogger (TikTok PNG) | No license stated (free tools or downloads) | various | Single-device 1080×1920 PNG or masked safe-zone overlays. Not open source |
| Figma / Gumroad "Instagram Reels UI" by uxdan (https://uxdan.gumroad.com/l/instas-reels-ui) | Free download, license not stated | unknown | Recreated Reels UI as a .fig file. No date, and not confirmed to show the iOS 26 UI |
| Adobe Stock "Instagram Reels … iPhone 16" mockups | Editorial, paid | 2025 | Vector mockups, not measured, not free |

I did not find any Figma Community file of the 2025–2026 iPhone Reels UI with stated frame specs. Meta publishes no element-level spec. Its Business Help Centre wording about safe zones is qualitative, and the "14 % top / 35 % bottom / 6 % sides" figures only appear in third-party guides.


## 3. YouTube Shorts

### Screenshots

| # | Source | Date | Local file | Platform | Use |
|---|---|---|---|---|---|
| S1 | https://www.youtube.com/watch?v=ADgPa9hQsPw (Tech Talks, "How to Speed Up YouTube Shorts (2x Speed)") | 2026-10-13 | `sh_techtalks_2026-10_t21.png` (also t9), grids `grid/sh_tt21_*.png` | Android (3-button nav) | Screen recording in a mockup. Video area 457×862 px. **Main source: a viewer watching someone else's Short** |
| S2 | https://www.youtube.com/watch?v=sb6Z27e-C2k (JustBOZ, "How To Remix A YouTube Short") | 2026-08-17 | `sh_justboz_2026-08_t40.png` (also t70), grid `grid/sh_bz40_full.png` | iOS | Screen recording in a mockup. Area 628×1253 px. This is the creator's **own** Short (Analytics, "Share your video"), so it is used only to check the rail and the top |
| S3 | YouTube Official Blog, "How we're updating the YouTube Shorts experience": https://storage.googleapis.com/gweb-uniblog-publish-prod/images/youtube-shorts-like-heart-button-june-2026.max-1440x810.png and `.../original_videos/youtube-shorts-update-2x-speed-june-2026.mp4` | 2026-06-25 | `shorts_blog_heart_2026-06.png`, `shorts_blog_2x_f05.png`, `shorts_blog_clean_2026-06.png` | official mockup | Confirms the heart, the removed dislike, the rail order (heart, comment, share, Remix, sound tile) and the nav: Home / Shorts / + / Subscriptions / You |

### Assumptions

- **Fill-crop.**
  - S1: the area is 1.886:1, giving `a = 0.943`.
  - S2: the video runs under the iOS status bar, giving `a = 0.891`.
- **Nav bar.** Opaque black, **below** the video on both phones.
- **Font.** Roboto, used by the YouTube app on both platforms (by eye). Handle and labels are medium weight; the title is regular.
- **Labels.**
  - Counts appear as numbers when they exist (35K, 2,892).
  - Save, Share and Remix always show **words**.
  - When the count is 0, the label is a word: "Like", or "0" for comments (S2).

### Elements, Android viewer (S1): `vx = 0.9425·ax + 0.0287`
```json
[
{"id": "search", "kind": "icon", "x": 0.773, "y": 0.015, "w": 0.052, "h": 0.03, "glyph": "magnifier", "style": "outline"},
  {"id": "more", "kind": "icon", "x": 0.905, "y": 0.015, "w": 0.024, "h": 0.03, "glyph": "ellipsis vertical", "style": "filled"},
  {"id": "like", "kind": "icon", "x": 0.868, "y": 0.525, "w": 0.057, "h": 0.028, "glyph": "heart", "style": "outline", "label": "heart replaced thumbs-up, dislike removed (Jun 2026)"},
  {"id": "like-count", "kind": "text", "x": 0.853, "y": 0.565, "w": 0.085, "h": 0.017, "text": "35K", "fontSize": 0.019, "fontWeight": 500},
  {"id": "comment", "kind": "icon", "x": 0.868, "y": 0.6, "w": 0.057, "h": 0.032, "glyph": "square speech bubble with 2 lines", "style": "outline"},
  {"id": "comment-count", "kind": "text", "x": 0.839, "y": 0.645, "w": 0.113, "h": 0.017, "text": "2,892", "fontSize": 0.019, "fontWeight": 500},
  {"id": "save", "kind": "icon", "x": 0.872, "y": 0.68, "w": 0.047, "h": 0.035, "glyph": "bookmark", "style": "outline", "optional": true, "label": "not in Google's Jun 2026 mockup; seen Oct 2026"},
  {"id": "save-label", "kind": "text", "x": 0.849, "y": 0.725, "w": 0.094, "h": 0.018, "text": "Save", "fontSize": 0.019, "fontWeight": 500},
  {"id": "share", "kind": "icon", "x": 0.868, "y": 0.765, "w": 0.057, "h": 0.026, "glyph": "curved arrow right (share)", "style": "outline"},
  {"id": "share-label", "kind": "text", "x": 0.844, "y": 0.805, "w": 0.104, "h": 0.018, "text": "Share", "fontSize": 0.019, "fontWeight": 500},
  {"id": "remix", "kind": "icon", "x": 0.868, "y": 0.84, "w": 0.057, "h": 0.034, "glyph": "circular arrows with plus (remix)", "style": "outline"},
  {"id": "remix-label", "kind": "text", "x": 0.839, "y": 0.885, "w": 0.113, "h": 0.017, "text": "Remix", "fontSize": 0.019, "fontWeight": 500},
  {"id": "sound", "kind": "avatar", "x": 0.863, "y": 0.93, "w": 0.075, "h": 0.042, "label": "Sound/creator tile, rounded square with 2px white border"},
  {"id": "avatar", "kind": "avatar", "x": 0.062, "y": 0.895, "w": 0.075, "h": 0.043},
  {"id": "handle", "kind": "text", "x": 0.161, "y": 0.905, "w": 0.349, "h": 0.024, "text": "@tu_canal", "fontSize": 0.021, "fontWeight": 500},
  {"id": "subscribe", "kind": "pill", "x": 0.533, "y": 0.895, "w": 0.217, "h": 0.045, "text": "Subscribe", "fontSize": 0.02, "fontWeight": 500, "style": "filled", "color": "#FFFFFF fill, #0F0F0F text, full radius"},
  {"id": "title", "kind": "text", "x": 0.062, "y": 0.95, "w": 0.594, "h": 0.026, "text": "El título de tu Short", "fontSize": 0.021, "fontWeight": 400},
  {"id": "progress", "kind": "progress", "x": 0.029, "y": 0.996, "w": 0.943, "h": 0.004, "color": "played #FFFFFF (red #FF0033 while scrubbing), track #FFFFFF @30%"}
]
```

### Elements, iOS, creator's own Short (S2): `vx = 0.891·ax + 0.0545`
This is a check only: the own-video rows push the bottom block up, and a viewer would see the Subscribe layout of S1. The rail and the top match S1. On iOS the top icons sit lower (y ≈ 0.09), because the video runs under the status bar.
```json
[
{"id": "search", "kind": "icon", "x": 0.749, "y": 0.09, "w": 0.053, "h": 0.03, "glyph": "magnifier", "style": "outline"},
  {"id": "more", "kind": "icon", "x": 0.879, "y": 0.092, "w": 0.018, "h": 0.026, "glyph": "ellipsis vertical", "style": "filled"},
  {"id": "like", "kind": "icon", "x": 0.856, "y": 0.625, "w": 0.053, "h": 0.03, "glyph": "heart", "style": "outline"},
  {"id": "like-label", "kind": "text", "x": 0.843, "y": 0.665, "w": 0.08, "h": 0.015, "text": "Like (shown when count is 0)"},
  {"id": "comment", "kind": "icon", "x": 0.861, "y": 0.7, "w": 0.045, "h": 0.03, "glyph": "square bubble with lines", "style": "outline"},
  {"id": "comment-count", "kind": "text", "x": 0.856, "y": 0.74, "w": 0.053, "h": 0.015, "text": "0"},
  {"id": "share", "kind": "icon", "x": 0.861, "y": 0.785, "w": 0.049, "h": 0.025, "glyph": "curved arrow right", "style": "outline"},
  {"id": "share-label", "kind": "text", "x": 0.839, "y": 0.82, "w": 0.089, "h": 0.02, "text": "Share"},
  {"id": "remix", "kind": "icon", "x": 0.861, "y": 0.855, "w": 0.045, "h": 0.02, "glyph": "remix", "style": "outline", "label": "greyed (own scheduled video)"},
  {"id": "sound", "kind": "avatar", "x": 0.843, "y": 0.935, "w": 0.071, "h": 0.04, "label": "sound tile"},
  {"id": "channel-row", "kind": "text", "x": 0.081, "y": 0.8, "w": 0.65, "h": 0.04, "text": "@canal and @colab · Analytics", "label": "own-video variant: 'Analytics' pill instead of Subscribe"},
  {"id": "title", "kind": "text", "x": 0.081, "y": 0.855, "w": 0.499, "h": 0.02, "text": "title #tag"},
  {"id": "share-your-video", "kind": "pill", "x": 0.081, "y": 0.925, "w": 0.731, "h": 0.05, "label": "own-video only"}
]
```

### Other details
- **Rail order.** Heart → comment → (Save) → Share → Remix → sound tile.
  - Save appeared in S1 (Oct 2026). It is missing from the official mockup (Jun 2026) and from S2, so treat it as optional.
  - Icons are **outline**, white, about 0.057w. Comment is a *square* bubble with two lines; share is a curved arrow.
- **Top.** Only search and a vertical ⋮ at the right. There are no tabs over the video in the Shorts tab.
- **Bottom nav** (below the video): Home, Shorts, + (circle), Subscriptions, You. Labels about 10 sp.
- **Hidden UI.** "Clear screen" (Jun 2026) hides everything; tapping pauses and shows a mute button.

### Differences from our current `shorts` entry
- **Like.** Thumbs-up must become an **outline heart**, and there is no dislike. Labels sit under the icons: counts for like and comment, words for Save, Share and Remix.
- **Rail.**
  - Ours: x 0.87–0.97 at y 0.55–0.895.
  - Real (S1): x ≈ 0.87–0.93 at y 0.525–0.97, ending in a **rounded-square sound tile** with a white border, not a round avatar.
- **Channel row.** Ours sits at y 0.82; the real one at **0.895–0.94**. It is an avatar circle (≈ 0.075w), a medium-weight @handle and a **white "Subscribe" pill with dark text** (not red).
- **Title.** One line at y 0.95–0.975. There is **no "♫ sound" line**.
- **Progress bar.** At the very bottom edge of the video (y ≈ 0.996). White while playing, red when scrubbing.
- **Top icons.** Search and ⋮ at y ≈ 0.015 on Android and ≈ 0.09 on iOS (under the status bar), not 0.03.
- **Nav bar.** It sits outside the frame on tall phones.

**Confidence.**
- Rail glyphs and order: high (official blog plus 2 recordings).
- Positions: high for Android S1 (±0.01).
- Viewer bottom block on iOS: medium, because I only have the creator's-own view there.


## 4. Instagram Stories (viewer)

### Screenshots

| # | Source | Upload date | Local file | Platform | Use |
|---|---|---|---|---|---|
| A | https://www.youtube.com/watch?v=lDrmgz7jgMY (Fix Your Apps), t = 19 s | 2025-05-31 | `st_fixapps_2025-05.png`, grids `grid/st_fix_*.png` | iOS (Dynamic Island) | **Main measurement.** An ordinary creator's story ("… 20h") |
| B | https://www.youtube.com/watch?v=Fk4vPoT05co (How to Tutor), t = 20 s | 2026-08-21 | `st_howtotutor_2026-08.png` | Android (Pixel-style) | Second measurement. It is a "Mentions" story, so its header text differs |
| C | https://www.youtube.com/watch?v=_dBR_sF0xeU (Review Information), t = 15 s | 2026-08-16 | `st_reviewinfo_2026-08.png` | Android (Samsung) | Checks the header and the icons. Replies are off on this account, so there is no message field |

**No clean iOS 2026 recording.** I could not find a clean 2026 iOS recording of someone else's story. The iOS reference is from May 2025. The Android recordings from Aug 2026 show the same layout.

### Assumptions

- The story is drawn as its own **9:16 rectangle**. In A it measures 475×846 px, a ratio of 0.561. It starts below the status bar and has slightly rounded top corners.
- The reply bar sits **below** the rectangle, in a black strip above the home indicator. B and C show the same layout.
- So **y > 1 means below the frame.** Those elements belong in the optional, outside-the-frame layer.
- On a 16:9 phone the bar would cover roughly the bottom 0.09 of the frame instead. That is inferred, not observed.
- **Fonts.** System fonts: SF Pro on iOS, Roboto on Android.

```json
[
  {"id":"segments","kind":"progress","x":0.017,"y":0.006,"w":0.968,"h":0.003,"label":"One segment per story item, ~0.006 gaps","glyph":"segmented-bar","style":"filled","color":"track #FFFFFF @35%, played #FFFFFF","src":"A; B gives y 0.012, x 0.013–0.985"},
  {"id":"avatar","kind":"avatar","x":0.027,"y":0.017,"w":0.085,"h":0.048,"label":"Author avatar, no ring","src":"A; B x 0.028 w 0.088, centre y 0.052"},
  {"id":"username","kind":"text","x":0.143,"y":0.030,"w":0.375,"h":0.022,"text":"tu_usuario","fontSize":0.020,"fontWeight":600,"color":"#FFFFFF, soft shadow","src":"A; C adds a verified badge"},
  {"id":"time","kind":"text","x":0.540,"y":0.030,"w":0.065,"h":0.022,"text":"20 h","fontSize":0.020,"fontWeight":400,"color":"#FFFFFF @80%","src":"A"},
  {"id":"subline","kind":"text","x":0.143,"y":0.055,"w":0.45,"h":0.018,"label":"Optional 2nd line (music, 'See translation', location)","text":"♫ Artista · Canción","fontSize":0.016,"fontWeight":400,"optional":true,"src":"C ('See translation'); music line not observed, by analogy"},
  {"id":"more","kind":"icon","x":0.830,"y":0.032,"w":0.045,"h":0.018,"glyph":"ellipsis horizontal (iOS) / ellipsis vertical at x≈0.93 (Android)","style":"filled","color":"#FFFFFF","src":"A iOS; B, C Android"},
  {"id":"close","kind":"icon","x":0.928,"y":0.027,"w":0.052,"h":0.029,"label":"Close, iOS only","glyph":"x-mark","style":"outline","color":"#FFFFFF","src":"A; absent on Android"},
  {"id":"reply","kind":"pill","x":0.040,"y":1.025,"w":0.705,"h":0.063,"label":"Message field, BELOW the frame","text":"Enviar mensaje…","fontSize":0.021,"fontWeight":400,"style":"outline","color":"border #FFFFFF @40%, text #FFFFFF @90%, no fill","optional":true,"src":"A; B y 1.016–1.090, x 0.018–0.732"},
  {"id":"like","kind":"icon","x":0.795,"y":1.040,"w":0.060,"h":0.034,"glyph":"heart","style":"outline","color":"#FFFFFF","optional":true,"src":"A; B centre x 0.811; C 0.825"},
  {"id":"share","kind":"icon","x":0.902,"y":1.040,"w":0.060,"h":0.034,"glyph":"paper plane","style":"outline","color":"#FFFFFF","optional":true,"src":"A, C. B shows a speech bubble here (story comments?), unverified"}
]
```

### Differences from our current `stories` entry
- **Header.** There is **no pill** behind it: just an avatar, a semibold name and a dimmer time, centred around y ≈ 0.04–0.05.
- **Close.** iOS has "…" at x 0.83 **and** a thin ✕ at x 0.93. Android has only ⋮. Our single icon at x 0.88 matches neither.
- **Reply bar.** The field, heart and plane sit **below** the frame on tall phones (y ≈ 1.02–1.09). They should be an optional, outside-the-frame layer.
  - The field is an *outlined* pill with no fill, running x 0.04–0.745.
  - The heart and plane are **outline** icons, centred at x ≈ 0.825 and 0.93.
- **Progress segments.** They are about 0.003 tall: a dim track with a white played part.

**Confidence.**
- iOS geometry: high (±0.005).
- Android: medium (no ordinary story with replies on).
- iOS currency: May 2025.

## 5. YouTube long-form

Since the Oct 2025 player redesign, mobile and desktop use floating translucent pills and circles (`rgba(0,0,0,.3)`) instead of a gradient bar. None of the three modes has a full-width bottom control bar.

### 5a. Mobile app, portrait watch page

The 16:9 player sits at the top of the screen. These are the controls shown after a tap. Coordinates are fractions of the **16:9 player**.

| Source | Date | Local file |
|---|---|---|
| https://www.youtube.com/watch?v=LboS6glX3u8 (Online Money, iPhone screen recording, 17 s) | 2025-12-22 | `yt_portrait_onlinemoney_2025-12-22.png` (**primary**) |
| https://www.youtube.com/watch?v=d-m8BI0Fumo (The Stream Guide, iPhone) | 2026-11-15 | `yt_portrait_streamguide_2026-11-15_t{8.6,10,15}.png` |
| Android Authority, `YouTube-new-player-UI.jpg` (Android) | 2025-10 | `yt_portrait_androidauthority_2025-10.jpg` (layout check only) |

**Notes.** Both measured sources are iOS. Android Authority describes the same redesign on Android (app 20.42+). While the controls show, the whole video is dimmed (about black at 35 %). There is no title over the video in portrait: the title sits below the player.

```json
[
  {"id":"scrim","kind":"gradient","x":0,"y":0,"w":1,"h":1,"label":"Full-frame dim while controls show","color":"rgba(0,0,0,0.35)"},
  {"id":"collapse","kind":"icon","x":0.045,"y":0.09,"w":0.05,"h":0.08,"glyph":"chevron-down","style":"outline","color":"#fff"},
  {"id":"autoplay","kind":"pill","x":0.49,"y":0.09,"w":0.09,"h":0.09,"glyph":"toggle track + white knob with play/pause","style":"filled"},
  {"id":"cast","kind":"icon","x":0.645,"y":0.09,"w":0.055,"h":0.09,"glyph":"cast","style":"outline"},
  {"id":"cc","kind":"icon","x":0.765,"y":0.09,"w":0.06,"h":0.09,"glyph":"closed-captions box","style":"outline (off) / filled (on)"},
  {"id":"settings","kind":"icon","x":0.89,"y":0.09,"w":0.06,"h":0.1,"glyph":"gear","style":"outline"},
  {"id":"prev","kind":"icon","x":0.24,"y":0.41,"w":0.105,"h":0.187,"glyph":"skip-previous on translucent circle","style":"filled","color":"#fff on rgba(0,0,0,0.3)"},
  {"id":"play","kind":"icon","x":0.43,"y":0.375,"w":0.145,"h":0.255,"glyph":"pause/play on translucent circle","style":"filled","color":"#fff on rgba(0,0,0,0.3)"},
  {"id":"next","kind":"icon","x":0.68,"y":0.41,"w":0.105,"h":0.187,"glyph":"skip-next on translucent circle","style":"filled","color":"#fff on rgba(0,0,0,0.3)"},
  {"id":"time","kind":"pill","x":0.015,"y":0.82,"w":0.2,"h":0.105,"text":"0:16 / 8:03","fontSize":0.063,"fontWeight":400,"color":"#fff on rgba(0,0,0,0.3)"},
  {"id":"chapter","kind":"pill","x":0.25,"y":0.82,"w":0.15,"h":0.105,"text":"Intro ›","fontSize":0.063,"fontWeight":500,"optional":true},
  {"id":"fullscreen","kind":"icon","x":0.895,"y":0.765,"w":0.09,"h":0.165,"glyph":"fullscreen corners on translucent circle","style":"outline"},
  {"id":"progress","kind":"progress","x":0,"y":0.99,"w":1,"h":0.012,"label":"On the bottom edge, chapter gaps, visible even when controls hide","color":"played #ff0033, track rgba(255,255,255,0.3)"},
  {"id":"scrubber","kind":"avatar","x":0.012,"y":0.975,"w":0.035,"h":0.062,"color":"#ff0033"}
]
```

**Confidence.** Layout and order: high. Sizes: ±0.02.

### 5b. Mobile landscape fullscreen

Coordinates are fractions of a 19.5:9 phone **screen**, because the controls are laid out in screen space. For a 16:9 video that is not zoomed, `x16 = (x − 0.09) / 0.82`.

| Source | Date | Local file |
|---|---|---|
| https://www.androidauthority.com/wp-content/uploads/2025/10/YouTube-new-full-screen-UI.jpg (from androidauthority.com/youtube-redesign-android-3609898/) | 2025-10 | `yt_landscape_androidauthority_2025-10.jpg` (**primary**, real Android screenshot 2344×1080) |
| https://9to5google.com/wp-content/uploads/sites/4/2025/10/YouTube-video-player-redesign-mobile-2025.jpg (Google's official mockup) | 2025-10-14 | `yt_mobile_9to5_2025-10-14.jpg` |

No iOS landscape screenshot was found.

```json
[
  {"id":"scrim","kind":"gradient","x":0,"y":0,"w":1,"h":1,"color":"rgba(0,0,0,0.3)"},
  {"id":"collapse","kind":"icon","x":0.068,"y":0.035,"w":0.028,"h":0.05,"glyph":"chevron-down","style":"outline"},
  {"id":"title","kind":"text","x":0.123,"y":0.03,"w":0.43,"h":0.06,"text":"El título de tu video","fontSize":0.045,"fontWeight":600,"color":"#fff"},
  {"id":"channel","kind":"text","x":0.123,"y":0.085,"w":0.12,"h":0.04,"text":"Tu canal","fontSize":0.034,"fontWeight":400,"color":"rgba(255,255,255,0.8)"},
  {"id":"autoplay","kind":"pill","x":0.698,"y":0.04,"w":0.047,"h":0.06,"glyph":"toggle","style":"filled"},
  {"id":"cast","kind":"icon","x":0.774,"y":0.04,"w":0.032,"h":0.065,"glyph":"cast","style":"outline"},
  {"id":"cc","kind":"icon","x":0.84,"y":0.04,"w":0.032,"h":0.065,"glyph":"closed-captions box","style":"outline"},
  {"id":"settings","kind":"icon","x":0.9,"y":0.035,"w":0.032,"h":0.07,"glyph":"gear","style":"outline"},
  {"id":"prev","kind":"icon","x":0.33,"y":0.445,"w":0.05,"h":0.11,"glyph":"skip-previous on translucent circle","style":"filled"},
  {"id":"play","kind":"icon","x":0.465,"y":0.43,"w":0.07,"h":0.15,"glyph":"pause/play on translucent circle","style":"filled"},
  {"id":"next","kind":"icon","x":0.62,"y":0.445,"w":0.05,"h":0.11,"glyph":"skip-next on translucent circle","style":"filled"},
  {"id":"time","kind":"pill","x":0.067,"y":0.69,"w":0.093,"h":0.065,"text":"0:05 / 11:59","fontSize":0.034,"fontWeight":400},
  {"id":"chapter","kind":"pill","x":0.168,"y":0.69,"w":0.257,"h":0.065,"text":"Capítulo ›","fontSize":0.034,"optional":true},
  {"id":"exit-fullscreen","kind":"icon","x":0.887,"y":0.67,"w":0.046,"h":0.095,"glyph":"fullscreen-exit on translucent circle","style":"outline"},
  {"id":"progress","kind":"progress","x":0.065,"y":0.794,"w":0.868,"h":0.007,"color":"played #ff0033, track rgba(255,255,255,0.35)"},
  {"id":"scrubber","kind":"avatar","x":0.057,"y":0.782,"w":0.013,"h":0.03,"color":"#ff0033"},
  {"id":"actions","kind":"pill","x":0.067,"y":0.835,"w":0.368,"h":0.13,"label":"like, dislike, comment, save, share, more; icon centres x ≈ .095 .157 .218 .280 .340 .403, each ~0.03w×0.06h","glyph":"thumb-up, thumb-down, square bubble, bookmark, curved arrow, dots","style":"outline"},
  {"id":"more-videos","kind":"pill","x":0.74,"y":0.835,"w":0.18,"h":0.13,"text":"More videos","fontSize":0.034,"fontWeight":500}
]
```

**Confidence.** Android: high (a real screenshot plus Google's mockup). iOS: unverified.

### 5c. Desktop youtube.com watch page

Measured from the live DOM with `getBoundingClientRect` on 2026-11-21 (https://www.youtube.com/watch?v=aqz-KE-bpKQ, player 873×491 CSS px). The player classes confirm the current build: `ytp-delhi-modern ytp-delhi-modern-icons ytp-delhi-modern-compact-controls ytp-disable-bottom-gradient`. Screenshots: `yt_desktop_live-dom_2026-11-21.jpg`, `yt_desktop_live-dom-narrow_2026-11-21.jpg`.

**The chrome is fixed in CSS px and does not scale with the player.**
- Bottom row: 8 px from the bottom, insets of 12 px on each side, 40 px tall pills.
- Progress hit area: 6 px, with a 4 px track. Played colour `linear-gradient(90deg,#ff0033 80%,#ff2791)`; scrubber `#ff0033`, 12 px.
- Pills: `rgba(0,0,0,.3)`, radius 28 px.
- Icons: white SVG with `drop-shadow(0 0 1px rgba(0,0,0,.8))`.
- Time text: 14 px, weight 500/400, `#eee`, font `"YouTube Noto", Roboto, Arial`.
- There is no title overlay and no bottom gradient.
- Not shown on a non-playlist video: next, prev, miniplayer and PiP.

Fractions below are for an 873×491 player.

```json
[
  {"id":"progress","kind":"progress","x":0.0137,"y":0.874,"w":0.9725,"h":0.0122,"label":"At 1280x720: x .0094 y .914 w .981 h .0083","color":"played linear-gradient(90deg,#ff0033 80%,#ff2791); track rgba(40,40,40,.6); buffer rgba(255,255,255,.4)"},
  {"id":"scrubber","kind":"avatar","x":0.0069,"y":0.868,"w":0.0137,"h":0.0244,"color":"#ff0033"},
  {"id":"play","kind":"icon","x":0.0137,"y":0.902,"w":0.0458,"h":0.0815,"glyph":"play/pause","style":"filled","color":"#fff on rgba(0,0,0,.3) circle"},
  {"id":"volume","kind":"icon","x":0.0733,"y":0.902,"w":0.0458,"h":0.0815,"glyph":"speaker","style":"filled","label":"pill, expands with slider on hover"},
  {"id":"time","kind":"pill","x":0.1283,"y":0.902,"w":0.1226,"h":0.0815,"text":"0:00 / 10:34","fontSize":0.0285,"fontWeight":500,"color":"#eee on rgba(0,0,0,.3)"},
  {"id":"chapter","kind":"pill","x":0.2509,"y":0.902,"w":0.0905,"h":0.0815,"text":"• Capítulo ›","optional":true},
  {"id":"right-group","kind":"pill","x":0.7022,"y":0.902,"w":0.2841,"h":0.0815,"color":"rgba(0,0,0,.3), radius 28px"},
  {"id":"autoplay","kind":"icon","x":0.7068,"y":0.902,"w":0.055,"h":0.0815,"glyph":"toggle","style":"outline"},
  {"id":"cc","kind":"icon","x":0.7618,"y":0.902,"w":0.055,"h":0.0815,"glyph":"subtitles box","style":"outline"},
  {"id":"settings","kind":"icon","x":0.8167,"y":0.902,"w":0.055,"h":0.0815,"glyph":"gear + red 'HD' badge","style":"outline"},
  {"id":"theater","kind":"icon","x":0.8717,"y":0.902,"w":0.055,"h":0.0815,"glyph":"wide rectangle","style":"outline"},
  {"id":"fullscreen","kind":"icon","x":0.9267,"y":0.902,"w":0.055,"h":0.0815,"glyph":"fullscreen corners","style":"outline"}
]
```

**Caveat.** This is one logged-in AR/Spanish account, which may be in experiments.

### Differences from our current `youtube` entry
- **Variants.** We have one generic layout. We need three: mobile portrait, mobile landscape and desktop. Desktop should come from CSS px at an assumed player size, not fixed fractions.
- **Bottom of the player.**
  - Drop the full-width `controls` bar and the bottom `gradient`.
  - Desktop: floating pills (play, volume, time, optional chapter; one right group with autoplay, CC, settings, theater, fullscreen).
  - Mobile: a full dim, centred prev/play/next circles, and top-right autoplay/cast/CC/settings.
- **Title.** Drop it on desktop and in mobile portrait. Only mobile landscape shows a title top-left, after a collapse chevron.
- **Progress bar.**
  - Desktop: y ≈ 0.874 (491 px player) to 0.914 (720 px), inset 12 px.
  - Mobile portrait: on the bottom edge.
  - Mobile landscape: y 0.79, inset.
- **Mobile landscape extras.** It adds a bottom-left actions pill (like, dislike, comment, save, share, more) and a bottom-right "More videos" pill.
- **Keep** the end-screen and captions areas as guides; they are unchanged.

## 6. CapCut desktop and licensing

### CapCut desktop
- **No documented overlay feature.** I found no source that documents a built-in platform-preview or safe-zone overlay in CapCut PC/Mac, and none that names bundled overlay image assets or where they are installed. Published guides describe the reverse workflow: download a third-party transparent safe-zone PNG, add it as an **Overlay**, stretch it to the frame and delete it before export ([rightblogger](https://rightblogger.com/blog/tiktok-safe-zone-template), [flixier](https://flixier.com/help/safe-zones-for-social-media)).
- **One unconfirmed hint.** A creator video (~Jul 2025, noted in `platform-overlays-research.md`) suggests that some CapCut version previews TikTok / IG / Shorts UI. No CapCut source confirms it.
- **What I could not check.** I did not inspect a CapCut install, so **I can't say whether CapCut ships PNG templates or what they look like.** Checking would need a local install, looking at its resources folder without copying anything.
- **Tools that do have native overlays** (preview only, never exported): [Kapwing](https://www.kapwing.com/video-editor/tiktok/safe-zone), [Tella](https://www.tella.com/help/editing/social-safe-zones) and [Flixier](https://flixier.com/tools/safe-zones-for-social-media-videos/tiktok-safe-zone-overlay).

### Licensing (not legal advice)
- **TikTok.** Using TikTok logos, icons, symbols or designs needs prior written permission ([TikTok for Developers design guidelines](https://developers.tiktok.com/doc/getting-started-design-guidelines)).
- **Meta / Instagram.** Only the official assets may be used, and only as the guidelines allow. You may not imply endorsement ([Instagram brand resources](https://www.meta.com/brand/resources/instagram/instagram-brand/), [icons](https://about.meta.com/brand/resources/instagram/icons)).
- **YouTube.** Brand use goes through an approval request, and the icon must never be altered ([brand.youtube](https://brand.youtube), [API branding guidelines](https://developers.google.com/youtube/branding)).
- **What these rules cover.** Logos and app icons. A generic heart, speech bubble, paper plane, bookmark, magnifier or ✕ is a common shape, not a mark. But a pixel-exact copy of a platform's own icon artwork, or the whole UI reproduced as an image, can still raise copyright or trade-dress issues. Showing the platforms' logos would imply endorsement.

### Recommendation
1. **Draw our own lookalike vector glyphs**, either hand-drawn in the 24-unit paths `PlatformOverlay.tsx` already uses or adapted from an MIT/ISC set such as Lucide (`heart`, `send`, `message-circle`, `repeat-2`, `bookmark`, `search`, `ellipsis`, `x`, `share`/`forward`). Match each app's **style**:
   - TikTok: filled white glyphs with a shadow.
   - Instagram: outline, about 2/24 stroke.
   - Shorts: outline.
   - YouTube player: outline or filled as listed above.
2. **Ship no platform logos, wordmarks or app icons, and copy no official, CapCut or screenshot assets.** The TikTok "LIVE" TV glyph and the YouTube Shorts nav logo are brand-like, so replace them with neutral shapes (a "LIVE" text chip; a generic play square).
3. Keep the "approximate preview, layout as of <date>" note, use placeholder usernames and avatars, and never export the overlay.
