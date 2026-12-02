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
  const individualPath = await individual.path();
  expect(individualPath).not.toBeNull();
  const individualBytes = await readFile(individualPath!);
  expect(individualBytes.subarray(0, 4).toString('ascii')).toBe('RIFF');
  expect(individualBytes.subarray(8, 12).toString('ascii')).toBe('WEBP');

  const zipDownload = page.waitForEvent('download');
  await page.getByRole('button', { name: /Download all as ZIP/ }).click();
  const archive = await zipDownload;
  expect(archive.suggestedFilename()).toBe('pixconverter-images.zip');
  const zipBytes = await readFile(await archive.path()!);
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
