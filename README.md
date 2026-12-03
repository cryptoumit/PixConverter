# PixConverter

**Convert images. Keep them local.** PixConverter is a static, browser-based image converter. Images are inspected, decoded, resized, and encoded on your device. No account, backend, analytics, or image upload is used.

## GitHub Pages

PixConverter is deployed on GitHub Pages at [cryptoumit.github.io/PixConverter](https://cryptoumit.github.io/PixConverter/). The site is built and deployed from the `master` branch with GitHub Actions. In repository settings, set **Pages → Build and deployment → Source** to **GitHub Actions**.

## Features

- Batch import by file picker or drag and drop
- Import images from the clipboard with the paste button or Ctrl+V / Command+V
- PNG/APNG, JPEG, WebP, GIF, BMP, HEIC/HEIF, AVIF, and SVG input based on detected file contents
- PNG/APNG, JPEG, WebP, GIF, and SVG output (still AVIF output depends on browser support)
- Animated GIF, APNG, and WebP conversion between animated formats, with frame timing and loop count preserved
- Local raster conversions, output quality, resize controls, aspect ratio, and JPEG background color
- SVG rasterization and raster-to-SVG embedding
- Per-file status, individual download, and ZIP download
- Batch file-level progress and cancellation
- Light and dark themes with a sun/moon toggle and saved preference

Animated GIF, APNG, and WebP can be converted to one another or to still-image formats. Converting to a still format requires confirming that only the first frame will be used. BMP input supports uncompressed indexed and true-color Windows BMPs (1, 4, 8, 16, 24, and 32 bits per pixel) and 16/32-bit bitfield images; RLE-compressed BMPs are not supported. Still HEIC/HEIF input is decoded locally with libheif and can be converted to supported output formats; HEIC/HEIF output and image sequences are not supported. Animated AVIF input is detected but not supported; static AVIF decoding and encoding depend on browser support. GIF output is limited to 256 colors per frame and binary transparency. Animated AVIF output, TIFF, and other animation formats are not supported. SVG imports reject scripts, embedded active content, and external references. Raster-to-SVG wraps the original raster in an SVG with a data URI; it does not create vector paths or increase image resolution. SVG-to-SVG preserves the original SVG content after safety checks.

Still raster conversion uses browser image decoding and canvas encoding. Animation codecs are bundled locally; no image or codec data is fetched from a remote service. Animated input is limited to 200 frames and 20 million decoded frame-pixels; files above 150 MB and still images above 100 megapixels are rejected to limit memory use. Browser image decoders handle EXIF orientation, and output encodes are fresh image exports, so source metadata such as GPS is not copied. Transparency is retained where the output format supports it; JPEG uses the chosen background color (white by default). Batch conversion runs at most two jobs concurrently.

Batch progress counts files as they finish. Cancelling stops queued files; a file already being decoded or encoded is allowed to finish, and its output is discarded.

Compatible raster and animated conversions run in a Web Worker with `OffscreenCanvas`, keeping the interface responsive. SVG and HEIC/HEIF conversions, animated-to-SVG conversion, and browsers without worker canvas support use the main-thread fallback. The active conversion is not interrupted by cancellation; its result is discarded when it finishes.

Clipboard reads start only after clicking **Paste image**. Keyboard paste imports image clipboard entries while PixConverter is focused and leaves ordinary text pasting in form fields untouched. Clipboard images are processed locally like other imported files.

## Development

Requirements: Node.js 20 or later and npm.

```sh
npm install
npm run dev
```

## Build and checks

```sh
npm run build
npm test
npx playwright install chromium
npm run test:e2e
```

Chromium browser tests cover PNG import, worker-based WebP conversion, individual and ZIP downloads, retry, cancellation, per-file batch failure isolation, SVG safety checks, duplicate output names, PNG transparency, JPEG background compositing, and preview cleanup on remove and clear. GitHub Actions installs Chromium and runs both unit and browser tests before deployment.

See [MILESTONES.md](MILESTONES.md) for completed work, verification status, and remaining MVP readiness tasks.

The production build is static and can be hosted on any static file host. There is no server component. The Vite base path is configured for the repository’s `/PixConverter/` Pages URL during GitHub Actions builds.

## Architecture

- `src/App.tsx` composes the import, queue, and conversion settings interface.
- `src/hooks/useImageQueue.ts` inspects imported files and owns queue item and preview URL lifecycle.
- `src/hooks/useConversion.ts` handles batch conversion orchestration, progress, cancellation, retry, and downloads.
- `src/components/` contains the upload zone, image queue, conversion settings, progress and download panels, and shared icons.
- `src/converter.ts` detects input formats, inspects SVG safely, performs normalized raster conversion, embeds raster images in SVG, and writes ZIP archives.
- `src/animation.ts` parses animated format metadata, decodes/encodes GIF, APNG, and WebP frames, preserves timing and looping, and enforces animation resource limits.
- `src/heic.ts` loads the separate local libheif assets on demand and decodes still HEIC/HEIF input for previews and conversion.
- `src/bmp.ts` decodes supported uncompressed BMP variants to RGBA for previews and conversion.
- `src/batch.ts` runs conversion jobs with a bounded worker count and stops scheduling queued jobs after cancellation.
- `src/converter.worker.ts` and `src/workerConversion.ts` run supported conversion jobs off the UI thread and route DOM-based work to the fallback path.
- `src/clipboard.ts` filters image entries from paste events and creates local `File` objects for the queue.
- `src/style.css` provides the responsive interface and keyboard focus styling.

Supported raster formats are identified by their file signatures. Canvas output format support is checked against the actual returned MIME type, so unavailable browser encoders are reported rather than silently mislabeled.

The animation codecs and HEIC decoder are local dependencies: `@discourse/gif`, `gifenc`, `@pdf-lib/upng`, `wasm-webp`, and `libheif-js`. HEIC decoding loads separate JavaScript and WebAssembly assets on demand. The libheif license notice and license texts are included in [`licenses/`](licenses/), along with the source reference and replacement details in [`NOTICE-libheif-js.md`](licenses/NOTICE-libheif-js.md).
