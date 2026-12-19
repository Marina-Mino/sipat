# Sipat — Product & Technical Specification (`SPEC.md`)

**Tagline:** 100% browser-local pixel forensics & PH e-wallet receipt X-Ray microscope.  
**Target Repo:** `/home/antigravity/Marina-Mino/sipat` → `Marina-Mino/sipat` (push once MVP tests pass)  
**Hard Constraints:** \$0 budget · 100% client-side (zero uploads, zero API keys) · 4–8 hour hackathon sprint MVP

---

## 1. The 15-Second Live Demo Choreography

1. **0:00–0:03 (Instant Load, Zero Dead Air):** Sipat boots straight into a darkroom obsidian stage with a realistic-looking **₱15,000.00 GCash receipt** already loaded and subtle Anomaly Pins pulsing over the amount.
2. **0:03–0:08 (The Visual Jaw-Drop):** Sweep the **60fps X-Ray Forensic Loupe** across `"15,000.00"`. Under **Cover-Up X-Ray** and **ELA**, an invisible white-on-white paint-over rectangle and re-compressed digits glow hot crimson against a dark navy background.
3. **0:08–0:12 (Deterministic Proof, Not Black-Box AI):** Click the top Anomaly Pin. The Evidence Drawer expands exact proof:
   - `Binary/Metadata`: Hidden `Software: Canva` PNG/EXIF signature detected.
   - `Receipt Math`: `Amount (₱15,000.00) + Fee (₱0.00) ≠ Total (₱1,500.00)`.
   - `Typography Baseline`: `"15"` sits `+3px` off baseline relative to `",000.00"`.
4. **0:12–0:15 (The Un-Fakeable Punchline):** Open **Live Forge**, let a judge shout any fake peso amount (e.g., `₱88,500.00`), forge a brand-new tampered receipt live in 100ms, and sweep the X-Ray lens across it to prove zero hardcoded smoke-and-mirrors.

---

## 2. Locked v1 Scope vs. Parked Backlog

### Ships in v1 MVP
- **Primary vertical:** PH e-wallet receipts (GCash & Maya deterministic math, Ref No., timestamp, and typography baseline audit).
- **General forensics:** All 4 pixel lenses + binary/metadata walker work on *any* dropped PNG/JPEG/WebP screenshot (including viral Facebook/news cards).
- **4 Client-Side Forensic Lenses:** `ELA` (Compression Diff), `Cover-Up X-Ray` (Near-White/Local Contrast), `Noise Floor` (Laplacian Residual), `Chroma & Edge` (YCbCr + Sobel).
- **3 Viewing Modes:** Circular draggable **X-Ray Loupe** (scroll to resize), vertical **Split Curtain**, and **Full Overlay**, plus interactive **Gain/Sensitivity** slider.
- **Automated Hotspot Grid Detector:** `16 × 16` tile z-score outlier detection (`> 2.5σ`) → clickable Anomaly Pins on the canvas.
- **Binary & Metadata Walker:** Custom `ArrayBuffer` + `DataView` parser (PNG chunks, JPEG markers/DQT, editor-string scanner, phone aspect-ratio check) + `exifr` for structured EXIF/XMP fields.
- **Local WASM OCR (`tesseract.js` v6):** Runs offline in a Web Worker for receipt field parsing + word bounding-box baseline alignment checks.
- **Built-in Demo Mode + Live Forge:** 3 synthetic fixtures (`Tampered ₱15,000 GCash`, `Authentic Control GCash`, `Doctored Viral News Card`) + **Live Forge** modal.
- **Actionable Output & Accessibility:** 1-click side-by-side **Proof Card PNG** export + lightweight **`EN | Taglish`** verdict toggle + touch/pointer-event support for mobile browsers.

### Explicitly Parked for v1.1 (Out of Scope for Sprint)
- Light theme mode (v1 is strictly a precision **Darkroom-only obsidian instrument**).
- Cloud AI / Gemini Vision semantic fact-checking (v1 guarantees strict **100% browser-local zero uploads**).
- Copy-move clone-stamp block matching (computationally heavy; park unless time allows).
- Batch folder scanning or browser extension wrapper.

---

## 3. System Architecture & Runtime Pipeline

Everything executes locally inside the user's browser across **3 parallel lanes** so the main UI thread stays locked at 60fps:

```mermaid
flowchart TD
    Drop["User Drops Image or Loads Demo / Live Forge"] --> Lane1
    Drop --> Lane2
    Drop --> Lane3

    subgraph Lane1["Lane 1: Binary & Metadata (~5 ms)"]
        AB["File.arrayBuffer()"] --> DW["Custom DataView Walker (PNG Chunks + JPEG Markers + Strings)"]
        AB --> EX["exifr.parse (EXIF + XMP + ICC + IPTC)"]
        DW --> MetaReport["Metadata & Geometry Findings"]
        EX --> MetaReport
    end

    subgraph Lane2["Lane 2: Pixel Forensics Web Worker (~80–200 ms)"]
        Decode["Canvas Decode → ImageData RGBA"] --> ELA["ELA (JPEG Q=90 Re-encode Diff)"]
        Decode --> Cover["Cover-Up X-Ray (Background Stretch + Local Patch Diff)"]
        Decode --> Noise["Noise Floor (3x3 Laplacian Residual)"]
        Decode --> Chroma["Chroma & Edge (YCbCr + Sobel)"]
        ELA --> Buffers["Cached Scalar Diff Buffers + Rendered Bitmaps"]
        Cover --> Buffers
        Noise --> Buffers
        Chroma --> Buffers
        Buffers --> Grid["16x16 Hotspot Grid Detector (z > 2.5)"]
        Grid --> Pins["Ranked Anomaly Pins (x, y, box)"]
    end

    subgraph Lane3["Lane 3: Local WASM OCR Worker (~1–2 s)"]
        Tess["tesseract.js v6 (blocks: true)"] --> Text["Receipt Parser (Amount, Fee, Total, Ref, Date)"]
        Tess --> BBox["Word Bounding Boxes {x0, y0, x1, y1}"]
        Text --> Math["Deterministic PH E-Wallet Validator"]
        BBox --> Base["Typography Baseline Shift Auditor"]
    end

    Buffers --> Stage["60fps Canvas Darkroom Stage (Loupe / Curtain / Full)"]
    Pins --> Stage
    MetaReport --> Drawer["Collapsible Evidence Drawer (EN / Taglish)"]
    Math --> Drawer
    Base --> Drawer
    Stage --> Export["1-Click Side-by-Side Proof Card PNG"]
```

### 60fps Rendering Guarantee
- Pixel math runs **once per image** inside a dedicated Web Worker (with raw scalar diff arrays cached so scrubbing the Gain slider remaps the LUT in `< 15ms` without re-running JPEG compression or convolutions).
- Moving the **X-Ray Loupe** or dragging the **Split Curtain** performs **zero pixel analysis** — the display canvas simply composites the original bitmap and the active cached forensic bitmap via `ctx.save() → ctx.arc(...) → ctx.clip() → ctx.drawImage(...) → ctx.restore()`.

---

## 4. Technical Module Specifications

### Module A: Pixel Forensics Engine (`src/lib/forensics/`)
Pure TypeScript functions operating on `Uint8ClampedArray` / `Float32Array` so every algorithm is 100% unit-testable in Vitest without a DOM:

1. **`ela.ts` (Error Level Analysis):**
   - Re-encode source canvas via `OffscreenCanvas.convertToBlob({ type: 'image/jpeg', quality: 0.90 })` (falling back to `HTMLCanvasElement.toBlob` if needed), decode back to RGBA.
   - Compute per-pixel scalar diff: `e = (|r1 - r2| + |g1 - g2| + |b1 - b2|) / 3`.
   - Map `clamp(e * gain, 0, 255)` (default `gain = 20`, slider `5–50`) through a darkroom perceptual heat LUT (`#060A14` → `#0EA5E9` → `#F59E0B` → `#EF4444` → `#FFF5F5`).
   - **Honesty Guardrail:** When `format === 'PNG'`, surface an informational note: *"Lossless PNG detected — ELA has limited signal; rely on Cover-Up X-Ray, Noise Floor, and PNG Chunks."*

2. **`coverup.ts` (Cover-Up X-Ray — Works on PNG & JPEG):**
   - Exposes invisible paint-over rectangles (`#FEFEFE` brushed over `#FFFFFF` or compressed off-white card backgrounds).
   - Computes two complementary signals combined into a high-contrast map:
     - **Near-White / Highlight Band Expansion:** Maps luminance values in `[225, 255]` (and near-black `[0, 30]`) across full `[0, 255]` contrast so 1–3 bit background shade mismatches explode visually.
     - **Flat-Patch Discontinuity:** Compares pixel luminance to its local `7 × 7` neighborhood mean to highlight razor-sharp painted box boundaries.

3. **`noise.ts` (Laplacian Noise Floor):**
   - Applies a `3 × 3` high-pass Laplacian kernel (`[-1, -1, -1, -1, 8, -1, -1, -1, -1]`) to luminance `Y = 0.299R + 0.587G + 0.114B`.
   - Amplifies residual magnitude to expose mismatches between smooth pasted digital rectangles/text and surrounding compression/sensor grain.

4. **`chroma.ts` (Chroma & Edge Diff):**
   - Converts RGB → `YCbCr`, amplifies chrominance deviation `sqrt((Cb - 128)^2 + (Cr - 128)^2)` and overlays a `3 × 3` Sobel edge magnitude pass.
   - Exposes mismatched font anti-aliasing color fringes and subtle text color shifts from Canva/PicsArt overlays.

5. **`hotspots.ts` (Automated Hotspot Grid Detector):**
   - Partitions the active forensic scalar map into a `16 × 16` tile grid (256 cells).
   - Computes mean intensity per tile, global `mean` and `stdDev` across active (non-border) tiles, and per-tile `z = (tileMean - mean) / stdDev`.
   - Flags tiles where `z > 2.5` (and absolute energy exceeds a minimum noise floor threshold to avoid flagging uniform authentic receipts).
   - Merges 4-connected outlier tiles into merged bounding boxes, sorts by peak z-score, and returns up to **5 ranked Anomaly Pins** (`id`, normalized `x, y, w, h`, `zScore`, `lens`, `labelKey`).

---

### Module B: Binary File & Metadata Walker (`src/lib/metadata/`)
Pure `ArrayBuffer` + `DataView` inspection paired with `exifr`:

1. **`binaryWalker.ts` (Zero-Dependency `DataView` Parser):**
   - **Magic Bytes:** Verifies true file signature (`89 50 4E 47` PNG, `FF D8 FF` JPEG, `52 49 46 46 ... 57 45 42 50` WebP) and flags extension mismatches (e.g., PNG renamed `.jpg`).
   - **PNG Chunk Walker:** Iterates `[length: uint32][type: 4 ASCII][data][crc: uint32]` from byte `8` to `IEND`. Extracts `IHDR` (width, height, bit depth, color type), `pHYs` (DPI), `iCCP`, and decodes text payloads from `tEXt` / `iTXt` / `zTXt` (note: flags `zTXt` presence cleanly).
   - **JPEG Marker Walker:** Walks `0xFF` markers (`APP0`, `APP1`, `APP2`, `APP13` Photoshop 8BIM, `APP14` Adobe, `DQT` quantization tables, `COM` comments, `SOF0`/`SOF2` dimensions). Flags Photoshop/Adobe markers and non-standard quantization structures.
   - **Raw Editor-Signature Scanner:** Scans header/metadata bytes for printable ASCII runs matching known editing tools (`Canva`, `Adobe Photoshop`, `Photopea`, `PicsArt`, `GIMP`, `Figma`, `Snapseed`, `CapCut`, `Pixelmator`, `Lightroom`, `iOS Markup`).
   - **Screenshot Aspect & Resolution Check:** Compares `(width, height)` against common Android/iOS screenshot widths & aspect ratios (`9:16`, `9:19.5`, `9:20`, `9:21`) — flagging unusual cropped/re-exported canvas dimensions as informational context.

2. **`exifReader.ts` (`exifr` Integration — Context7 Verified):**
   - Calls `exifr.parse(buffer, { tiff: true, xmp: true, icc: true, iptc: true, jfif: true, ihdr: true, silentErrors: true })`.
   - Extracts `Software`, `CreatorTool`, `Make`, `Model`, `CreateDate`, `DateTimeOriginal`, `ModifyDate`.
   - Flags `ModifyDate > CreateDate` gaps and known editor `Software` / `CreatorTool` values.

---

### Module C: Local WASM OCR, Receipt Math & Typography Baseline Audit (`src/lib/receipt/`)
1. **`ocrWorker.ts` (`tesseract.js` v6 — Context7 Verified):**
   - Lazily initializes a single reusable `createWorker('eng')` in the browser.
   - Invokes `worker.recognize(imageSource, {}, { blocks: true })` (v6 requires `{ blocks: true }` explicitly to obtain granular bounding boxes).
   - Upscales small receipts (`< 700px` wide) by `2×` on an offscreen canvas before OCR (per Tesseract docs) and scales returned coordinates back to original image pixels.

2. **`receiptValidator.ts` (Deterministic PH E-Wallet Rules):**
   - Detects receipt flavor (`GCash`, `Maya`, or `Generic Screenshot`).
   - Parses monetary fields (normalizing `₱`, `PHP`, `Php`, `P`, OCR `£`/`E` misreads before digits): `Amount`, `Fee` / `Convenience Fee`, `Total Amount Sent` / `Total`.
   - **Deterministic Checks:**
     - **Math Integrity:** If `Amount` and `Total` are found, checks `Math.abs((amount + (fee ?? 0)) - total) > 0.01` → **High-Severity Signal (`AMOUNT_TOTAL_MISMATCH`)**.
     - **Reference Number Syntax:** Validates GCash 13-digit numeric pattern (`XXXX XXX XXXXXX` or 13 contiguous digits) / Maya reference syntax → flags malformed lengths or illegal characters.
     - **Timestamp Sanity:** Parses date/time string and checks for invalid calendar dates or timestamps in the future relative to the device clock.

3. **`baselineAudit.ts` (Typography Baseline Shift Detector):**
   - Walks `data.blocks → paragraphs → lines → words` from Tesseract v6 output.
   - Filters to clean multi-token horizontal lines (prioritizing currency/amount & reference-number rows).
   - Computes median baseline `y1` and median glyph height `h = y1 - y0` per line (excluding symbols with descenders like `,` or `g/p/q/y` when comparing baselines).
   - Flags any numeric/token word whose baseline deviates by `>= 2.5px` (scaled relative to line height: `>= 8%` of line height and `>= 2px`) or whose height deviates by `>= 15%` from sibling digits on the same row → emits exact pixel box + Anomaly Pin!

---

### Module D: Built-in Demo Cases & Live Forge Engine (`src/lib/demo/`)
100% synthetic Canvas-rendered fixtures (fictional names like `"Juan D. Cruz"`, masked mobile `"0917 ••• 4821"`, zero real PII):

1. **`tampered-gcash` (Default Hero Case on Boot):**
   - Base receipt rendered cleanly at `540 × 960` and compressed as JPEG (`Q=78`) to simulate a Messenger-forwarded receipt (`Amount: ₱1,500.00`, `Fee: ₱0.00`, `Total: ₱1,500.00`, valid 13-digit Ref No.).
   - Tamper pass applied deterministically:
     1. Paints a slightly off-white `#FAFAFC` cover-up rectangle over `"1,500.00"`.
     2. Draws newly forged `"15"` shifted `+3.5px` down and slightly bolder next to `",000.00"` (leaving `Total: ₱1,500.00` untouched!).
     3. Re-encodes as JPEG (`Q=95`) — creating a genuine multi-generation ELA spike over the forged digits!
     4. Injects a valid JPEG `COM` / `APP1` comment signature `"Edited with Canva Export Engine"` directly into the binary buffer so the `DataView` walker genuinely catches it!
2. **`authentic-gcash` (Baseline Control Case):**
   - Single-pass clean JPEG (`Q=88`), aligned baselines, valid math (`₱1,500.00 + ₱0.00 = ₱1,500.00`), valid 13-digit Ref No., clean metadata → proves **0 Manipulation Signals Found** (no false alarms).
3. **`doctored-news` (Viral Social Card Case):**
   - Realistic social-media breaking-news card rendered as JPEG (`Q=75`) with a spliced headline box painted over and re-saved (`Q=96`) + injected `"Photopea"` metadata signature → proves Sipat catches viral misinformation screenshots too.
4. **Live Forge Modal (`forgeReceipt.ts`):**
   - Triggered from Top Bar (`Forge` button or hotkey `F`).
   - Judge picks:
     - **Forged Amount** (e.g., `88500`, default `42500`)
     - **Original Receipt Amount** (e.g., `1500` — or match Total to test pixel-only detection!)
     - **Tamper Style**: `JPEG Splice (ELA + Shift + Canva tag)` or `PNG Cover-Up Paint-Over (Cover-Up X-Ray + Shift)`
   - Synthesizes a brand-new binary `File` (`ArrayBuffer`) live in `< 150ms` and feeds it straight through the exact same 3-lane forensic pipeline as any user-uploaded file!

---

### Module E: Verdict Scoring, Proof Card Export & EN / Taglish Copy
- **Honest Signal Summary (Never a Fake "% Probability"):**
  - Displays concrete signal counts and severity bands:
    - `0 signals`: *"No Pixel or Structural Anomalies Detected"* (with honest footnote: *"Note: Browser DevTools/HTML clones can appear pixel-clean — always confirm inside your e-wallet app."*)
    - `1+ medium signals`: *"Suspicious Signals Found — Inspect Highlighted Zones"*
    - `1+ high signals` (or `2+` combined): *"Strong Manipulation Signals Detected"*
- **1-Click Proof Card PNG (`src/lib/export/proofCard.ts`):**
  - Renders a clean `1200 × 760` obsidian card on an offscreen canvas:
    - Left panel: Original image with crisp numbered red bounding boxes around top anomalies.
    - Right panel: Active X-Ray forensic view + Sipat verdict header + bullet list of concrete findings (in active `EN` or `Taglish` language) + local inspection timestamp.
  - Triggers instant browser download (`sipat-proof-<timestamp>.png`).
- **`EN | Taglish` Dictionary (`src/lib/i18n/messages.ts`):**
  - Switches verdict banners, lens descriptions, and evidence findings cleanly between crisp technical English and everyday Filipino Taglish (e.g., *"Amount and Total do not match"* ↔ *"Hindi tugma ang Amount at Total — ₱15,000.00 vs ₱1,500.00"*).

---

## 5. UI & Interaction Specification (Darkroom Obsidian Instrument)

### Visual Tokens & Anti-Slop Discipline
- **Canvas Background:** `#080A0D` (deep obsidian darkroom, subtle radial vignette behind the image stage).
- **Surface / Drawer:** `#0F1318` with crisp `1px solid rgba(255,255,255,0.08)` hairline borders — zero loud gradients or glassmorphism clutter.
- **Typography:** Clean geometric sans (`Geist` / `Inter`) + crisp monospace (`Geist Mono` / `JetBrains Mono`) strictly for coordinates, byte offsets, peso figures, and z-scores. No noisy ALL-CAPS tracked marketing headers.
- **Accent Colors (Earned Only):**
  - Active lens / selection: `#38BDF8` (forensic cyan).
  - High-severity anomaly / pin: `#F43F5E` (surgical crimson).
  - Medium warning: `#F59E0B` (amber).
  - Clean / verified pass: `#10B981` (emerald).

### Viewport Layout (3 Clean Surfaces)
1. **Top Instrument Bar (`52px` height):**
   - Left: `Sipat` wordmark + quiet `Local-Only` lock pill.
   - Center: **Demo Case switcher** (`Tampered ₱15k` · `Authentic` · `Viral Card`) + **Upload** button + **`Live Forge`** button.
   - Right: **`EN | FIL`** pill + **Export Proof PNG** button.
2. **Center Full-Bleed Forensic Stage (`≥ 75%` of viewport width):**
   - Centered image fitted with generous breathing room, crisp subtle drop-shadow.
   - **Floating Bottom Control Dock** (pill bar anchored softly at bottom of stage):
     - Lens selector (`ELA` · `Cover-Up` · `Noise` · `Chroma`)
     - View mode (`Loupe` · `Split` · `Full`)
     - Sensitivity slider (`Gain`)
   - **Interactive X-Ray Loupe:**
     - Follows pointer drag (or hover-lock toggle) via unified Pointer Events (`mouse` + `touch`).
     - Crisp `1.5px` ring border with subtle crosshair ticks, current lens label chip on rim, scroll-wheel / pinch resize (`80px–220px` radius).
     - Smooth spring interpolation (`motion/react`) when jumping to a clicked Anomaly Pin.
   - **Anomaly Pins:** Subtle numbered crimson/amber markers at hotspot coordinates; clicking a pin glides the Loupe straight onto that coordinate and highlights its matching finding in the Evidence Drawer.
   - **Global Drag-and-Drop Overlay:** Dragging any image file anywhere onto the window shows a clean full-screen drop target and immediately swaps in the file.
   - **Keyboard Shortcuts:** `1`–`4` switch lenses · `L` Loupe · `S` Split · `Hold Space` peek original · `F` Live Forge.
3. **Collapsible Right Evidence Drawer (`340px` desktop, slide-over sheet on mobile):**
   - Top Verdict Banner (signal count + honest explanation).
   - 4 compact, expandable evidence sections:
     1. **Pixel & Hotspot Signals** (clickable hotspots + PNG ELA caveat when applicable)
     2. **Binary & Metadata Walker** (format, dimensions, software/editor tags, raw chunks/markers drawer)
     3. **Receipt Math Audit** (extracted Amount / Fee / Total / Ref No. — shown cleanly when receipt detected)
     4. **Typography Baseline Audit** (flagged row & pixel shift delta — e.g., `+3.2px` vertical drift)

---

## 6. Stack, Folder Structure & Verification Gate

### Stack (`npm`, \$0)
- **Framework:** Next.js (App Router) with `output: 'export'` and `images: { unoptimized: true }` in `next.config.ts` (static-export ready for free Vercel / GitHub Pages hosting).
- **Language & Styling:** TypeScript (strict), Tailwind CSS.
- **Libraries (Context7 Verified):**
  - `exifr` (structured EXIF/XMP/ICC/IPTC metadata)
  - `tesseract.js` v6 (local WASM LSTM OCR with `{ blocks: true }`)
  - `motion` (`motion/react` for spring loupe jump, dock indicator, drawer transitions)
  - `lucide-react` (minimal surgical icons)
  - `vitest` + `@vitest/ui` (unit testing core forensics, metadata, receipt & baseline engines)
  - `agentation` (`npm install -D agentation`, dev-only visual feedback overlay)

### Proposed Folder Structure
```text
/home/antigravity/Marina-Mino/sipat/
├── SPEC.md
├── next.config.ts
├── vitest.config.ts
└── src/
    ├── app/
    │   ├── layout.tsx          # Darkroom shell + dev-only Agentation mount
    │   ├── page.tsx            # Boot straight into Sipat Workbench
    │   └── globals.css
    ├── components/
    │   ├── Workbench.tsx       # State orchestration across 3 lanes
    │   ├── TopBar.tsx          # Brand, Demo switcher, Upload, Forge, EN/FIL, Export
    │   ├── ForensicStage.tsx   # 60fps Canvas stage, Loupe, Split Curtain, Anomaly Pins
    │   ├── LensDock.tsx        # Floating lens + view mode + gain controls
    │   ├── EvidenceDrawer.tsx  # Collapsible 4-section proof panel
    │   └── LiveForgeModal.tsx  # Real-time tamper generator for judges
    ├── workers/
    │   └── forensics.worker.ts # Background pixel math + hotspot grid computation
    └── lib/
        ├── forensics/          # ela.ts, coverup.ts, noise.ts, chroma.ts, hotspots.ts, palette.ts
        ├── metadata/           # binaryWalker.ts, exifReader.ts, aspectCheck.ts
        ├── receipt/            # ocrClient.ts, receiptValidator.ts, baselineAudit.ts
        ├── demo/               # syntheticFixtures.ts, forgeReceipt.ts
        ├── export/             # proofCard.ts
        ├── i18n/               # messages.ts (EN + Taglish)
        └── __tests__/          # Vitest suites for forensics, metadata, receipt & baseline math
```

### Verification Gate (Required Before Declaring Done)
1. **Unit Tests (`npm test`):** Pure deterministic Vitest tests passing for:
   - PNG chunk walker + JPEG marker/editor-string scanner (`binaryWalker.test.ts`)
   - ELA, Cover-Up, Laplacian Noise, Chroma, and Hotspot Grid z-score detection (`forensics.test.ts`)
   - PH e-wallet receipt math (`Amount + Fee = Total`), GCash 13-digit ref validation, and typography baseline shift math (`receipt.test.ts`)
2. **Static Quality:** `npm run lint`, `npx tsc --noEmit`, and `npm run build` (static export) all pass with zero errors.
3. **Live Visual Verification:** Inspect running app in browser across all 3 demo cases, verify 60fps loupe + split curtain, test Live Forge end-to-end, verify Proof Card PNG export, and run an Agentation / `better-ui` / `animate` visual polish pass.
4. **Ship to GitHub:** Create & push `Marina-Mino/sipat` once all checks are green.
