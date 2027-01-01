import type { SnapshotDiff, SocialSnapshot } from './types.js';

export function diffSnapshots(prev: SocialSnapshot | undefined, next: SocialSnapshot): SnapshotDiff {
  if (!prev) {
    return { added: [...next.items], removed: [], unchangedCount: 0 };
  }
  const prevMap = new Map(prev.items.map((item) => [item.id, item]));
  const nextMap = new Map(next.items.map((item) => [item.id, item]));

  const added: SnapshotDiff['added'] = [];
  const removed: SnapshotDiff['removed'] = [];
  let unchangedCount = 0;

  for (const item of next.items) {
    if (prevMap.has(item.id)) unchangedCount++;
    else added.push(item);
  }
  for (const item of prev.items) {
    if (!nextMap.has(item.id)) removed.push(item);
  }
  return { added, removed, unchangedCount };
}
