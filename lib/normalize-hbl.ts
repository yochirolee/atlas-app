/** Normalize route param / scan input to a consistent HBL lookup key. */
export function normalizeTrackingHbl(hbl: string | string[] | undefined | null): string {
  const raw = Array.isArray(hbl) ? hbl[0] : hbl;
  if (!raw) return '';
  try {
    return decodeURIComponent(raw).trim();
  } catch {
    return raw.trim();
  }
}
