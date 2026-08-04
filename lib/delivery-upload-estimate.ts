import { File } from 'expo-file-system';
import type { GroupedStop, DeliveryPhoto } from '../services/delivery-db';

export const CLOUDINARY_FORM_OVERHEAD_BYTES = 512;
export const METADATA_JSON_BYTES_PER_PHOTO = 320;
export const PHOTO_UPLOAD_BASE_TIMEOUT_MS = 90_000;

type PhotoPayload = { url: string; public_id: string };

export interface StopUploadPlan {
  stopId: number;
  hblCount: number;
  status: { pending: boolean; bytes: number };
  photos: {
    pendingCount: number;
    pendingBytes: number;
    uploadedCount: number;
    metadataBytesPending: number;
    cloudinaryOverheadBytes: number;
  };
  statusComplete: boolean;
  totalBytesPending: number;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function getLocalPhotoBytes(uri: string): number {
  if (!uri.startsWith('file://')) return 0;
  try {
    const file = new File(uri);
    return file.exists ? (file.size ?? 0) : 0;
  } catch {
    return 0;
  }
}

function getPendingPhotos(photos: DeliveryPhoto[]): DeliveryPhoto[] {
  return photos.filter((photo) => {
    if (photo.status === 'uploaded' && photo.cloud_url) return false;
    return photo.photo_uri.startsWith('file://');
  });
}

function getPhotosNeedingBackendAttach(photos: DeliveryPhoto[]): DeliveryPhoto[] {
  return photos.filter(
    (photo) => photo.status === 'uploaded' && photo.cloud_url && !photo.backend_synced_at,
  );
}

function needsStatusSync(stop: GroupedStop): boolean {
  return stop.scans.some((scan) => scan.status === 'pending');
}

export function estimateSyncPayloadBytes(
  stop: GroupedStop,
  photos: PhotoPayload[],
): number {
  const body = {
    local_id: stop.local_id,
    latitude: stop.latitude ?? 0,
    longitude: stop.longitude ?? 0,
    accuracy: stop.accuracy ?? 0,
    photos,
    hbls: stop.scans.map((scan) => scan.hbl).filter(Boolean),
  };
  return new TextEncoder().encode(JSON.stringify(body)).length;
}

export function estimatePhotosAttachPayloadBytes(
  stop: GroupedStop,
  photos: PhotoPayload[],
): number {
  const body = {
    hbls: stop.scans.map((scan) => scan.hbl).filter(Boolean),
    photos,
  };
  return new TextEncoder().encode(JSON.stringify(body)).length;
}

export function estimateStopUploadPlan(stop: GroupedStop): StopUploadPlan {
  const pendingPhotos = getPendingPhotos(stop.photos_full);
  const uploadedPhotos = stop.photos_full.filter(
    (photo) => photo.status === 'uploaded' && photo.cloud_url,
  );
  const backendPendingPhotos = getPhotosNeedingBackendAttach(stop.photos_full);
  const statusPending = needsStatusSync(stop);
  const statusComplete = !statusPending;

  const statusBytes = statusPending
    ? estimateSyncPayloadBytes(stop, [])
    : 0;

  const pendingBytes = pendingPhotos.reduce(
    (sum, photo) => sum + getLocalPhotoBytes(photo.photo_uri),
    0,
  );
  const cloudinaryOverhead = pendingPhotos.length * CLOUDINARY_FORM_OVERHEAD_BYTES;
  const metadataBytesPending =
    backendPendingPhotos.length * METADATA_JSON_BYTES_PER_PHOTO;

  return {
    stopId: stop.id,
    hblCount: stop.scans.length,
    status: { pending: statusPending, bytes: statusBytes },
    photos: {
      pendingCount: pendingPhotos.length,
      pendingBytes,
      uploadedCount: uploadedPhotos.length,
      metadataBytesPending,
      cloudinaryOverheadBytes: cloudinaryOverhead,
    },
    statusComplete,
    totalBytesPending: statusBytes + pendingBytes + cloudinaryOverhead + metadataBytesPending,
  };
}

export function estimatePhotoUploadTimeoutMs(photoBytes: number): number {
  const slowLinkBytesPerSecond = 2 * 1024;
  const estimatedMs = Math.ceil((photoBytes / slowLinkBytesPerSecond) * 1000);
  return Math.max(PHOTO_UPLOAD_BASE_TIMEOUT_MS, estimatedMs + 15_000);
}

export function sumPendingUploadBytes(plans: StopUploadPlan[]): number {
  return plans.reduce((sum, plan) => sum + plan.totalBytesPending, 0);
}

export function sumPendingPhotos(plans: StopUploadPlan[]): number {
  return plans.reduce((sum, plan) => sum + plan.photos.pendingCount, 0);
}
