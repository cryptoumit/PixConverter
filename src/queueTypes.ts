import type { ImageInfo } from './converter';

export type QueueItem = {
  id: string;
  file: File;
  info?: ImageInfo;
  status: 'checking' | 'ready' | 'working' | 'done' | 'error' | 'cancelled';
  result?: Blob;
  error?: string;
  outName?: string;
  outW?: number;
  outH?: number;
};

export type QueueUpdater = (items: QueueItem[]) => QueueItem[];
