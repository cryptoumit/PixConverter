import { useRef, useState } from 'react';
import { convert, ext, zipStore, type Format } from '../converter';
import { runBatch } from '../batch';
import { convertInWorker, shouldUseConversionWorker } from '../workerConversion';
import type { QueueItem, QueueUpdater } from '../queueTypes';

type ConversionSettings = {
  target: Format;
  quality: number;
  width: string;
  height: string;
  keep: boolean;
  upscale: boolean;
  background: string;
};

type Progress = { processed: number; total: number; cancelled: boolean };

export function useConversion(items: QueueItem[], updateItems: (update: QueueUpdater) => void, settings: ConversionSettings, setNotice: (notice: string) => void) {
  const [busy, setBusy] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [progress, setProgress] = useState<Progress | null>(null);
  const cancelCurrent = useRef<(() => void) | null>(null);
  const done = items.filter(item => item.status === 'done' && item.result);

  const convertAll = async () => {
    setBusy(true);
    setCancelling(false);
    setNotice('');
    setProgress(null);
    const queue = items.filter(item => item.status === 'ready' || item.status === 'cancelled' || item.status === 'error' && !!item.info && !item.result);
    if (!queue.length) {
      setBusy(false);
      return;
    }

    const controller = new AbortController();
    const isAnimationBatch = settings.target === 'GIF' || settings.target === 'APNG' || queue.some(item => item.info?.animated);
    const workerCount = Math.min(isAnimationBatch ? 1 : 2, queue.length);
    let processed = 0;
    const settle = () => {
      processed++;
      setProgress({ processed, total: queue.length, cancelled: controller.signal.aborted });
    };
    cancelCurrent.current = () => {
      if (controller.signal.aborted) return;
      controller.abort();
      setCancelling(true);
    };
    setProgress({ processed: 0, total: queue.length, cancelled: false });

    await runBatch(queue, workerCount, controller.signal, async item => {
      if (!item.info) {
        settle();
        return;
      }
      updateItems(current => current.map(queueItem => queueItem.id === item.id ? { ...queueItem, status: 'working', error: undefined } : queueItem));
      try {
        const options = { quality: settings.quality, width: Number(settings.width) || 0, height: Number(settings.height) || 0, keep: settings.keep, upscale: settings.upscale, background: settings.background };
        const blob = shouldUseConversionWorker(item.info, settings.target)
          ? await convertInWorker(item.file, item.info, settings.target, options)
          : await convert(item.file, item.info, settings.target, options);
        if (controller.signal.aborted) {
          updateItems(current => current.map(queueItem => queueItem.id === item.id ? { ...queueItem, status: 'cancelled', error: undefined } : queueItem));
          settle();
          return;
        }
        const base = item.file.name.replace(/\.[^.]+$/, '');
        let outName = `${base}.${ext[settings.target]}`;
        let outW = item.info.width;
        let outH = item.info.height;
        if (settings.target !== 'SVG') {
          const scale = Math.min(Number(settings.width) ? Number(settings.width) / outW : Infinity, Number(settings.height) ? Number(settings.height) / outH : Infinity, settings.upscale ? Infinity : 1);
          if (Number.isFinite(scale) && scale > 0) {
            outW = Math.max(1, Math.round(outW * scale));
            outH = Math.max(1, Math.round(outH * scale));
          }
        }
        updateItems(current => {
          const used = new Set(current.filter(queueItem => queueItem.id !== item.id && queueItem.status === 'done').map(queueItem => queueItem.outName));
          if (used.has(outName)) outName = `${base}-${item.id.slice(0, 4)}.${ext[settings.target]}`;
          return current.map(queueItem => queueItem.id === item.id ? { ...queueItem, status: 'done', result: blob, outName, outW, outH } : queueItem);
        });
      } catch (error) {
        updateItems(current => current.map(queueItem => queueItem.id === item.id
          ? controller.signal.aborted
            ? { ...queueItem, status: 'cancelled', error: undefined }
            : { ...queueItem, status: 'error', error: error instanceof Error ? error.message : 'Conversion failed.' }
          : queueItem));
      }
      settle();
    }, skipped => {
      const skippedIds = new Set(skipped.map(item => item.id));
      updateItems(current => current.map(item => skippedIds.has(item.id) ? { ...item, status: 'cancelled', error: undefined } : item));
      processed += skipped.length;
      setProgress({ processed, total: queue.length, cancelled: true });
    });

    setProgress({ processed, total: queue.length, cancelled: controller.signal.aborted });
    cancelCurrent.current = null;
    setBusy(false);
    setCancelling(false);
  };

  const cancel = () => cancelCurrent.current?.();

  const download = (item: QueueItem) => {
    if (!item.result) return;
    const url = URL.createObjectURL(item.result);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = item.outName || 'converted';
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const downloadZip = async () => {
    try {
      const unique = new Map<string, number>();
      const files = done.map(item => {
        const name = item.outName || 'image';
        const count = (unique.get(name) || 0) + 1;
        unique.set(name, count);
        return { name: count === 1 ? name : name.replace(/(\.[^.]+)$/g, `-${count}$1`), blob: item.result! };
      });
      const blob = await zipStore(files);
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = 'pixconverter-images.zip';
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      setNotice('Could not create the ZIP archive. Download the files individually instead.');
    }
  };

  return { busy, cancelling, progress, done, convertAll, cancel, download, downloadZip };
}
