/**
 * Tracking HBLs look like: SERVICE_CODE + body
 * e.g. CTE260200000V02 (default), AEX2301J1730644 (air).
 * Order numbers are usually numeric-only — they must NOT match this.
 *
 * Add known prefixes only if you need stricter filtering; leaving the
 * regex open (2–4 letters) covers new services without code changes.
 */
const TRACKING_HBL_PATTERN = /^[A-Z]{2,4}[A-Z0-9]{6,}$/;

/** Optional allowlist. Empty = any 2–4 letter service code is accepted. */
export const KNOWN_TRACKING_PREFIXES: readonly string[] = [
  "CTE",
  "AEX",
  // add more service codes here as needed
];

/** Reject dev URLs, deep links, and other non-tracking barcodes. */
export function isValidScannedHbl(raw: string | null | undefined): boolean {
   const hbl = (raw ?? "").trim();
   if (hbl.length < 4 || hbl.length > 48) return false;
   if (/^[a-z][a-z0-9+.-]*:\/\//i.test(hbl)) return false;
   if (/\s/.test(hbl)) return false;
   return true;
}

/**
 * True when the scan looks like a parcel HBL (letter service prefix + body),
 * not an order number or free-form text.
 */
export function looksLikeTrackingHbl(raw: string | null | undefined): boolean {
   const hbl = (raw ?? "").trim().toUpperCase();
   if (!isValidScannedHbl(hbl)) return false;
   if (!TRACKING_HBL_PATTERN.test(hbl)) return false;

   // If an allowlist is configured, enforce it; otherwise accept any letter prefix.
   if (KNOWN_TRACKING_PREFIXES.length === 0) return true;
   return KNOWN_TRACKING_PREFIXES.some((prefix) => hbl.startsWith(prefix.toUpperCase()));
}

export function invalidScannedHblMessage(raw: string): string {
   const hbl = raw.trim();
   if (/^[a-z][a-z0-9+.-]*:\/\//i.test(hbl)) {
      return "Not a package barcode (URL detected)";
   }
   if (hbl.length < 4) return "Barcode too short";
   if (hbl.length > 48) return "Barcode too long";
   if (!looksLikeTrackingHbl(hbl)) return "Invalid tracking format";
   return "Invalid barcode";
}
