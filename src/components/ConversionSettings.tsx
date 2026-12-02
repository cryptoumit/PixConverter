import type { Format } from '../converter';
import type { QueueItem } from '../queueTypes';
import type { BatchProgressState } from './BatchProgress';
import { BatchProgress } from './BatchProgress';
import { DownloadPanel } from './DownloadPanel';
import { Icon } from './Icon';

const formats: Exclude<Format, 'HEIC' | 'BMP'>[] = ['PNG', 'APNG', 'JPEG', 'WEBP', 'GIF', 'AVIF', 'SVG'];
const formatLabel = (format: Format) => format === 'JPEG' ? 'JPG' : format;

export type SettingsValues = {
  target: Format;
  quality: number;
  width: string;
  height: string;
  keep: boolean;
  upscale: boolean;
  background: string;
  firstFrameOnly: boolean;
};

export type SettingsActions = {
  setTarget: (value: Format) => void;
  setQuality: (value: number) => void;
  setWidth: (value: string) => void;
  setHeight: (value: string) => void;
  setKeep: (value: boolean) => void;
  setUpscale: (value: boolean) => void;
  setBackground: (value: string) => void;
  setFirstFrameOnly: (value: boolean) => void;
};

type Props = {
  items: QueueItem[];
  values: SettingsValues;
  actions: SettingsActions;
  busy: boolean;
  cancelling: boolean;
  progress: BatchProgressState | null;
  eligibleCount: number;
  doneCount: number;
  notice: string;
  onConvert: () => void;
  onCancel: () => void;
  onDownloadZip: () => void;
};

export function ConversionSettings({ items, values, actions, busy, cancelling, progress, eligibleCount, doneCount, notice, onConvert, onCancel, onDownloadZip }: Props) {
  const animationTargets = ['GIF', 'APNG', 'WEBP'].includes(values.target);
  const needsFirstFrame = items.some(item => item.info?.animated) && !animationTargets;
  const hasRetry = items.some(item => item.status === 'error' && !!item.info && !item.result);
  const ratio = (value: string, dimension: 'width' | 'height') => {
    const number = value.replace(/\D/g, '');
    const info = items[0]?.info;
    if (!values.keep || !info) {
      (dimension === 'width' ? actions.setWidth : actions.setHeight)(number);
      return;
    }
    if (dimension === 'width') {
      actions.setWidth(number);
      actions.setHeight(number ? String(Math.round(Number(number) * info.height / info.width)) : '');
    } else {
      actions.setHeight(number);
      actions.setWidth(number ? String(Math.round(Number(number) * info.width / info.height)) : '');
    }
  };

  return <aside className="settings-panel">
    <div className="section-head"><div><span className="eyebrow">MAKE IT YOURS</span><h2>Conversion settings</h2></div><span className="settings-mark"><Icon name="spark" /></span></div>
    <label className="field-label" htmlFor="format">Output format</label><div className="select-wrap"><select id="format" value={values.target} onChange={event => { actions.setTarget(event.target.value as Format); actions.setFirstFrameOnly(false); }}>{formats.map(format => <option key={format} value={format}>{formatLabel(format)}{format === 'AVIF' ? ' · browser support varies' : ''}</option>)}</select><span>⌄</span></div>
    {values.target === 'SVG' && items.some(item => item.info && item.info.format !== 'SVG') && <div className="info-note"><span>i</span><p>SVG output embeds your original image inside an SVG container. It does not convert the image into editable vector paths.</p></div>}
    {items.some(item => item.info?.unsupportedAnimation) && <div className="info-note warning"><span>!</span><p>Animated AVIF cannot currently be decoded for conversion. Still AVIF images remain supported where your browser can decode them.</p></div>}
    {needsFirstFrame && <div className="info-note warning"><span>!</span><p>{values.target} is a still-image format. Animated inputs will be reduced to their first frame.</p><label className="frame-confirm"><input type="checkbox" checked={values.firstFrameOnly} onChange={event => actions.setFirstFrameOnly(event.target.checked)} /> Convert first frame only</label></div>}
    {animationTargets && items.some(item => item.info?.animated) && <div className="info-note"><span>↻</span><p>Animation frames and timing will be kept. Animated GIF output uses a 256-color palette; WebP and APNG preserve full color.</p></div>}
    {['JPEG', 'WEBP', 'AVIF'].includes(values.target) && <div className="setting-block"><div className="range-title"><label className="field-label" htmlFor="quality">Quality</label><span className="quality-value">{values.quality}<small>%</small></span></div><input id="quality" className="range" type="range" min="10" max="100" value={values.quality} onChange={event => actions.setQuality(Number(event.target.value))} /><div className="range-captions"><span>Smaller file</span><span>Better quality</span></div></div>}
    <div className="divider" /><div className="settings-subhead"><div><span className="field-label">Resize images</span><small>Optional · leave blank to keep original</small></div><span className="resize-icon">↔</span></div>
    <div className="dimensions"><label><span>Width</span><div className="dimension-input"><input aria-label="Output width" inputMode="numeric" placeholder="—" value={values.width} onChange={event => ratio(event.target.value, 'width')} /><small>px</small></div></label><span className="dimension-x">×</span><label><span>Height</span><div className="dimension-input"><input aria-label="Output height" inputMode="numeric" placeholder="—" value={values.height} onChange={event => ratio(event.target.value, 'height')} /><small>px</small></div></label></div>
    <label className="check-row"><input type="checkbox" checked={values.keep} onChange={event => actions.setKeep(event.target.checked)} /><span className="custom-check" /><span>Keep aspect ratio</span></label><label className="check-row"><input type="checkbox" checked={values.upscale} onChange={event => actions.setUpscale(event.target.checked)} /><span className="custom-check" /><span>Allow upscaling</span></label>
    {values.target === 'JPEG' && <div className="background-row"><label className="field-label" htmlFor="background">JPEG background</label><div><input type="color" id="background" value={values.background} onChange={event => actions.setBackground(event.target.value)} /><span>{values.background.toUpperCase()}</span></div></div>}
    {busy ? <button className="cancel-button" disabled={cancelling} onClick={onCancel}>{cancelling ? <><span className="spinner" /> Cancelling…</> : <><Icon name="stop" /> Cancel conversion</>}</button> : <button className="convert-button" disabled={needsFirstFrame && !values.firstFrameOnly || eligibleCount === 0} onClick={onConvert}><Icon name="spark" /> {hasRetry ? 'Convert / retry' : 'Convert'} {eligibleCount} {eligibleCount === 1 ? 'image' : 'images'} <span className="button-arrow">→</span></button>}
    <BatchProgress progress={progress} busy={busy} cancelling={cancelling} />
    <DownloadPanel doneCount={doneCount} onDownloadZip={onDownloadZip} notice={notice} />
    <div className="privacy-note"><Icon name="shield" /><p><b>Private by default.</b> Your images are processed in your browser and never uploaded.</p></div>
  </aside>;
}
