# Sipat

**100% browser-local pixel forensics & Philippine e-wallet receipt X-Ray microscope.**

Sipat inspects GCash/Maya payment screenshots and viral social-media cards completely inside your browser — zero server uploads, zero API keys, \$0 runtime cost.

---

## What It Detects (Deterministic, Not Black-Box Guesswork)

1. **4 Real-Time Pixel Forensics Lenses (Web Worker + Cached Scalar Buffers)**
   - **ELA (Error Level Analysis):** Luminance-dominant JPEG re-compression delta (`Q=90`) with 4:2:0 chroma-subsampling dampening to expose multi-generation splices.
   - **Cover-Up X-Ray:** Dominant background luminance band stretch + `O(1)` integral-image local contrast to reveal invisible near-white paint-over boxes (`#F8F9FC` over `#FFFFFF`) on both PNG and JPEG files.
   - **Noise Floor:** `3 × 3` high-pass Laplacian residual isolating digital smoothness from natural compression grain.
   - **Chroma & Edge:** YCbCr chrominance deviation + Sobel edge magnitude catching mismatched font anti-aliasing halos.
2. **Automated `16 × 16` Hotspot Grid Detector**
   - Computes statistical z-score outliers across tiles, merges 4-connected hot zones, and drops clickable Anomaly Pins that spring-glide the optical loupe straight to the suspicious region.
3. **Binary File & Metadata Walker (`ArrayBuffer` + `DataView` + `exifr`)**
   - Walks raw PNG chunks (`IHDR`, `tEXt`, `iTXt`, `pHYs`, `iCCP`, `eXIf`) and JPEG markers (`APP0`–`APP14`, `DQT` quality estimate, `COM` comments, `SOF0`/`SOF2`) directly from file bytes.
   - Flags editor footprints (`Canva`, `Photoshop`, `Photopea`, `PicsArt`, `GIMP`, `Figma`), extension mismatches, and EXIF `ModifyDate > CreateDate` gaps.
4. **Local WASM OCR, PH Receipt Math & Typography Baseline Audit**
   - Runs `tesseract.js` v7 LSTM OCR locally inside a Web Worker (`blocks: true`).
   - Verifies `Amount + Fee === Total`, GCash 13-digit Ref No. formatting, and calendar date sanity.
   - Runs pixel-level **ink-projection glyph column scanning** inside detected amount boxes to catch `≥ 2.2px` vertical baseline shifts on spliced digits.
5. **Judge-Proof Demo Mode + Live Forge + Proof Card Export**
   - Ships 3 synthetic fixtures (`Tampered 15k`, `Authentic Control`, `Viral News Card`), a **Live Forge** modal (`F`) to synthesize fresh tampered receipts on stage, an **`EN / FIL`** (Taglish) verdict toggle, and a 1-click **Proof Card PNG** exporter.

---

## Local Development

```bash
npm install
npm run dev      # http://localhost:3000 (includes dev-only Agentation toolbar)
npm test         # Vitest unit suites (binary walker, forensics math, receipt & baseline audit)
npm run lint     # ESLint
npx tsc --noEmit # Strict TypeScript check
npm run build    # Static export to out/
```

## Keyboard Shortcuts

- `1`–`4` — Switch lenses (`ELA`, `Cover-Up`, `Noise`, `Chroma`)
- `L` / `S` / `X` — Switch view modes (`Loupe`, `Split`, `Full`)
- `Hold Space` — Peek clean original image
- `Scroll wheel` — Resize circular optical loupe
- `F` — Open Live Forge sandbox

---

Built locally on \$0 with Next.js (static export), TypeScript, Tailwind CSS, Canvas2D + Web Workers, `exifr`, `tesseract.js`, and `motion`.
