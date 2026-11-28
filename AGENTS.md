# PixConverter Agent Guide

## Project

PixConverter is a static, local-first image conversion utility built with React, TypeScript, and Vite. The browser performs all file inspection, conversion, and downloads. There is no backend.

## Commands

- `npm install` — install dependencies
- `npm run dev` — run the development server
- `npm run build` — type-check and create the production build
- `npm test` — run Vitest tests

## Architecture

- `src/App.tsx` — import UI, queue state, settings, batch orchestration, and downloads
- `src/converter.ts` — input detection, SVG safety checks, raster processing, SVG wrapping, and ZIP writing
- `src/style.css` — responsive styling
- `src/converter.test.ts` — converter utility tests

Keep conversion and file-format logic in `converter.ts` or focused modules rather than embedding it in UI components.

## Product and privacy constraints

- Process images locally. Never add image uploads, remote processing, analytics, accounts, or image persistence.
- Do not add runtime network dependencies for core app behavior.
- Detect formats from file contents where practical; do not claim a format is supported unless the processing path works.
- AVIF decoding and encoding depend on browser support. Report unavailable encoders instead of silently producing another format.
- Raster-to-SVG means embedding the original raster as a data URI; it is not vectorization.
- Treat SVG as untrusted input. Do not inject raw SVG into the application DOM or allow scripts, event handlers, or external resource loads.
- Keep animated formats, TIFF, BMP, and HEIC/HEIF unsupported until their handling is implemented and verified.
- Preserve transparency when the output format supports it. JPEG requires an explicit background color.
- Revoke generated object URLs when their queue items are removed or cleared.

## Quality expectations

- Keep batch failures isolated to individual files and provide actionable user-facing errors.
- Avoid excessive memory use; retain bounded conversion concurrency and sensible file and pixel limits.
- Maintain keyboard accessibility, visible focus states, and responsive layouts.
- Update `README.md` when supported formats, limitations, setup, or behavior changes.
- Add tests for important conversion, validation, sizing, naming, and batch behavior when changing those areas. Run `npm run build` and `npm test` before considering changes complete.
