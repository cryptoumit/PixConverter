const extensionForType: Record<string, string> = {
  'image/apng': 'apng',
  'image/avif': 'avif',
  'image/gif': 'gif',
  'image/heic': 'heic',
  'image/heif': 'heif',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/svg+xml': 'svg',
  'image/webp': 'webp',
};

export function clipboardBlobToFile(blob: Blob, index: number, fallbackType = '') {
  const type = (blob.type || fallbackType).toLowerCase().split(';')[0].trim();
  if (!type.startsWith('image/')) return null;
  const extension = extensionForType[type] || type.slice('image/'.length).replace(/[^a-z0-9]+/g, '') || 'img';
  return new File([blob], `clipboard-image-${index}.${extension}`, { type });
}

export function filesFromPaste(data: DataTransfer | null) {
  if (!data) return [];
  const files: File[] = [];
  for (const [index, item] of Array.from(data.items).entries()) {
    if (!item.type.startsWith('image/')) continue;
    const blob = item.getAsFile();
    if (!blob) continue;
    const file = clipboardBlobToFile(blob, index + 1, item.type);
    if (file) files.push(file);
  }
  return files;
}
