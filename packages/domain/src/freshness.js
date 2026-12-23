function toEpochMs(value, label) {
  const ms = value instanceof Date ? value.getTime() : Date.parse(value);
  if (!Number.isFinite(ms)) {
    throw new RangeError(`Invalid timestamp for ${label}: ${JSON.stringify(value)}`);
  }
  return ms;
}

export function isSnapshotStale({ cutoff, now, staleAfterSeconds }) {
  if (!Number.isFinite(staleAfterSeconds) || staleAfterSeconds < 0) {
    throw new RangeError(`Invalid staleAfterSeconds: ${staleAfterSeconds}`);
  }
  const cutoffMs = toEpochMs(cutoff, 'cutoff');
  const nowMs = toEpochMs(now, 'now');
  return nowMs - cutoffMs > staleAfterSeconds * 1000;
}
