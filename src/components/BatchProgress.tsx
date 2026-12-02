export type BatchProgressState = { processed: number; total: number; cancelled: boolean };

export function BatchProgress({ progress, busy, cancelling }: { progress: BatchProgressState | null; busy: boolean; cancelling: boolean }) {
  if (!progress) return null;
  return <div className="batch-progress" role="status" aria-live="polite"><div><span>{busy ? cancelling ? 'Cancelling conversion…' : 'Converting files…' : progress.cancelled ? 'Conversion cancelled' : 'Conversion complete'}</span><span>{progress.processed} / {progress.total}</span></div><progress max={progress.total} value={progress.processed} aria-label="Files processed" /></div>;
}
