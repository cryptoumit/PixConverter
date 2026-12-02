# PixConverter Agent Guide

## Project

PixConverter is a static, local-first image conversion utility built with React, TypeScript, and Vite. The browser performs all file inspection, conversion, and downloads. There is no backend.

## Commands

- `npm install` — install dependencies
- `npm run dev` — run the development server
- `npm run build` — type-check and create the production build
- `npm test` — run Vitest tests
- `npx playwright install chromium` — install the browser for local end-to-end tests
- `npm run test:e2e` — run browser tests against the production build (requires `npm run build` and Playwright Chromium)

## Architecture

- `src/App.tsx` — compose the import, queue, and conversion settings interface
- `src/hooks/useImageQueue.ts` — inspect imported files and own queue item and preview URL lifecycle
- `src/hooks/useConversion.ts` — batch conversion orchestration, progress, cancellation, retry, and downloads
- `src/components/` — upload zone, image queue, conversion settings, progress, download panel, and shared icons
- `src/converter.ts` — input detection, SVG safety checks, raster processing, SVG wrapping, and ZIP writing
- `src/animation.ts` — GIF, APNG, and animated WebP metadata, frame decode/encode, and safety limits
- `src/heic.ts` — lazy local HEIC/HEIF decode and PNG preview generation
- `src/bmp.ts` — bounded decoding of common Windows BMP variants
- `src/batch.ts` — bounded batch scheduling and cancellation behavior
- `src/converter.worker.ts` and `src/workerConversion.ts` — background raster/animation conversion and worker routing
- `src/clipboard.ts` — image-only clipboard extraction and local `File` creation
- `src/style.css` — responsive styling
- `src/converter.test.ts` — converter utility tests
- `src/animation.test.ts` — animation metadata and resource-limit tests
- `src/clipboard.test.ts` — clipboard image filtering and file naming tests
- `src/batch.test.ts` — batch completion and cancellation tests
- `src/workerConversion.test.ts` — worker routing and main-thread fallback tests

Keep conversion and file-format logic in `converter.ts` or focused modules rather than embedding it in UI components.

## Product and privacy constraints

- Process images locally. Never add image uploads, remote processing, analytics, accounts, or image persistence.
- Do not add runtime network dependencies for core app behavior.
- Read clipboard contents only after a user action; image clipboard data stays local and text pastes must continue to work in editable fields.
- Detect formats from file contents where practical; do not claim a format is supported unless the processing path works.
- AVIF decoding and encoding depend on browser support. Report unavailable encoders instead of silently producing another format.
- Raster-to-SVG means embedding the original raster as a data URI; it is not vectorization.
- Treat SVG as untrusted input. Do not inject raw SVG into the application DOM or allow scripts, event handlers, or external resource loads.
- Support animation only for GIF, APNG, and WebP unless additional format handling is implemented and tested. Animated AVIF is detected but unsupported.
- Support still HEIC/HEIF input locally through libheif; do not claim support for HEIC output or image sequences.
- Require explicit first-frame confirmation when converting animations to still formats. Preserve frame timing and repeat count across animated outputs.
- Keep animated conversion within the 200-frame and 20-million decoded frame-pixel limits; do not decode unbounded animation data.
- Preserve transparency when the output format supports it. JPEG requires an explicit background color.
- Revoke generated object URLs when their queue items are removed or cleared.

## Quality expectations

- Keep batch failures isolated to individual files and provide actionable user-facing errors.
- Avoid excessive memory use; retain bounded conversion concurrency and sensible file and pixel limits.
- Maintain keyboard accessibility, visible focus states, and responsive layouts.
- Update `README.md` when supported formats, limitations, setup, or behavior changes.
- Add tests for important conversion, validation, sizing, naming, and batch behavior when changing those areas. Run `npm run build` and `npm test` before considering changes complete.
