import { Icon } from './Icon';

export function DownloadPanel({ doneCount, onDownloadZip, notice }: { doneCount: number; onDownloadZip: () => void; notice: string }) {
  return <>
    {doneCount > 0 && <button className="zip-button" onClick={onDownloadZip}><Icon name="download" /> Download all as ZIP <span>{doneCount} files</span></button>}
    {notice && <div className="error-text zip-error">{notice}</div>}
  </>;
}
