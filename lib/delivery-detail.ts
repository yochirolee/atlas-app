import type { ScannedDelivery } from '../services/delivery-db';
import { getPhotosByHbl, getScanByHbl, getDeliveryLocationForScan } from '../services/delivery-db';
import type { TrackingEvent, TrackingResponse } from '../data/types';
import { normalizeTrackingHbl } from './normalize-hbl';
import { sortEventsNewestFirst } from './tracking-events';
import { normalizeTrackingResponse } from './normalize-tracking';
import { dedupePhotoUrls } from './photo-dedupe';
import { resolveParcelPhotos } from './resolve-parcel-photos';

function mapLocalStatus(scan: ScannedDelivery): string {
  if (scan.status === 'synced') return 'DELIVERED';
  if (scan.status === 'error') return 'ERROR';
  if (scan.stop_id) return 'DELIVERED';
  return 'PENDING_SYNC';
}

function localStatusLabel(status: ScannedDelivery['status']): string {
  if (status === 'synced') return 'Sincronizado';
  if (status === 'error') return 'Error al sincronizar';
  return 'Pendiente de sync';
}

function parseEnrichment(scan: ScannedDelivery): TrackingResponse | null {
  if (!scan.enrichment_json) return null;
  try {
    return normalizeTrackingResponse(JSON.parse(scan.enrichment_json));
  } catch {
    return null;
  }
}

function buildLocalEvents(scan: ScannedDelivery, photos: string[]): TrackingEvent[] {
  const events: TrackingEvent[] = [];

  if (scan.stop_id) {
    events.push({
      status: 'DELIVERED',
      statusName: scan.status === 'synced' ? 'Entregado' : 'Entrega registrada localmente',
      statusDescription:
        scan.status === 'pending'
          ? 'Pendiente de sincronizar con el servidor'
          : scan.status === 'error'
            ? scan.error_msg ?? 'Error al sincronizar'
            : undefined,
      timestamp: scan.scanned_at,
      created_at: scan.scanned_at,
      latitude: scan.latitude ?? undefined,
      longitude: scan.longitude ?? undefined,
      photos: photos.map((url) => ({ url })),
      notes:
        scan.status === 'error'
          ? scan.error_msg
          : scan.status === 'pending'
            ? 'Esperando sincronización'
            : null,
    });
  } else {
    events.push({
      status: 'PENDING_SYNC',
      statusName: 'Escaneado en dispositivo',
      statusDescription: 'En cola de entrega',
      timestamp: scan.scanned_at,
      created_at: scan.scanned_at,
      notes: 'Completa el comprobante de entrega para sincronizar',
    });
  }

  return sortEventsNewestFirst(events);
}

function isDeliveredEvent(event: TrackingEvent): boolean {
  const status = (event.status || event.statusCode || '').toUpperCase();
  return status === 'DELIVERED';
}

function mergeEvents(localEvents: TrackingEvent[], serverEvents: TrackingEvent[] = []): TrackingEvent[] {
  if (serverEvents.length === 0) return localEvents;

  const serverHasDelivered = serverEvents.some(isDeliveredEvent);

  const filteredLocal = localEvents.filter((event) => {
    const status = (event.status || event.statusCode || '').toUpperCase();
    if (serverHasDelivered && (isDeliveredEvent(event) || status === 'PENDING_SYNC')) return false;
    return true;
  });

  const merged = [...filteredLocal, ...serverEvents];
  const seen = new Set<string>();
  return sortEventsNewestFirst(
    merged.filter((event) => {
      const status = (event.status || event.statusCode || '').toUpperCase();
      const key = isDeliveredEvent(event)
        ? 'DELIVERED'
        : `${getEventTimestampKey(event)}|${status}|${event.statusName ?? ''}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    }),
  );
}

function attachProofPhotosToDelivered(events: TrackingEvent[], photos: string[]): TrackingEvent[] {
  const uniquePhotos = dedupePhotoUrls(photos);
  if (uniquePhotos.length === 0) return events;

  let attached = false;
  return events.map((event) => {
    if (attached || !isDeliveredEvent(event)) return event;

    const existing = dedupePhotoUrls(
      (event.photos ?? [])
        .map((photo) => (typeof photo === 'string' ? photo : photo?.url))
        .filter((url): url is string => Boolean(url)),
    );

    if (existing.length > 0) {
      attached = true;
      return { ...event, photos: existing.map((url) => ({ url })) };
    }

    attached = true;
    return { ...event, photos: uniquePhotos.map((url) => ({ url })) };
  });
}

/** Keep proof photos on a single DELIVERED event in the timeline. */
function keepPhotosOnPrimaryDeliveredEvent(events: TrackingEvent[]): TrackingEvent[] {
  let photosKept = false;

  return events.map((event) => {
    if (!isDeliveredEvent(event)) return event;

    const urls = dedupePhotoUrls(
      (event.photos ?? [])
        .map((photo) => (typeof photo === 'string' ? photo : photo?.url))
        .filter((url): url is string => Boolean(url)),
    );

    if (urls.length === 0) return event;

    if (photosKept) {
      return { ...event, photos: [] };
    }

    photosKept = true;
    return { ...event, photos: urls.map((url) => ({ url })) };
  });
}

function getEventTimestampKey(event: TrackingEvent): string {
  return event.timestamp || event.created_at || event.updatedAt || '';
}

/** Build delivery detail from SQLite, merged with cached server enrichment when available. */
export async function buildDeliveryDetail(hbl: string): Promise<TrackingResponse | null> {
  const normalized = normalizeTrackingHbl(hbl);
  if (!normalized) return null;

  const scan = await getScanByHbl(normalized);
  if (!scan) return null;

  const photos = await getPhotosByHbl(normalized);
  const stopLocation = await getDeliveryLocationForScan(scan);
  const status = mapLocalStatus(scan);
  const enrichment = parseEnrichment(scan);
  const enrichedParcel = enrichment?.parcels?.find(
    (p) => p.hbl === scan.hbl || p.tracking_number === scan.hbl,
  ) ?? enrichment?.parcels?.[0];

  const localEvents = buildLocalEvents(scan, photos).map((event) => {
    if ((event.status || event.statusCode || '').toUpperCase() !== 'DELIVERED' || !stopLocation) {
      return event;
    }
    if (event.latitude != null && event.longitude != null) return event;
    return { ...event, latitude: stopLocation.latitude, longitude: stopLocation.longitude };
  });
  const serverEvents = enrichedParcel?.events ?? [];
  const hasEnrichment = !!enrichment;
  const mergedEvents = keepPhotosOnPrimaryDeliveredEvent(
    attachProofPhotosToDelivered(mergeEvents(localEvents, serverEvents), photos),
  );
  const parcelPhotos = resolveParcelPhotos(photos, {
    photos: enrichedParcel?.photos,
    events: mergedEvents,
  });

  const orderId = scan.order_id ?? enrichment?.orderId ?? enrichment?.order_id ?? enrichment?.order?.id;

  return {
    invoiceId: enrichment?.invoiceId ?? orderId ?? 0,
    orderId,
    order_id: orderId,
    agency: enrichment?.agency ?? 'Este dispositivo',
    city: enrichment?.city ?? '',
    province: enrichment?.province ?? '',
    status: enrichedParcel?.status ?? enrichment?.status ?? status,
    weight: enrichedParcel?.weight ?? enrichment?.weight,
    isLocalOnly: !hasEnrichment,
    order: hasEnrichment
      ? enrichment?.order
      : {
          customer: { name: 'Entrega local' },
          receiver: { city: localStatusLabel(scan.status) },
        },
    parcels: [
      {
        hbl: scan.hbl,
        tracking_number: scan.hbl,
        weight: enrichedParcel?.weight ?? enrichment?.weight ?? '',
        description:
          enrichedParcel?.description ??
          (scan.stop_id ? 'Entrega local registrada' : 'Escaneado — pendiente de comprobante'),
        status: enrichedParcel?.status ?? status,
        events: mergedEvents,
        photos: parcelPhotos.length > 0 ? parcelPhotos : photos,
      latitude: scan.latitude ?? stopLocation?.latitude ?? enrichedParcel?.latitude ?? undefined,
      longitude: scan.longitude ?? stopLocation?.longitude ?? enrichedParcel?.longitude ?? undefined,
      },
    ],
  };
}

/** @deprecated Use buildDeliveryDetail */
export const buildLocalTrackingResponse = buildDeliveryDetail;
