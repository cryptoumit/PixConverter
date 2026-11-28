# PixConverter

**Convert images. Keep them local.** PixConverter is a static, browser-based image converter. Images are inspected, decoded, resized, and encoded on your device. No account, backend, analytics, or image upload is used.

## GitHub Pages

PixConverter is deployed on GitHub Pages at [cryptoumit.github.io/PixConverter](https://cryptoumit.github.io/PixConverter/). The site is built and deployed from the `master` branch with GitHub Actions. In repository settings, set **Pages → Build and deployment → Source** to **GitHub Actions**.

## Features

- Batch import by file picker or drag and drop
- PNG, JPEG, WebP, AVIF, and SVG input based on detected file contents
- PNG, JPEG, WebP, AVIF, and SVG output (raster encoder availability depends on the browser)
- Local raster conversions, output quality, resize controls, aspect ratio, and JPEG background color
- SVG rasterization and raster-to-SVG embedding
- Per-file status, individual download, and ZIP download

Animated formats (including GIF), TIFF, BMP, and HEIC/HEIF are not currently supported. AVIF decoding/encoding depends on browser support; an unavailable encoder produces an error. SVG imports reject scripts, embedded active content, and external references. Raster-to-SVG wraps the original raster in an SVG with a data URI; it does not create vector paths or increase image resolution. SVG-to-SVG preserves the original SVG content after safety checks.

Raster conversion uses browser image decoding and canvas encoding. Browser image decoders handle EXIF orientation, and output encodes are fresh image exports, so source metadata such as GPS is not copied. Transparency is retained where the output format supports it; JPEG uses the chosen background color (white by default). Large images above 100 megapixels are rejected to limit memory use. Conversion runs locally with at most two images processing at once.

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
```

See [MILESTONES.md](MILESTONES.md) for completed work, verification status, and remaining MVP readiness tasks.

The production build is static and can be hosted on any static file host. There is no server component. The Vite base path is configured for the repository’s `/PixConverter/` Pages URL during GitHub Actions builds.

## Architecture

- `src/App.tsx` implements importing, queue state, settings, conversion orchestration, and downloads.
- `src/converter.ts` detects input formats, inspects SVG safely, performs normalized raster conversion, embeds raster images in SVG, and writes ZIP archives.
- `src/style.css` provides the responsive interface and keyboard focus styling.

Supported raster formats are identified by their file signatures. Canvas output format support is checked against the actual returned MIME type, so unavailable browser encoders are reported rather than silently mislabeled.
