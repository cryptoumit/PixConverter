import { describe, expect, it } from 'vitest';
import { runBatch } from './batch';

describe('conversion batch runner', () => {
  it('runs all files when not cancelled', async () => {
    const seen: number[] = [];
    const controller = new AbortController();
    await runBatch([1, 2, 3], 2, controller.signal, async item => { seen.push(item); }, skipped => {
      throw new Error(`Unexpected skipped items: ${skipped}`);
    });
    expect(seen).toEqual([1, 2, 3]);
  });

  it('stops scheduling files after cancellation and reports the skipped queue', async () => {
    const seen: number[] = [];
    let releaseFirst!: () => void;
    const first = new Promise<void>(resolve => { releaseFirst = resolve; });
    const controller = new AbortController();
    let skipped: number[] = [];
    const run = runBatch([1, 2, 3], 1, controller.signal, async item => {
      seen.push(item);
      if (item === 1) await first;
    }, items => { skipped = items; });

    controller.abort();
    releaseFirst();
    await run;

    expect(seen).toEqual([1]);
    expect(skipped).toEqual([2, 3]);
  });
});
