/**
 * Shared timestamp in milliseconds for comparing focus and heartbeats across windows.
 * performance.now() alone is relative to each window's own time origin.
 */
export function getSyncTimestamp(): number {
  return performance.timeOrigin + performance.now();
}
