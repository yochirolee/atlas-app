/** Reject dev URLs, deep links, and other non-tracking barcodes. */
export function isValidScannedHbl(raw: string | null | undefined): boolean {
  const hbl = (raw ?? '').trim();
  if (hbl.length < 4 || hbl.length > 48) return false;
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(hbl)) return false;
  if (/\s/.test(hbl)) return false;
  return true;
}

export function invalidScannedHblMessage(raw: string): string {
  const hbl = raw.trim();
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(hbl)) {
    return 'Not a package barcode (URL detected)';
  }
  if (hbl.length < 4) return 'Barcode too short';
  if (hbl.length > 48) return 'Barcode too long';
  return 'Invalid barcode';
}
