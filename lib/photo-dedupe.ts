/** Normalize photo URL for deduping local file vs Cloudinary cloud_url of the same asset. */
export function normalizePhotoKey(url: string): string {
  const trimmed = url.trim();
  if (!trimmed) return '';

  if (trimmed.startsWith('file://')) {
    const name = trimmed.split('/').pop() ?? trimmed;
    return `file:${name}`;
  }

  try {
    const parsed = new URL(trimmed);
    const path = parsed.pathname.replace(/\/v\d+\//, '/');
    return `${parsed.hostname}${path}`;
  } catch {
    return trimmed;
  }
}

export function dedupePhotoUrls(urls: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];

  for (const url of urls) {
    if (!url) continue;
    const key = normalizePhotoKey(url);
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(url);
  }

  return result;
}
