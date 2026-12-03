# PixConverter Milestones

This document tracks what is implemented and verified, along with the remaining work to make the MVP more reliable. It reflects the repository state on `master`.

## Completed

### 1. Project foundation

- Set up a static React, TypeScript, and Vite application.
- Added a responsive, keyboard-accessible interface for importing and converting images.
- Documented the project architecture, local development commands, privacy model, and format limitations in `README.md` and `AGENTS.md`.

### 2. Local image conversion

- Added file picker and drag-and-drop batch import.
- Detect PNG/APNG, JPEG, WebP, GIF, and AVIF inputs by file signature; inspect SVG dimensions and source content.
- Added raster output as PNG, JPEG, and WebP, with AVIF available when the browser supports it.
- Added quality controls for lossy formats, resize controls, aspect-ratio handling, no-upscale default, and a JPEG background color.
- Added a 150 MB file limit and 100 megapixel image limit.
- Added per-file status and errors, retry for conversion failures, individual downloads, and ZIP batch download.
- Keep image processing in the browser. No backend or image upload is part of the app.

### 3. SVG support and safety

- Inspect SVGs locally, reject scripts, active content, event handlers, and external resource references.
- Rasterize SVG inputs through browser image decoding and canvas.
- Wrap raster inputs in standalone SVGs with an embedded data URI. This does not vectorize or increase source resolution.
- Preserve SVG content for SVG-to-SVG output after safety checks.
- Explain raster-to-SVG limitations in the conversion settings and README.

### 4. Downloads and GitHub Pages setup

- Add a local ZIP writer for downloading successful batch results.
- Configure Vite's repository base path for GitHub Pages builds.
- Add a GitHub Actions Pages workflow on `master`, using `actions/checkout@v7` and `actions/deploy-pages@v5`.
- Document the Pages URL and the repository setting needed to deploy with GitHub Actions.
- Verify the GitHub Pages deployment from the Actions run and confirm the published site.

### 5. Verification completed

- `npm run build` passes locally and with the GitHub Actions base path enabled.
- `npm test` passes with 33 tests for raster and animation metadata, BMP decoding, HEIF image-sequence detection, clipboard image filtering, batch cancellation, worker routing, resize calculations, animation budgets, ZIP entries, and ZIP CRC.
- Chromium Playwright tests cover core conversion and downloads, retry, cancellation, batch failure isolation, SVG safety, filename collisions, transparency, JPEG background behavior, and preview cleanup on remove and clear.
- The light/dark theme toggle uses moon/sun icons, follows the system preference by default, and persists the user's selection.
- A manual headless Chrome check passed for PNG/JPEG/WebP encoding and decoding, SVG inspection and rasterization, raster-to-SVG embedding, and rejection of unsafe SVG inputs.
- The manual browser check also exposed and led to a fix for SVG decoding through `createImageBitmap` in Chrome.

### 6. Animated image conversion

- Add GIF, APNG, and animated WebP input detection and output formats.
- Decode to a shared full-frame RGBA model and preserve frame order, display delays, and loop count across animated format conversions.
- Add first-frame-only conversion to still formats, gated by an explicit user confirmation.
- Add animated input/output limits of 200 frames and 20 million decoded frame-pixels; keep the existing 150 MB file cap.
- Add local GIF, APNG, and WebP codecs. No image data or codec is fetched from a remote service.
- Detect animated AVIF and clearly refuse it instead of silently converting its first frame.
- Add animation format metadata and budget tests. Headless Chrome round-trip checks passed across GIF, APNG, and animated WebP outputs, including frame count, timing, repeat behavior, and still JPEG export.
- Add third-party codec license texts under `licenses/`.

### 7. HEIC/HEIF input

- Detect HEIC/HEIF brands from the ISO Base Media File Format signature.
- Decode still HEIC/HEIF files locally with lazily loaded, separately replaceable libheif JavaScript/WebAssembly assets and use the decoded PNG for previews and existing conversions.
- Keep HEIC/HEIF output and image sequences unsupported; animated AVIF is also still unsupported.
- Include the libheif license notice and license texts under `licenses/`.
- A headless Chrome smoke check passed against a CC0 HEIC sample: local decode, preview dimensions, and JPEG conversion.

### 8. Batch progress and cancellation

- Show a determinate file-level progress bar as each queued conversion settles.
- Allow cancellation to stop scheduling queued files and mark them cancelled.
- Let currently running browser decode/encode work finish, discard its result after cancellation, and report the item as cancelled.
- Add unit coverage for normal batch completion and cancellation of queued work.

### 9. Clipboard image import

- Add a user-initiated paste button using the Clipboard API where available.
- Support Ctrl+V / Command+V image paste while PixConverter is focused, without intercepting text pastes in editable fields.
- Convert clipboard image blobs to local files and reuse the existing inspection and batch queue path.
- Add tests for image type filtering, file naming, and text-only clipboard data.

### 10. Web Worker conversion

- Run compatible raster and animated conversions in a dedicated module worker using `OffscreenCanvas`.
- Preserve a main-thread fallback for SVG and HEIC/HEIF jobs, animated-to-SVG conversion, and browsers without worker canvas support.
- Keep batch progress and cancellation connected to worker results; active conversions finish and their results are discarded if cancelled.
- Add worker-routing tests and pass headless Chrome smoke checks for raster-to-JPEG and animated GIF-to-APNG worker conversion.

### 11. BMP input

- Detect BMP files from their `BM` signature and decode supported variants locally to RGBA for previews and existing conversions.
- Support uncompressed indexed and true-color Windows BMPs at 1, 4, 8, 16, 24, and 32 bits per pixel, plus 16/32-bit bitfield images.
- Reject RLE-compressed BMPs, malformed headers, truncated pixel data, and images over the existing pixel limit.
- Keep BMP output unsupported and add BMP decoding tests.

## Remaining work

### MVP reliability

- Exercise the actual UI flows at desktop and mobile sizes, including adding/removing files and retrying failures.
- Add browser coverage for preview cleanup on unmount and check that large image failures release browser resources.

### Explicitly unsupported for now

- Animated AVIF, animated SVG, and formats beyond GIF, APNG, and WebP
- TIFF
- Guaranteed AVIF decode or encode across browsers
- Genuine raster-to-vector tracing

## Definition of MVP readiness

The Chromium browser tests cover PNG import, worker-based WebP conversion, individual and ZIP downloads, retry, cancellation, per-file failure isolation, SVG safety, filename collisions, transparency, and JPEG background behavior. The MVP is ready when the production build and unit tests pass, core conversions and batch download have repeatable browser coverage, and the interface has been exercised across desktop and mobile sizes. GitHub Pages deployment is verified.
