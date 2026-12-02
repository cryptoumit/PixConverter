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
