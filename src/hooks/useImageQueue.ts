import { useCallback, useEffect, useRef, useState } from 'react';
import { inspect } from '../converter';
import type { QueueItem, QueueUpdater } from '../queueTypes';

const uid = () => Math.random().toString(36).slice(2, 10);

export function useImageQueue() {
  const [items, setItems] = useState<QueueItem[]>([]);
  const itemsRef = useRef<QueueItem[]>([]);
  const previewUrls = useRef(new Set<string>());
  const mounted = useRef(false);

  const updateItems = useCallback((update: QueueUpdater) => {
    const next = update(itemsRef.current);
    itemsRef.current = next;
    setItems(next);
  }, []);

  const releasePreview = useCallback((url: string) => {
    if (!previewUrls.current.delete(url)) return;
    URL.revokeObjectURL(url);
  }, []);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      for (const url of previewUrls.current) URL.revokeObjectURL(url);
      previewUrls.current.clear();
    };
  }, []);

  const addFiles = useCallback(async (files: FileList | File[]) => {
    const fresh = Array.from(files).map(file => ({ id: uid(), file, status: 'checking' as const }));
    updateItems(current => [...current, ...fresh]);

    for (const entry of fresh) {
      try {
        const info = await inspect(entry.file);
        if (!mounted.current || !itemsRef.current.some(item => item.id === entry.id)) {
          URL.revokeObjectURL(info.preview);
          continue;
        }
        previewUrls.current.add(info.preview);
        updateItems(current => current.map(item => item.id === entry.id ? { ...item, info, status: 'ready' } : item));
      } catch (error) {
        if (!mounted.current) continue;
        updateItems(current => current.map(item => item.id === entry.id
          ? { ...item, status: 'error', error: error instanceof Error ? error.message : 'Could not read image.' }
          : item));
      }
    }
  }, [updateItems]);

  const removeItem = useCallback((id: string) => {
    const item = itemsRef.current.find(current => current.id === id);
    if (item?.info) releasePreview(item.info.preview);
    updateItems(current => current.filter(current => current.id !== id));
  }, [releasePreview, updateItems]);

  const clearItems = useCallback(() => {
    for (const url of previewUrls.current) URL.revokeObjectURL(url);
    previewUrls.current.clear();
    updateItems(() => []);
  }, [updateItems]);

  return { items, updateItems, addFiles, removeItem, clearItems };
}
