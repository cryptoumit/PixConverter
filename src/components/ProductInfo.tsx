export function ProductInfo() {
  return <section className="product-info" aria-label="About PixConverter">
    <div id="formats">
      <h2>Supported formats</h2>
      <p><strong>Import</strong> PNG, APNG, JPEG, WebP, GIF, BMP, still HEIC / HEIF, safe SVG, and AVIF where browser decoding is available.</p>
      <p><strong>Export</strong> PNG, APNG, JPEG, WebP, GIF, SVG, and AVIF where browser encoding is available.</p>
      <p className="format-limit">BMP and still HEIC / HEIF are input only. Animated AVIF and HEIF sequences are unsupported. AVIF support varies by browser; GIF output has a 256-color palette. Raster-to-SVG embeds the image rather than vectorizing it.</p>
    </div>
    <div>
      <h2>How it works</h2>
      <p>Add images, choose an output format and optional size, then convert. Download files individually or as a ZIP.</p>
    </div>
    <div>
      <h2>Privacy</h2>
      <p>File inspection and conversion happen in your browser. Your images are not sent to a server.</p>
    </div>
  </section>;
}
