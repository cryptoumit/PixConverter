import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';

async function makePng(page: import('@playwright/test').Page) {
  const dataUrl = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 3;
    canvas.height = 2;
    const context = canvas.getContext('2d')!;
    context.fillStyle = '#d24a66';
    context.fillRect(0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/png');
  });
  return Buffer.from(dataUrl.split(',')[1], 'base64');
}

async function makeAlphaPng(page: import('@playwright/test').Page, transparent = false) {
  const dataUrl = await page.evaluate((empty) => {
    const canvas = document.createElement('canvas');
    canvas.width = empty ? 8 : 2;
    canvas.height = empty ? 8 : 1;
    const context = canvas.getContext('2d')!;
    if (!empty) {
      context.fillStyle = '#22aa55';
      context.fillRect(1, 0, 1, 1);
    }
    return canvas.toDataURL('image/png');
  }, transparent);
  return Buffer.from(dataUrl.split(',')[1], 'base64');
}

function svgFile(name: string, marker: string) {
  return {
    name,
    mimeType: 'image/svg+xml',
    buffer: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="3" height="2"><!--${marker}--><rect width="3" height="2" fill="#d24a66"/></svg>`),
  };
}

async function installSvgDecodeBehavior(page: import('@playwright/test').Page, behavior: 'fail-once' | 'fail-marked') {
  await page.addInitScript((mode) => {
    const nativeDecode = HTMLImageElement.prototype.decode;
    const attempts = new Map<string, number>();
    HTMLImageElement.prototype.decode = async function () {
      const source = await fetch(this.src).then(response => response.text()).catch(() => '');
      const failOnce = mode === 'fail-once' && source.includes('RETRY_ONCE');
      const failMarked = mode === 'fail-marked' && source.includes('ALWAYS_FAIL');
      if (failMarked) throw new Error('Simulated SVG decode failure');
      if (failOnce) {
        const count = (attempts.get(source) ?? 0) + 1;
        attempts.set(source, count);
        if (count === 1) throw new Error('Simulated transient SVG decode failure');
      }
      return nativeDecode.call(this);
    };
  }, behavior);
}

function readStoredZipEntries(zip: Buffer) {
  const entries = new Map<string, Buffer>();
  let offset = 0;
  while (offset + 30 <= zip.length && zip.readUInt32LE(offset) === 0x04034b50) {
    const size = zip.readUInt32LE(offset + 18);
    const nameLength = zip.readUInt16LE(offset + 26);
    const extraLength = zip.readUInt16LE(offset + 28);
    const dataStart = offset + 30 + nameLength + extraLength;
    const name = zip.toString('utf8', offset + 30, offset + 30 + nameLength);
    entries.set(name, zip.subarray(dataStart, dataStart + size));
    offset = dataStart + size;
  }
  return entries;
}

async function downloadBytes(download: import('@playwright/test').Download) {
  const path = await download.path();
  expect(path).not.toBeNull();
  return readFile(path!);
}

async function readPixels(page: import('@playwright/test').Page, bytes: Buffer, mime: string) {
  return page.evaluate(async ({ base64, type }) => {
    const blob = await fetch(`data:${type};base64,${base64}`).then(response => response.blob());
    const bitmap = await createImageBitmap(blob);
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const context = canvas.getContext('2d')!;
    context.drawImage(bitmap, 0, 0);
    bitmap.close();
    return Array.from(context.getImageData(0, 0, canvas.width, canvas.height).data);
  }, { base64: bytes.toString('base64'), type: mime });
}

async function contrastRatio(page: import('@playwright/test').Page, textSelector: string, surfaceSelector: string) {
  return page.evaluate(({ textSelector, surfaceSelector }) => {
    const luminance = (color: string) => {
      const channels = color.match(/[\d.]+/g)!.slice(0, 3).map(Number).map(value => value / 255).map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
      return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
    };
    const foreground = getComputedStyle(document.querySelector(textSelector)!).color;
    const background = getComputedStyle(document.querySelector(surfaceSelector)!).backgroundColor;
    const values = [luminance(foreground), luminance(background)].sort((a, b) => b - a);
    return { ratio: (values[0] + 0.05) / (values[1] + 0.05), foreground, background };
  }, { textSelector, surfaceSelector });
}

test('imports PNGs, converts through the worker, and downloads individual and ZIP results', async ({ page }) => {
  await page.addInitScript(() => {
    const NativeWorker = window.Worker;
    (window as Window & { __conversionWorkers?: string[] }).__conversionWorkers = [];
    window.Worker = class extends NativeWorker {
      constructor(scriptURL: string | URL, options?: WorkerOptions) {
        (window as Window & { __conversionWorkers: string[] }).__conversionWorkers.push(String(scriptURL));
        super(scriptURL, options);
      }
    };
  });

  await page.goto('./');
  const png = await makePng(page);
  await page.locator('input[type="file"]').setInputFiles([
    { name: 'photo.png', mimeType: 'image/png', buffer: png },
    { name: 'photo-copy.png', mimeType: 'image/png', buffer: png },
  ]);

  await expect(page.getByText('photo.png', { exact: true })).toBeVisible();
  await expect(page.getByText('photo-copy.png', { exact: true })).toBeVisible();
  await expect(page.locator('.status.ready')).toHaveCount(2);

  await page.getByRole('button', { name: 'Convert 2 images' }).click();
  await expect(page.locator('.status.done')).toHaveCount(2, { timeout: 15_000 });
  await expect(page.getByRole('status')).toContainText('Conversion complete');
  expect(await page.evaluate(() => (window as Window & { __conversionWorkers?: string[] }).__conversionWorkers?.length)).toBeGreaterThan(0);

  const individualDownload = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download photo.webp' }).click();
  const individual = await individualDownload;
  expect(individual.suggestedFilename()).toBe('photo.webp');
  const individualBytes = await downloadBytes(individual);
  expect(individualBytes.subarray(0, 4).toString('ascii')).toBe('RIFF');
  expect(individualBytes.subarray(8, 12).toString('ascii')).toBe('WEBP');

  const zipDownload = page.waitForEvent('download');
  await page.getByRole('button', { name: /Download all as ZIP/ }).click();
  const archive = await zipDownload;
  expect(archive.suggestedFilename()).toBe('pixconverter-images.zip');
  const zipBytes = await downloadBytes(archive);
  expect(zipBytes.readUInt32LE(0)).toBe(0x04034b50);
  const files = readStoredZipEntries(zipBytes);
  expect([...files.keys()].sort()).toEqual(['photo-copy.webp', 'photo.webp']);
  for (const bytes of files.values()) {
    expect(bytes.subarray(0, 4).toString('ascii')).toBe('RIFF');
    expect(bytes.subarray(8, 12).toString('ascii')).toBe('WEBP');
  }
});

test('retries a transient conversion failure from the queue', async ({ page }) => {
  await installSvgDecodeBehavior(page, 'fail-once');
  await page.goto('./');
  await page.locator('input[type="file"]').setInputFiles(svgFile('retry.svg', 'RETRY_ONCE'));
  await expect(page.locator('.status.ready')).toHaveCount(1);

  await page.getByRole('button', { name: 'Convert 1 image' }).click();
  await expect(page.locator('.status.error')).toHaveCount(1);
  await expect(page.locator('.error-text').first()).toContainText('could not be rendered');
  await page.getByRole('button', { name: 'Convert / retry 1 image' }).click();
  await expect(page.locator('.status.done')).toHaveCount(1);
});

test('cancels active and queued conversions without reporting completed output', async ({ page }) => {
  await page.addInitScript(() => {
    const NativeWorker = window.Worker;
    (window as Window & { __delayedWorkerPosts?: number }).__delayedWorkerPosts = 0;
    window.Worker = class extends NativeWorker {
      postMessage(message: unknown) {
        (window as Window & { __delayedWorkerPosts: number }).__delayedWorkerPosts += 1;
        window.setTimeout(() => super.postMessage(message), 1_000);
      }
    };
  });
  await page.goto('./');
  const png = await makePng(page);
  await page.locator('input[type="file"]').setInputFiles([
    { name: 'first.png', mimeType: 'image/png', buffer: png },
    { name: 'second.png', mimeType: 'image/png', buffer: png },
    { name: 'queued.png', mimeType: 'image/png', buffer: png },
  ]);
  await expect(page.locator('.status.ready')).toHaveCount(3);

  await page.getByRole('button', { name: 'Convert 3 images' }).click();
  await page.waitForFunction(() => (window as Window & { __delayedWorkerPosts?: number }).__delayedWorkerPosts === 2);
  await page.getByRole('button', { name: 'Cancel conversion' }).click();
  await expect(page.getByRole('status')).toContainText('Conversion cancelled', { timeout: 10_000 });
  await expect(page.locator('.status.cancelled')).toHaveCount(3);
  await expect(page.locator('.status.done')).toHaveCount(0);
});

test('keeps a successful file when another file in the batch fails', async ({ page }) => {
  await installSvgDecodeBehavior(page, 'fail-marked');
  await page.goto('./');
  await page.locator('input[type="file"]').setInputFiles([
    svgFile('good.svg', 'OK'),
    svgFile('broken.svg', 'ALWAYS_FAIL'),
  ]);
  await expect(page.locator('.status.ready')).toHaveCount(2);

  await page.getByRole('button', { name: 'Convert 2 images' }).click();
  await expect(page.locator('.status.done')).toHaveCount(1);
  await expect(page.locator('.status.error')).toHaveCount(1);
  await expect(page.locator('.file-row').filter({ hasText: 'broken.svg' }).locator('.error-text')).toContainText('could not be rendered');
  await expect(page.getByRole('status')).toContainText('Conversion complete');
  await expect(page.getByRole('button', { name: /Download all as ZIP/ })).toContainText('1 files');
});

test('accepts safe SVG and rejects scripts, event handlers, and external references', async ({ page }) => {
  await page.addInitScript(() => {
    (window as Window & { __unsafeSvgRan?: boolean }).__unsafeSvgRan = false;
  });
  let externalRequests = 0;
  await page.route('https://invalid.example/**', async route => {
    externalRequests += 1;
    await route.abort();
  });
  await page.goto('./');
  await page.locator('input[type="file"]').setInputFiles([
    svgFile('safe.svg', 'SAFE'),
    { name: 'script.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="3" height="2"><script>window.__unsafeSvgRan=true</script></svg>') },
    { name: 'handler.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="3" height="2" onload="window.__unsafeSvgRan=true"/>') },
    { name: 'external.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="3" height="2"><image href="https://invalid.example/image.png" width="3" height="2"/></svg>') },
  ]);

  await expect(page.locator('.status.ready')).toHaveCount(1);
  await expect(page.locator('.status.error')).toHaveCount(3);
  await expect(page.locator('.file-row').filter({ hasText: 'script.svg' }).locator('.error-text')).toContainText('active or unsupported content');
  await expect(page.locator('.file-row').filter({ hasText: 'handler.svg' }).locator('.error-text')).toContainText('references scripts or external content');
  await expect(page.locator('.file-row').filter({ hasText: 'external.svg' }).locator('.error-text')).toContainText('references scripts or external content');
  expect(await page.evaluate(() => (window as Window & { __unsafeSvgRan?: boolean }).__unsafeSvgRan)).toBe(false);
  expect(externalRequests).toBe(0);
});

test('renames duplicate output filenames in the ZIP archive', async ({ page }) => {
  await page.goto('./');
  const png = await makePng(page);
  await page.locator('input[type="file"]').setInputFiles([
    { name: 'same.png', mimeType: 'image/png', buffer: png },
    { name: 'same.png', mimeType: 'image/png', buffer: png },
  ]);
  await expect(page.locator('.status.ready')).toHaveCount(2);

  await page.getByRole('button', { name: 'Convert 2 images' }).click();
  await expect(page.locator('.status.done')).toHaveCount(2);
  const zipDownload = page.waitForEvent('download');
  await page.getByRole('button', { name: /Download all as ZIP/ }).click();
  const entries = readStoredZipEntries(await downloadBytes(await zipDownload));
  const names = [...entries.keys()].sort();
  expect(names).toHaveLength(2);
  expect(names.filter(name => name === 'same.webp')).toHaveLength(1);
  expect(names.some(name => /^same-[a-z0-9]{4}\.webp$/.test(name))).toBe(true);
});

test('preserves PNG transparency and composites JPEG onto the selected background', async ({ page }) => {
  await page.goto('./');
  const alphaPng = await makeAlphaPng(page);
  await page.locator('input[type="file"]').setInputFiles({ name: 'alpha.png', mimeType: 'image/png', buffer: alphaPng });
  await expect(page.locator('.status.ready')).toHaveCount(1);
  await page.getByLabel('Output format').selectOption('PNG');
  await page.getByRole('button', { name: 'Convert 1 image' }).click();
  await expect(page.locator('.status.done')).toHaveCount(1);
  const pngDownload = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download alpha.png' }).click();
  const pngPixels = await readPixels(page, await downloadBytes(await pngDownload), 'image/png');
  expect(pngPixels[3]).toBe(0);
  expect(pngPixels[7]).toBe(255);

  await page.getByRole('button', { name: 'Clear all' }).click();
  const transparentPng = await makeAlphaPng(page, true);
  await page.locator('input[type="file"]').setInputFiles({ name: 'background.png', mimeType: 'image/png', buffer: transparentPng });
  await expect(page.locator('.status.ready')).toHaveCount(1);
  await page.getByLabel('Output format').selectOption('JPEG');
  await page.locator('#background').evaluate((element) => {
    const input = element as HTMLInputElement;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, '#ff0000');
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await page.getByRole('button', { name: 'Convert 1 image' }).click();
  await expect(page.locator('.status.done')).toHaveCount(1);
  const jpegDownload = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download background.jpg' }).click();
  const jpegPixels = await readPixels(page, await downloadBytes(await jpegDownload), 'image/jpeg');
  expect(jpegPixels[0]).toBeGreaterThan(240);
  expect(jpegPixels[1]).toBeLessThan(15);
  expect(jpegPixels[2]).toBeLessThan(15);
  expect(jpegPixels[3]).toBe(255);
});

test('revokes preview URLs when queue items are removed or cleared', async ({ page }) => {
  await page.addInitScript(() => {
    const nativeRevoke = URL.revokeObjectURL.bind(URL);
    (window as Window & { __revokedPreviews?: string[] }).__revokedPreviews = [];
    URL.revokeObjectURL = (url: string) => {
      (window as Window & { __revokedPreviews: string[] }).__revokedPreviews.push(url);
      nativeRevoke(url);
    };
  });
  await page.goto('./');
  const png = await makePng(page);
  await page.locator('input[type="file"]').setInputFiles({ name: 'remove.png', mimeType: 'image/png', buffer: png });
  await expect(page.locator('.status.ready')).toHaveCount(1);
  const removePreview = await page.locator('.file-row img').getAttribute('src');
  await page.getByRole('button', { name: 'Remove remove.png' }).click();
  expect(await page.evaluate(() => (window as Window & { __revokedPreviews?: string[] }).__revokedPreviews)).toContain(removePreview);

  await page.locator('input[type="file"]').setInputFiles({ name: 'clear.png', mimeType: 'image/png', buffer: png });
  await expect(page.locator('.status.ready')).toHaveCount(1);
  const clearPreview = await page.locator('.file-row img').getAttribute('src');
  await page.getByRole('button', { name: 'Clear all' }).click();
  expect(await page.evaluate(() => (window as Window & { __revokedPreviews?: string[] }).__revokedPreviews)).toContain(clearPreview);
});

test('switches between light and dark themes and remembers the selection', async ({ page }) => {
  await page.goto('./');
  await page.evaluate(() => localStorage.removeItem('pixconverter-theme'));
  await page.reload();
  const root = page.locator('html');
  const initialTheme = await root.getAttribute('data-theme');
  expect(initialTheme).toBe('dark');
  const darkLogoStyle = await page.locator('.brand-logo').evaluate(element => getComputedStyle(element));
  expect(darkLogoStyle.filter).toContain('logo-dark-tone-lift');
  expect(darkLogoStyle.backgroundColor).toBe('rgba(0, 0, 0, 0)');
  for (const [text, surface] of [['.intro p', 'html'], ['.empty-state p', '.queue-panel'], ['.dropzone small', '.dropzone']]) {
    const contrast = await contrastRatio(page, text, surface);
    expect(contrast.ratio, `${text} against ${surface} in ${initialTheme} mode: ${contrast.foreground} on ${contrast.background}`).toBeGreaterThanOrEqual(4.5);
  }
  const nextTheme = initialTheme === 'dark' ? 'light' : 'dark';
  const toggle = page.locator('.theme-toggle');
  await expect(toggle).toHaveAccessibleName(`Switch to ${nextTheme} mode`);

  await toggle.click();
  await expect(root).toHaveAttribute('data-theme', nextTheme);
  await expect(page.locator('.dropzone')).toHaveCSS('background-color', nextTheme === 'dark' ? 'rgb(16, 54, 37)' : 'rgb(255, 255, 255)');
  await expect(toggle).toHaveAttribute('aria-pressed', String(nextTheme === 'dark'));
  await expect(toggle).toHaveAccessibleName(`Switch to ${initialTheme} mode`);
  expect(await page.locator('meta[name="theme-color"]').getAttribute('content')).toBe(nextTheme === 'dark' ? '#092b1d' : '#f7f9f6');
  const pageBackground = await page.locator('html').evaluate(element => getComputedStyle(element).backgroundColor);
  expect(pageBackground).toBe(nextTheme === 'dark' ? 'rgb(9, 43, 29)' : 'rgb(247, 249, 246)');
  for (const [text, surface] of [['.intro p', 'html'], ['.empty-state p', '.queue-panel'], ['.dropzone small', '.dropzone']]) {
    const contrast = await contrastRatio(page, text, surface);
    expect(contrast.ratio, `${text} against ${surface} in ${nextTheme} mode: ${contrast.foreground} on ${contrast.background}`).toBeGreaterThanOrEqual(4.5);
  }

  await page.reload();
  await expect(root).toHaveAttribute('data-theme', nextTheme);
});

test('keeps the compact workspace responsive without horizontal overflow', async ({ page }) => {
  await page.goto('./');
  const png = await makePng(page);
  await page.locator('input[type="file"]').setInputFiles({ name: 'portrait-with-a-long-filename.png', mimeType: 'image/png', buffer: png });
  await expect(page.locator('.status.ready')).toHaveCount(1);
  for (const width of [1440, 1280, 1024, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    const columns = await page.locator('.workspace').evaluate(element => getComputedStyle(element).gridTemplateColumns);
    if (width <= 767) expect(columns.trim().split(/\s+/)).toHaveLength(1);
    else expect(columns.trim().split(/\s+/)).toHaveLength(2);
    await expect(page.getByRole('button', { name: /Choose images/ })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Paste Image from Clipboard' })).toBeVisible();
    await expect(page.locator('.file-name')).toBeVisible();
    await expect(page.locator('.status.ready')).toBeVisible();
    const rowBounds = await page.locator('.file-row').boundingBox();
    expect(rowBounds).not.toBeNull();
    expect(rowBounds!.x + rowBounds!.width).toBeLessThanOrEqual(width);
  }
});

test('uses the supplied logo in the header and as the browser tab icon', async ({ page, request }) => {
  await page.goto('./');
  const logo = page.getByRole('img', { name: 'PixConverter' });
  await expect(logo).toBeVisible();
  await expect.poll(() => logo.evaluate(element => (element as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  expect(new URL(await logo.getAttribute('src')!, page.url()).pathname).toContain('/pixconverter-logo.png');

  const faviconHref = await page.locator('link[rel="icon"]').getAttribute('href');
  expect(faviconHref).toBe('./pixconverter-logo.png');
  const faviconResponse = await request.get(new URL(faviconHref!, page.url()).toString());
  expect(faviconResponse.ok()).toBe(true);
  expect(faviconResponse.headers()['content-type']).toContain('image/png');

  const hero = page.locator('.hero-art img');
  await expect(hero).toBeVisible();
  await expect.poll(() => hero.evaluate(element => (element as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  expect(new URL(await hero.getAttribute('src')!, page.url()).pathname).toContain('/images/pixconverter-hero-dark.png');
  await page.locator('.theme-toggle').click();
  await expect.poll(() => hero.getAttribute('src')).toContain('/images/pixconverter-hero.png');
  await expect.poll(() => hero.evaluate(element => (element as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
});
