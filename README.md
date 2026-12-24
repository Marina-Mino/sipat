# Sipat

100% browser-local pixel forensics and Philippine e-wallet receipt X-Ray microscope.

Sipat inspects GCash, Maya, and bank-to-e-wallet payment screenshots (plus doctored viral social cards) completely inside your browser — zero server uploads, zero cloud APIs, zero external runtime requests, `$0` operating cost.

| Field | Details |
| :--- | :--- |
| Project Name | Sipat |
| Builder | Marina-Mino (Solo) |
| Target Format | AppBuildersPH Hackathon 2026 (Local AI Track) |
| Runtime | 100% client-side browser app (Next.js static export + WebAssembly + Canvas2D) |
| External Calls at Runtime | None (works offline in Airplane Mode from cold boot) |
| Demo Video (~1 min) | Coming soon — add YouTube / X / LinkedIn `#AppBuildersPH` link before submission |

---

## The Problem and Who It Is For

Fake edited GCash and Maya payment screenshots hit Filipino sari-sari stores, palengke vendors, Grab/Angkas/Lalamove riders, and online sellers every day. In two minutes on Canva — or one prompt in an AI image generator — a scammer can turn a ₱150 transfer into ₱15,000.

Frontline merchants and cashiers get caught in the middle when GCash SMS alerts arrive late, the store owner's phone is away from the counter, or customers rush the checkout. Checking screenshots with the naked eye fails because modern mobile edits look clean at normal zoom.

Sipat gives anyone with a browser an instant visual forensic microscope — with plain-language verdicts in English or Taglish (`EN / FIL`) and a 1-click Proof Card PNG for dispute reports.

---

## Why Does Sipat Benefit From Running Locally?

1. Privacy under the Data Privacy Act of 2012 (RA 10173): Payment screenshots contain customer full names, mobile numbers, transaction amounts, and reference IDs. Uploading customer receipts to third-party cloud vision APIs creates unnecessary privacy exposure. With Sipat, zero bytes ever leave the user's device.
2. Works when signal disappears: Sari-sari stores, public markets, basement counters, and provincial delivery routes deal with dropped mobile data and prepaid load limits. Every pixel lens, binary parser, and local WebAssembly OCR pass runs completely offline.
3. Zero per-scan cost and zero hallucination: Cloud vision APIs bill per image and still return unverified black-box guesses ("92% fake") without proof. Sipat costs `$0` per check and highlights the exact pixels, ink mismatches, metadata footprints, or math discrepancies.

---

## What Runs Locally vs. What Needs Internet

| Component | Runs Locally in Browser | Needs Internet |
| :--- | :--- | :--- |
| 4 Pixel Forensics Lenses (ELA, Cover-Up X-Ray, Noise Floor, Chroma and Edge) | Yes — Canvas2D + Web Worker (`src/lib/forensics/`) | No |
| `16 × 16` Hotspot Grid Detector and Anomaly Pins | Yes — pure TypeScript statistical z-score math | No |
| Binary File, EXIF, and C2PA / AI Provenance Walker | Yes — raw `ArrayBuffer` + `DataView` + `exifr` | No |
| Post-Compression Ink Color, Stroke Width, Card Geometry, and Synthetic UI Sheen | Yes — pure Canvas pixel analysis | No |
| On-Device LSTM OCR (`tesseract.js` v7 WebAssembly) | Yes — worker, WASM cores, and `eng.traineddata.gz` self-hosted in `public/tesseract/` | No |
| PH Receipt Math, Date Sanity, and Ink-Projection Baseline Audit | Yes — deterministic regex + glyph column projection | No |
| Live Forge Sandbox, `EN / FIL` Verdicts, and Proof Card PNG Export | Yes — client-side Canvas2D synthesis | No |
| Initial Setup (`git clone`, `npm install`, `npm run build`) | Local dev machine | Setup only (downloading npm packages and Google Fonts into the build bundle) |

Note on fonts and cold-boot offline verification: `next/font/google` downloads `Plus Jakarta Sans`, `Space Grotesk`, and `JetBrains Mono` at build time and bundles `.woff2` files into `out/`. Combined with the self-hosted assets in `public/tesseract/`, Sipat makes zero external HTTP requests at runtime — even in a brand-new Incognito window with Wi-Fi turned off.

---

## How Sipat Maps to the Judging Criteria

| Criterion | Weight | How Sipat Addresses It |
| :--- | :--- | :--- |
| Problem and Usefulness | 25% | Solves daily Filipino e-wallet receipt fraud for sari-sari stores, riders, and micro-SMEs while respecting RA 10173 privacy. |
| Local AI Implementation | 25% | Hybrid on-device architecture: runs a self-hosted `tesseract.js` v7 LSTM neural network in WebAssembly for unstructured receipt text and bounding-box extraction, paired with deterministic pixel forensics and binary math where generative LLMs hallucinate. |
| Technical Execution | 20% | True cold-boot offline execution, `51/51` passing Vitest unit tests, `20/20` real-world + Messenger-compressed empirical regression audit, strict TypeScript, zero lint/build errors. |
| Innovation | 15% | Interactive 60fps optical X-Ray loupe + post-compression ink/stroke forensics that catch Canva edits even after Facebook Messenger strips all EXIF metadata, plus a live stage `Live Forge` sandbox. |
| Product and Demo Quality | 15% | Custom phosphor-green radar darkroom UI with Light and Dark themes, instant `EN / FIL` Taglish report toggle, 4 built-in synthetic demo cases, and 1-click Proof Card PNG export. |

---

## Forensic Pipeline (Under the Hood)

Sipat combines five independent verification layers so no single evasion technique (like re-sending a fake receipt through Messenger to wipe metadata) can hide a forgery:

1. 4 Real-Time Pixel Forensics Lenses + `16 × 16` Hotspot Grid (`src/lib/forensics/`)
   - ELA (Error Level Analysis): Luminance-dominant JPEG re-compression delta (`Q=90`) with 4:2:0 chroma-subsampling dampening to expose multi-generation splices.
   - Cover-Up X-Ray: Dominant background luminance band stretch + `O(1)` integral-image local contrast revealing near-white paint-over boxes (such as `#FDFDFD` or `#F8F9FC` over `#FFFFFF`).
   - Noise Floor: `3 × 3` high-pass Laplacian residual isolating synthetic smoothness from natural compression grain.
   - Chroma and Edge: YCbCr chrominance deviation + Sobel edge magnitude exposing mismatched anti-aliasing halos.
   - Hotspot Grid: Computes statistical z-score outliers across `16 × 16` tiles, merges 4-connected regions, and drops clickable Anomaly Pins that glide the loupe straight to each suspicious zone.
2. Binary File, EXIF, and C2PA / AI Provenance Walker (`src/lib/metadata/`)
   - Walks raw PNG chunks (`IHDR`, `tEXt`, `iTXt`, `zTXt`, `pHYs`, `iCCP`, `eXIf`) and JPEG markers (`APP0`-`APP14`, `DQT` quality estimate, `COM`, `SOF0`/`SOF2`) directly via `ArrayBuffer` + `DataView`, avoiding MakerNote false matches.
   - Flags editor footprints (`Canva`, `Photoshop`, `Photopea`, `PicsArt`, `GIMP`, `Figma`), extension mismatches, EXIF timestamp gaps, and C2PA / JUMBF / XMP / IPTC AI-generator provenance signatures.
3. Post-Compression Ink, Geometry, and Synthetic UI Analyzers (`src/lib/forensics/`)
   - `textForensics.ts`: Measures per-row ink luminance, hue, and stroke width inside receipt text rows to catch pasted Canva/editor text even after Messenger strips all metadata and re-compresses to ~Q79 — guarded against GCash/BDO brand-accent headers and heavy lossy artifacts.
   - `cardGeometry.ts`: Checks receipt card margin symmetry and container boundaries while respecting Android sticky footer bars.
   - `syntheticUi.ts`: Detects AI-rendered micro-dither and synthetic surface sheen on clean UI backgrounds while guarding dark-mode optical shading.
4. On-Device WebAssembly LSTM OCR, PH Receipt Math, and Baseline Audit (`src/lib/receipt/`)
   - Runs self-hosted `tesseract.js` v7 LSTM OCR (`OEM.LSTM_ONLY`, `{ blocks: true }`) in a local Web Worker (`public/tesseract/`), with automatic 2× upscaling on narrow mobile screenshots (`<= 720px`).
   - Audits `Amount + Fee === Total` across GCash Express Send, Maya, and BPI-to-GCash transfer formats, checks 13-digit GCash Ref No. formatting, and validates calendar dates while filtering out garbled `+63` phone lines and Filipino name prefixes.
   - Runs pixel-level ink-projection glyph column scanning inside detected amount boxes to catch `>= 2.2px` vertical baseline shifts on spliced digits.
5. Judge-Proof Demo Mode, Live Forge, and Proof Card Export (`src/lib/demo/`, `src/lib/export/`)
   - Ships 4 synthetic fixtures (`Tampered GCash`, `Authentic Control`, `AI-Generated GCash`, `Doctored News Card`), an interactive `Live Forge` modal (`F`) to synthesize fresh forgeries live on stage, an `EN / FIL` (Taglish) toggle, Light/Dark themes, and a 1-click Proof Card PNG exporter.

---

## Verification and Real-World Accuracy Audit

- Automated Unit Tests: `51/51` passing Vitest suites covering binary/C2PA chunk walking, all pixel forensics engines, PH receipt math, typography baseline drift, and bundled offline OCR asset integrity (`npm test`).
- Empirical Real-World Calibration (3 Iterative Trials + Red-Team Audit):
  - `20/20` overall accuracy across real Philippine GCash receipts, Canva edits, Facebook Messenger Q79 re-compressed controls, triple-recompressed Q72 controls, AI-generated fakes, and BDO brand-accent / sticky-footer controls.
  - `10/10` authentic receipts passed clean (`0` false positives).
  - `10/10` forged and AI-generated receipts caught — including metadata-stripped Messenger-compressed Canva edits.
  - Privacy note: Real personal receipts used during local accuracy trials were evaluated privately on the developer's machine and are never committed to this repository.

---

## Setup for Judges (Test 100% Offline in 60 Seconds)

Prerequisites: Node.js 20+ and npm.

```bash
git clone https://github.com/Marina-Mino/sipat.git
cd sipat
npm install
npm run build
npx serve out -p 3123
```

Now verify offline execution:
1. Open `http://localhost:3123` in a fresh browser window (or Incognito).
2. Turn Wi-Fi OFF (Airplane Mode) and open DevTools Network tab.
3. Click through the 4 built-in demo samples, press `F` to forge a custom peso amount live, toggle `EN / FIL`, and click `Export Proof`.
4. Confirm zero external network requests are made — every pixel lens, binary scan, and LSTM OCR pass completes locally.

### Development Commands

```bash
npm run dev      # Start local dev server (includes dev-only Agentation UI overlay)
npm test         # Run all Vitest unit suites (51 tests)
npm run lint     # Run ESLint
npx tsc --noEmit # Strict TypeScript typecheck
npm run build    # Produce static offline bundle in out/
```

### Keyboard Shortcuts

- `1`-`4` — Switch forensic lenses (`ELA`, `Cover-Up`, `Noise`, `Chroma`)
- `L` / `S` / `X` — Switch view modes (`Loupe`, `Split`, `Full`)
- `Hold Space` — Peek clean original image
- `Scroll wheel` — Resize circular optical loupe
- `F` — Open `Live Forge` sandbox

---

## Disclosures

- Frameworks and Open-Source Libraries: Next.js 16 (static export), React 19, TypeScript 5, Tailwind CSS 4, `motion` 15, `lucide-react`, `exifr`, `tesseract.js` 7 (`tesseract.js-core`), Vitest, ESLint, and `agentation` (development-only visual feedback overlay, excluded from production builds).
- On-Device AI / ML Model: Tesseract 4.0.0 quantized English LSTM model (`@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz`, Apache-2.0) bundled locally in `public/tesseract/lang/` and executed via self-hosted `tesseract.js-core` WebAssembly builds in `public/tesseract/core/`.
- APIs and Cloud Services: None. Sipat does not call any external inference API, analytics tracker, or backend server.
- Demo Data and Assets: All 4 demo fixtures in the app are 100% synthetic and generated client-side by `src/lib/demo/forgeReceipt.ts`. Custom phosphor-green radar SVG iconography was authored for this project. No real customer receipts or personal financial data are stored in the repository.
- AI Development Tools Used: Built with Antigravity (using Context7 MCP for up-to-date framework/library documentation and Agentation MCP for visual UI iteration).

---

## Honest Scope, Known Limits, and Next Steps

- What Sipat Is (and Is Not): Sipat is an explainable offline triage microscope, not a bank-ledger oracle. Whenever you have signal and account access, always verify incoming transfers directly in your official GCash, Maya, or banking app.
- Known Limits:
  - Pixel and metadata forensics can still be narrowed by a highly skilled attacker who matches exact native system fonts, exact RGB ink values, exact pixel alignment, strips all metadata, and applies heavy downscaling or blur.
  - Receipt math and Ref No. parsers currently focus on GCash, Maya, and BPI-to-GCash layouts; other Philippine banks (SeaBank, GoTyme, UnionBank, LandBank) still run through the full pixel, ink, and binary forensics engines.
- Next Steps:
  - Add PWA Service Worker caching + Web Share Target so a cashier can tap "Share -> Sipat" straight from Facebook Messenger on Android.
  - Expand structured receipt math parsers for GoTyme, SeaBank, UnionBank, and BDO Pay.
  - Add batch folder verification for high-volume online sellers checking daily proof-of-payment queues.
