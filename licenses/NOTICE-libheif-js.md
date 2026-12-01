# libheif-js notice

PixConverter uses the unmodified `libheif-js` 1.23.5 browser decoder, including its WebAssembly library, under GNU LGPL version 3. It is loaded on demand as separate JavaScript and WebAssembly assets. The Vite build emits distinct files for these assets so a compatible replacement decoder can be supplied at those asset URLs.

- Project and corresponding source: https://github.com/catdad-experiments/libheif-js/tree/v1.23.5
- Package: https://www.npmjs.com/package/libheif-js/v/1.23.5
- Included license text: [`LGPL-3.0-libheif-js.txt`](LGPL-3.0-libheif-js.txt)

The upstream repository contains the Emscripten distribution and build scripts for the library. PixConverter application source is available in this repository; rebuild it after changing the `libheif-js` dependency or replacing the codec assets.
