import type { RefObject } from 'react';
import type { Format } from '../converter';
import type { QueueItem } from '../queueTypes';
import { Icon } from './Icon';

const size = (bytes: number) => bytes < 1024 ? `${bytes} B` : bytes < 1048576 ? `${(bytes / 1024).toFixed(1)} KB` : `${(bytes / 1048576).toFixed(2)} MB`;
const formatName = (format: string) => format === 'SVG' ? 'VECTOR SVG' : format === 'JPEG' ? 'JPG' : format;

function QueueRow({ item, target, onRemove, onDownload, busy }: { item: QueueItem; target: Format; onRemove: (id: string) => void; onDownload: (item: QueueItem) => void; busy: boolean }) {
  const savedPercent = item.result && item.file.size
    ? Math.round((1 - item.result.size / item.file.size) * 100)
    : 0;
  const metadata = item.status === 'done' && item.result
      ? `${size(item.file.size)} → ${size(item.result.size)} · ${formatName(target)} · ${item.outW} × ${item.outH}`
    : item.info
      ? `${formatName(item.info.format)}${item.info.animated && item.info.animation ? ` · ${item.info.animation.frameCount} frames` : ''} · ${item.info.width} × ${item.info.height} · ${size(item.file.size)}`
      : size(item.file.size);
  const statusLabel = item.status === 'ready' ? 'Ready'
    : item.status === 'working' ? 'Converting'
      : item.status === 'done' ? 'Done'
        : item.status === 'error' ? 'Needs attention'
          : item.status === 'checking' ? 'Checking'
            : 'Cancelled';

  return <article className="file-row">
    <div className="thumb">{item.info ? <img src={item.info.preview} alt="" /> : <Icon name="image" />}</div>
    <div className="file-main"><div className="file-name" title={item.file.name}>{item.file.name}</div><div className="file-meta">{metadata}{item.status === 'done' && item.result && <span className={savedPercent >= 0 ? 'saving' : 'growing'}> · {savedPercent >= 0 ? `${savedPercent}% smaller` : `${Math.abs(savedPercent)}% larger`}</span>}</div><div className={`status ${item.status}`}><span />{statusLabel}</div>{item.error && <div className="error-text">{item.error}</div>}</div>
    <div className="file-actions">{item.status === 'done' && item.result && <button className="icon-button" aria-label={`Download ${item.outName}`} onClick={() => onDownload(item)}><Icon name="download" /></button>}<button className="icon-button remove" aria-label={`Remove ${item.file.name}`} disabled={busy} onClick={() => onRemove(item.id)}><Icon name="x" /></button></div>
  </article>;
}

type Props = {
  items: QueueItem[];
  target: Format;
  busy: boolean;
  pickerRef: RefObject<HTMLInputElement>;
  onRemove: (id: string) => void;
  onDownload: (item: QueueItem) => void;
  onClear: () => void;
};

export function ImageQueue({ items, target, busy, pickerRef, onRemove, onDownload, onClear }: Props) {
  return <section className="queue-panel">
    <div className="section-head"><div><span className="eyebrow">YOUR WORKSPACE</span><h2>Image queue <span className="count">{items.length}</span></h2></div>{items.length > 0 && <button className="clear-button" disabled={busy} onClick={onClear}>Clear all</button>}</div>
    {items.length === 0
      ? <div className="empty-state"><b>No images added</b><p>Choose images above or drag them into the upload area.</p></div>
      : <div className="file-list">{items.map(item => <QueueRow key={item.id} item={item} target={target} onRemove={onRemove} onDownload={onDownload} busy={busy} />)}</div>}
    {items.length > 0 && <button className="add-more" onClick={() => pickerRef.current?.click()}><Icon name="plus" /> Add more images</button>}
  </section>;
}
