import { StatusKey, getStatusConfig, normalizeStatusKey } from '../constants/status';
import { formatStoredTimestamp, parseStoredTimestamp } from './parse-timestamp';
import { dedupePhotoUrls } from './photo-dedupe';

export interface TrackingEventLike {
  location?: string | null;
  timestamp?: string;
  updatedAt?: string;
  created_at?: string;
  latitude?: string | number | null;
  longitude?: string | number | null;
  status?: string;
  statusCode?: string;
  statusName?: string;
  status_details?: string;
  statusDescription?: string;
  notes?: string | null;
  photos?: Array<string | { url?: string }>;
}

export function getEventTimestamp(event: TrackingEventLike): string {
  return event.timestamp || event.created_at || event.updatedAt || '';
}

const EVENT_STATUS_PRIORITY: Record<string, number> = {
  DELIVERED: 100,
  OUT_FOR_DELIVERY: 80,
  IN_TRANSIT: 70,
  CUSTOMS_INSPECTION: 60,
  CUSTOMS_HOLD: 55,
  PENDING_SYNC: 10,
  PENDING: 10,
};

function getEventStatusPriority(event: TrackingEventLike): number {
  const code = (event.status || event.statusCode || '').toUpperCase();
  return EVENT_STATUS_PRIORITY[code] ?? 50;
}

export function sortEventsNewestFirst(events: TrackingEventLike[] = []): TrackingEventLike[] {
  return [...events].sort((a, b) => {
    const timeA = parseStoredTimestamp(getEventTimestamp(a)).getTime();
    const timeB = parseStoredTimestamp(getEventTimestamp(b)).getTime();
    if (timeA !== timeB) return timeB - timeA;
    return getEventStatusPriority(b) - getEventStatusPriority(a);
  });
}

export function getLatestEvent(events: TrackingEventLike[] = []): TrackingEventLike | undefined {
  return sortEventsNewestFirst(events)[0];
}

export function getDeliveryCoordinates(
  source: { latitude?: string | number | null; longitude?: string | number | null; events?: TrackingEventLike[] } | undefined,
): { latitude: number; longitude: number } | null {
  if (!source) return null;

  if (source.latitude != null && source.longitude != null) {
    const latitude = Number(source.latitude);
    const longitude = Number(source.longitude);
    if (!Number.isNaN(latitude) && !Number.isNaN(longitude)) {
      return { latitude, longitude };
    }
  }

  const events = sortEventsNewestFirst(source.events || []);
  const delivered = events.find(
    (event) =>
      (event.status || event.statusCode || '').toUpperCase() === 'DELIVERED' &&
      event.latitude != null &&
      event.longitude != null,
  );
  const withCoords = delivered || events.find((event) => event.latitude != null && event.longitude != null);
  if (!withCoords?.latitude || !withCoords?.longitude) return null;

  const latitude = Number(withCoords.latitude);
  const longitude = Number(withCoords.longitude);
  if (Number.isNaN(latitude) || Number.isNaN(longitude)) return null;
  return { latitude, longitude };
}

function normalizeStatusToken(value: string): string {
  return value.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
}

function isDuplicateText(a: string, b: string): boolean {
  const na = normalizeStatusToken(a);
  const nb = normalizeStatusToken(b);
  if (!na || !nb) return false;
  if (na === nb) return true;
  return na.includes(nb) || nb.includes(na);
}

function looksLikeContainerDetail(text: string): boolean {
  const value = text.trim();
  if (!value) return false;
  return /^container\s/i.test(value) || /\bpreu\d/i.test(value) || /batch from order/i.test(value);
}

function formatStatusCodeLabel(code: string | undefined): string | null {
  const trimmed = (code ?? '').trim();
  if (!trimmed) return null;
  const config = getStatusConfig(trimmed);
  if (config.label !== 'Desconocido') return config.label;
  return trimmed
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

export function getEventLabel(event: TrackingEventLike): string {
  if (event.statusName?.trim() && !looksLikeContainerDetail(event.statusName)) {
    return event.statusName.trim();
  }
  if (event.status_details?.trim() && !looksLikeContainerDetail(event.status_details)) {
    return event.status_details.trim();
  }

  const fromCode = formatStatusCodeLabel(event.status || event.statusCode);
  if (fromCode) return fromCode;

  if (event.location?.trim()) return event.location.trim();
  return 'Status update';
}

export function getEventSubtitle(event: TrackingEventLike): string | null {
  const label = getEventLabel(event);
  const badge = getEventBadgeLabel(event);

  const parts: string[] = [];
  if (event.notes?.trim()) parts.push(event.notes.trim());
  if (event.statusDescription?.trim()) parts.push(event.statusDescription.trim());
  if (event.status_details?.trim() && looksLikeContainerDetail(event.status_details)) {
    parts.push(event.status_details.trim());
  }
  if (event.statusName?.trim() && looksLikeContainerDetail(event.statusName)) {
    parts.push(event.statusName.trim());
  }

  const unique: string[] = [];
  for (const part of parts) {
    if (isDuplicateText(part, label)) continue;
    if (isDuplicateText(part, badge)) continue;
    if (unique.some((existing) => isDuplicateText(existing, part))) continue;
    unique.push(part);
  }

  return unique.length > 0 ? unique.join(' · ') : null;
}

export function shouldShowEventBadge(event: TrackingEventLike): boolean {
  const label = getEventLabel(event);
  const badge = getEventBadgeLabel(event);
  return !isDuplicateText(label, badge);
}

export function formatEventTimestamp(event: TrackingEventLike): string {
  return formatStoredTimestamp(getEventTimestamp(event));
}

export function getEventBadgeLabel(event: TrackingEventLike): string {
  const code = (event.status || event.statusCode || "").trim();
  if (code) return code.replace(/_/g, " ").toUpperCase();
  return getEventLabel(event).toUpperCase();
}

export function getEventPhotoUrls(event: TrackingEventLike): string[] {
  const fromEvent = (event.photos ?? [])
    .map((photo) => (typeof photo === "string" ? photo : photo?.url))
    .filter((url): url is string => Boolean(url));

  return dedupePhotoUrls(fromEvent);
}

export function getEventStatusKey(event: TrackingEventLike | undefined, parcelStatus?: string): StatusKey {
  const code = (parcelStatus || event?.statusCode || event?.status || '').toUpperCase();
  if (code && normalizeStatusKey(code) !== 'DEFAULT') return normalizeStatusKey(code);

  const label = getEventLabel(event || {}).toUpperCase();
  if (label.includes('ENTREGADO') || label.includes('DELIVERED')) return 'DELIVERED';
  if (label.includes('REPARTO')) return 'OUT_FOR_DELIVERY';
  if (label.includes('TRÁNSITO') || label.includes('TRANSIT')) return 'IN_TRANSIT';
  if (label.includes('ADUANA') || label.includes('CUSTOMS')) return 'CUSTOMS_INSPECTION';
  if (label.includes('CANAL ROJO')) return 'CUSTOMS_HOLD';
  if (label.includes('CANCEL')) return 'CANCELLED';
  return 'DEFAULT';
}
