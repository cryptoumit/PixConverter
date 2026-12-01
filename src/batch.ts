export async function runBatch<T>(
  items: T[],
  concurrency: number,
  signal: AbortSignal,
  run: (item: T) => Promise<void>,
  onSkipped: (items: T[]) => void,
) {
  let next = 0;
  const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (!signal.aborted && next < items.length) {
      const item = items[next++];
      await run(item);
    }
  });
  await Promise.all(workers);
  const skipped = items.slice(next);
  if (signal.aborted && skipped.length) onSkipped(skipped);
}
