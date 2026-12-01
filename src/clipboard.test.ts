import { describe, expect, it } from 'vitest';
import { clipboardBlobToFile, filesFromPaste } from './clipboard';

describe('clipboard image import', () => {
  it('creates a named local file with a format-appropriate extension', () => {
    const file = clipboardBlobToFile(new Blob(['pixels'], { type: 'image/jpeg' }), 2);
    expect(file?.name).toBe('clipboard-image-2.jpg');
    expect(file?.type).toBe('image/jpeg');
  });

  it('ignores non-image clipboard entries and imports image entries', () => {
    const image = new File(['pixels'], 'copied.png', { type: 'image/png' });
    const data = {
      items: [
        { type: 'text/plain', getAsFile: () => null },
        { type: 'image/png', getAsFile: () => image },
      ],
    } as unknown as DataTransfer;
    const files = filesFromPaste(data);
    expect(files).toHaveLength(1);
    expect(files[0].name).toBe('clipboard-image-2.png');
    expect(files[0].type).toBe('image/png');
  });

  it('returns no files for text-only or missing clipboard data', () => {
    expect(filesFromPaste(null)).toEqual([]);
    expect(filesFromPaste({ items: [{ type: 'text/plain', getAsFile: () => null }] } as unknown as DataTransfer)).toEqual([]);
  });
});
