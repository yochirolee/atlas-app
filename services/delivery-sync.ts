import NetInfo, { NetInfoState } from '@react-native-community/netinfo';
import * as BackgroundFetch from 'expo-background-fetch';
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import {
  getPendingStops,
  getStopById,
  markStopSynced,
  markSynced,
  markError,
  markStopStatus,
  markPhotoUploaded,
  markPhotoAttachedToBackend,
  saveDeliveryEventIds,
  saveEnrichment,
  resetStaleSyncingStops,
  updateStopLocation,
  type DeliveryLocation,
  type GroupedStop,
  type DeliveryPhoto,
} from './delivery-db';
import { uploadToCloudinary, getCloudinaryPublicId } from './cloudinary';
import api from './api';
import { withTimeout } from '../lib/with-timeout';
import {
  estimateStopUploadPlan,
  estimateSyncPayloadBytes,
  estimatePhotosAttachPayloadBytes,
  estimatePhotoUploadTimeoutMs,
  formatBytes,
  getLocalPhotoBytes,
  type StopUploadPlan,
} from '../lib/delivery-upload-estimate';
import type { DeliveryPhotoAttachResponse, DeliverySyncResponse } from '../data/types';
import { isValidScannedHbl } from '../lib/validate-hbl';
import { normalizeTrackingResponse } from '../lib/normalize-tracking';
import { parseStoredTimestamp } from '../lib/parse-timestamp';
import { isNetworkOnline } from '../lib/is-network-online';
import { useAppStore } from '../stores/app-store';

const BACKGROUND_SYNC_TASK = 'background-delivery-sync';
const API_SYNC_TIMEOUT_MS = 30_000;
const ENRICHMENT_TIMEOUT_MS = 12_000;
const AUTO_SYNC_DEBOUNCE_MS = 2_000;
/** Fast retry between status-only sync attempts (2G-friendly). */
const SYNC_STATUS_CONTINUE_DELAY_MS = 3_000;
/** Slower retry between photo uploads (heavy payloads). */
const SYNC_PHOTO_CONTINUE_DELAY_MS = 10_000;
/** Must exceed max photo upload timeout (~120s) for stale `syncing` recovery. */
const STALE_SYNCING_RESET_MS = 150_000;
const SYNC_LOCATION_TIMEOUT_MS = 4_000;

export interface SyncProgressEvent {
  stopId: number;
  statusComplete: boolean;
  phase: 'idle' | 'status' | 'photo' | 'metadata' | 'done';
  statusBytesSent: number;
  photoBytesSent: number;
  photoBytesTotal: number;
  photoIndex?: number;
  photoCount?: number;
}

let latestSyncProgress: SyncProgressEvent | null = null;
const syncProgressListeners = new Set<(event: SyncProgressEvent) => void>();

let isSyncing = false;
let syncQueued = false;
/** In-memory lock — avoids excluding stops from queue via DB `syncing` status. */
let activeStopId: number | null = null;
let lastSyncPhase: 'status' | 'photo' | 'idle' = 'idle';
let netInfoUnsubscribe: (() => void) | null = null;
let wasOnline = false;
let syncDebounceTimer: ReturnType<typeof setTimeout> | null = null;
const syncCompleteListeners = new Set<(result: { synced: number; errors: number }) => void>();

function emitSyncProgress(event: SyncProgressEvent): void {
  latestSyncProgress = event;
  for (const listener of syncProgressListeners) {
    listener(event);
  }
}

export function getSyncProgress(): SyncProgressEvent | null {
  return latestSyncProgress;
}

export function subscribeSyncProgress(listener: (event: SyncProgressEvent) => void): () => void {
  syncProgressListeners.add(listener);
  return () => syncProgressListeners.delete(listener);
}

export async function estimatePendingStopsUpload(): Promise<StopUploadPlan[]> {
  const stops = await getPendingStops();
  return stops.filter((stop) => isStopActionable(stop, stops)).map(estimateStopUploadPlan);
}

function buildProgressEvent(
  stop: GroupedStop,
  phase: SyncProgressEvent['phase'],
  overrides: Partial<SyncProgressEvent> = {},
): SyncProgressEvent {
  const plan = estimateStopUploadPlan(stop);
  const photoCount = plan.photos.pendingCount + plan.photos.uploadedCount;
  const uploadedPhotos = plan.photos.uploadedCount;
  return {
    stopId: stop.id,
    statusComplete: plan.statusComplete,
    phase,
    statusBytesSent: overrides.statusBytesSent ?? 0,
    photoBytesSent: overrides.photoBytesSent ?? 0,
    photoBytesTotal: plan.photos.pendingBytes + plan.photos.cloudinaryOverheadBytes,
    photoIndex: overrides.photoIndex ?? uploadedPhotos,
    photoCount: overrides.photoCount ?? photoCount,
    ...overrides,
  };
}

function sortActionableStops(stops: GroupedStop[]): GroupedStop[] {
  return [...stops].sort((a, b) => {
    const aNeedsStatus = needsStatusSync(a) ? 0 : 1;
    const bNeedsStatus = needsStatusSync(b) ? 0 : 1;
    if (aNeedsStatus !== bNeedsStatus) return aNeedsStatus - bNeedsStatus;
    return (
      parseStoredTimestamp(a.created_at).getTime() - parseStoredTimestamp(b.created_at).getTime()
    );
  });
}

type PhotoPayload = { url: string; public_id: string };

function hasAuthToken(): boolean {
  return Boolean(useAppStore.getState().session?.token);
}

function isAuthError(err: unknown): boolean {
  const status = (err as { response?: { status?: number } })?.response?.status;
  return status === 401 || status === 403;
}

function extractApiErrorMessage(err: unknown): string {
  const axiosErr = err as {
    response?: {
      status?: number;
      data?: {
        message?: string | string[];
        error?: string;
        errors?: Array<{ field?: string; message?: string }>;
      };
    };
    code?: string;
    message?: string;
  };
  const data = axiosErr.response?.data;
  if (Array.isArray(data?.errors) && data.errors.length > 0) {
    return data.errors
      .map((item) => (item.field ? `${item.field}: ${item.message ?? 'invalid'}` : item.message))
      .filter(Boolean)
      .join('; ');
  }
  if (typeof data?.message === 'string') return data.message;
  if (Array.isArray(data?.message)) return data.message.join(', ');
  if (typeof data?.error === 'string') return data.error;
  return axiosErr.message ?? String(err);
}

function isTransientNetworkError(err: unknown): boolean {
  const axiosErr = err as { response?: { status?: number }; code?: string; message?: string };
  if (!axiosErr.response) return true;
  const status = axiosErr.response.status;
  if (status != null && status >= 500) return true;
  const code = axiosErr.code ?? '';
  if (code === 'ECONNABORTED' || code === 'ERR_NETWORK' || code === 'ETIMEDOUT') return true;
  const msg = extractApiErrorMessage(err).toLowerCase();
  return msg.includes('timeout') || msg.includes('timed out') || msg.includes('network');
}

function isBusinessError(err: unknown): boolean {
  const status = (err as { response?: { status?: number } })?.response?.status;
  return status === 400 && !isTransientNetworkError(err);
}

async function applyStopSyncError(
  stopId: number,
  err: unknown,
  fallback: string,
): Promise<'auth' | 'transient' | 'business' | 'duplicate'> {
  const apiMessage = extractApiErrorMessage(err) || fallback;

  if (isAuthError(err) || !hasAuthToken()) {
    await markStopStatus(stopId, 'pending', 'Waiting for authentication');
    return 'auth';
  }

  if (isBusinessError(err) && isDuplicateStopError(apiMessage)) {
    return 'duplicate';
  }

  if (isTransientNetworkError(err)) {
    await markStopStatus(stopId, 'partial', apiMessage);
    return 'transient';
  }

  if (isBusinessError(err)) {
    await markStopStatus(stopId, 'failed', apiMessage);
    return 'business';
  }

  await markStopStatus(stopId, 'partial', apiMessage);
  return 'transient';
}

function hasValidStopLocation(stop: GroupedStop): stop is GroupedStop & DeliveryLocation {
  return stop.latitude != null && stop.longitude != null;
}

async function resolveCurrentCoords(): Promise<DeliveryLocation | null> {
  const { status } = await Location.requestForegroundPermissionsAsync();
  if (status !== 'granted') return null;

  const lastKnown = await Location.getLastKnownPositionAsync();
  if (lastKnown?.coords) {
    return {
      latitude: lastKnown.coords.latitude,
      longitude: lastKnown.coords.longitude,
      accuracy: lastKnown.coords.accuracy ?? 0,
    };
  }

  try {
    const current = await Promise.race([
      Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
      new Promise<never>((_, reject) => {
        setTimeout(() => reject(new Error('Location timeout')), SYNC_LOCATION_TIMEOUT_MS);
      }),
    ]);
    return {
      latitude: current.coords.latitude,
      longitude: current.coords.longitude,
      accuracy: current.coords.accuracy ?? 0,
    };
  } catch {
    return null;
  }
}

function locationFromStop(stop: GroupedStop): DeliveryLocation | null {
  if (stop.latitude != null && stop.longitude != null) {
    return {
      latitude: stop.latitude,
      longitude: stop.longitude,
      accuracy: stop.accuracy ?? 0,
    };
  }

  const scanWithCoords = stop.scans.find(
    (scan) => scan.latitude != null && scan.longitude != null,
  );
  if (!scanWithCoords) return null;

  return {
    latitude: scanWithCoords.latitude!,
    longitude: scanWithCoords.longitude!,
    accuracy: scanWithCoords.accuracy ?? 0,
  };
}

async function ensureStopHasLocation(stop: GroupedStop): Promise<GroupedStop | null> {
  const existing = locationFromStop(stop);
  if (existing) {
    if (!hasValidStopLocation(stop) || stop.accuracy == null) {
      await updateStopLocation(stop.id, existing);
      return (await getStopById(stop.id)) ?? { ...stop, ...existing };
    }
    return stop;
  }

  const resolved = await resolveCurrentCoords();
  if (!resolved) {
    await markStopStatus(stop.id, 'partial', 'Sin GPS — reintentando');
    return null;
  }

  await updateStopLocation(stop.id, resolved);
  return (await getStopById(stop.id)) ?? { ...stop, ...resolved };
}

function isDuplicateStopError(message: string): boolean {
  const lower = message.toLowerCase();
  return (
    lower.includes('local_id') ||
    lower.includes('already') ||
    lower.includes('duplicate') ||
    lower.includes('exists')
  );
}

function getPhotosNeedingBackendAttach(photos: DeliveryPhoto[]): DeliveryPhoto[] {
  return photos.filter(
    (photo) => photo.status === 'uploaded' && photo.cloud_url && !photo.backend_synced_at,
  );
}

function buildPhotoPayloadFromRecords(photos: DeliveryPhoto[]): PhotoPayload[] {
  return photos
    .filter((photo) => photo.cloud_url)
    .map((photo) => {
      const url = photo.cloud_url!;
      return { url, public_id: getCloudinaryPublicId(url) || url };
    });
}

function buildPhotoPayload(photos: DeliveryPhoto[]): PhotoPayload[] {
  return buildPhotoPayloadFromRecords(
    photos.filter((photo) => photo.status === 'uploaded' && photo.cloud_url),
  );
}

function getPendingPhotos(photos: DeliveryPhoto[]): DeliveryPhoto[] {
  return photos.filter((photo) => {
    if (photo.status === 'uploaded' && photo.cloud_url) return false;
    return photo.photo_uri.startsWith('file://');
  });
}

/** Only hit status API while local scans are still pending. */
function needsStatusSync(stop: GroupedStop): boolean {
  return stop.scans.some((scan) => scan.status === 'pending');
}

function getStopHbls(stop: GroupedStop): string[] {
  return stop.scans.map((scan) => scan.hbl).filter(isValidScannedHbl);
}

/** True when status sync can run now (excludes stops in business-error backoff). */
function hasActionableStatusWork(stops: GroupedStop[]): boolean {
  return stops.some((stop) => needsStatusSync(stop) && !shouldSkipStopBackoff(stop));
}

function needsPhotoWork(stop: GroupedStop): boolean {
  if (getPendingPhotos(stop.photos_full).length > 0) return true;
  if (stop.status === 'synced') return false;
  if (needsStatusSync(stop)) return false;
  return getPhotosNeedingBackendAttach(stop.photos_full).length > 0;
}

function allPhotosFullySynced(stop: GroupedStop): boolean {
  return (
    getPendingPhotos(stop.photos_full).length === 0 &&
    getPhotosNeedingBackendAttach(stop.photos_full).length === 0
  );
}

function isStopActionable(stop: GroupedStop, allStops: GroupedStop[]): boolean {
  if (activeStopId === stop.id) return false;

  const pendingLocalPhotos = getPendingPhotos(stop.photos_full).length > 0;
  if (stop.status === 'synced') {
    return pendingLocalPhotos;
  }

  const statusPending = needsStatusSync(stop);
  if (statusPending) {
    if (shouldSkipStopBackoff(stop)) return false;
    return true;
  }

  // Block photos only while actionable status work remains (not stuck backoff scans).
  if (hasActionableStatusWork(allStops)) return false;

  return needsPhotoWork(stop);
}

function emitSyncProgressIdle(stop?: GroupedStop): void {
  if (stop) {
    emitSyncProgress(buildProgressEvent(stop, 'idle'));
    return;
  }
  latestSyncProgress = null;
  for (const listener of syncProgressListeners) {
    listener({
      stopId: 0,
      statusComplete: true,
      phase: 'idle',
      statusBytesSent: 0,
      photoBytesSent: 0,
      photoBytesTotal: 0,
    });
  }
}

async function markPendingScansSynced(stop: GroupedStop): Promise<void> {
  const pendingIds = stop.scans.filter((scan) => scan.status === 'pending').map((scan) => scan.id);
  if (pendingIds.length > 0) {
    await markSynced(pendingIds);
  }
}

function getBackoffMs(retryCount: number): number {
  const schedule = [30_000, 60_000, 120_000, 300_000];
  return schedule[Math.min(retryCount, schedule.length - 1)];
}

function shouldSkipStopBackoff(stop: GroupedStop): boolean {
  if (stop.retry_count <= 0 || !stop.last_sync_attempt_at) return false;
  const lastAttempt = parseStoredTimestamp(stop.last_sync_attempt_at).getTime();
  if (Number.isNaN(lastAttempt)) return false;
  return Date.now() - lastAttempt < getBackoffMs(stop.retry_count);
}

async function completeStop(stopId: number, hbls: string[]): Promise<void> {
  await markStopSynced(stopId);
  void enrichSyncedHbls(hbls);
  const stop = await getStopById(stopId);
  if (stop) {
    emitSyncProgress(buildProgressEvent(stop, 'done', { statusComplete: true }));
  }
}

/** POST /delivery/stops/photos — attach one or more Cloudinary URLs (no GPS). */
async function attachPhotosToBackend(
  stop: GroupedStop,
  photos: PhotoPayload[],
  sourcePhotos: DeliveryPhoto[],
): Promise<DeliveryPhotoAttachResponse> {
  const hbls = getStopHbls(stop);
  if (hbls.length === 0) {
    throw new Error('No HBLs for photo attach');
  }
  if (photos.length === 0) {
    throw new Error('No photos to attach');
  }

  emitSyncProgress(
    buildProgressEvent(stop, 'metadata', {
      statusComplete: true,
      statusBytesSent: estimatePhotosAttachPayloadBytes(stop, photos),
    }),
  );

  const result = (await withTimeout(
    api.delivery.attachPhotos({ hbls, photos }),
    API_SYNC_TIMEOUT_MS,
    'delivery photo attach',
  )) as DeliveryPhotoAttachResponse;

  for (const source of sourcePhotos) {
    if (source.cloud_url && photos.some((photo) => photo.url === source.cloud_url)) {
      await markPhotoAttachedToBackend(source.id);
    }
  }

  if (result.deliveries?.length) {
    await saveDeliveryEventIds(
      result.deliveries.map((entry) => ({ hbl: entry.hbl, event_id: entry.event_id })),
    );
  }

  console.log(
    `[delivery-sync] Stop ${stop.id}: photos attach ${formatBytes(estimatePhotosAttachPayloadBytes(stop, photos))} OK (${photos.length} photo(s), attached: ${(result.photos_attached ?? []).length})`,
  );

  return result;
}

/** Status queue only — always photos=[] so DELIVERED lands before Cloudinary uploads. */
async function pushStatusOnly(
  stop: GroupedStop,
): Promise<Awaited<ReturnType<typeof syncStopToBackend>>> {
  emitSyncProgress(
    buildProgressEvent(stop, 'status', {
      statusComplete: false,
      statusBytesSent: estimateSyncPayloadBytes(stop, []),
    }),
  );

  const result = await syncStopToBackend(stop, []);

  emitSyncProgress(
    buildProgressEvent(stop, 'status', {
      statusComplete: true,
      statusBytesSent: estimateSyncPayloadBytes(stop, []),
    }),
  );
  console.log(
    `[delivery-sync] Stop ${stop.id}: status ${formatBytes(estimateSyncPayloadBytes(stop, []))} OK`,
  );

  return result;
}

async function handleDuplicateStop(
  stop: GroupedStop,
  hbls: string[],
): Promise<{ synced: number; errors: number }> {
  await markPendingScansSynced(stop);
  let current = (await getStopById(stop.id)) ?? stop;
  const filesLeft = getPendingPhotos(current.photos_full).length;
  const needingAttach = getPhotosNeedingBackendAttach(current.photos_full);

  if (needingAttach.length > 0 && current.status !== 'synced') {
    try {
      const payloads = buildPhotoPayloadFromRecords(needingAttach);
      await attachPhotosToBackend(current, payloads, needingAttach);
      current = (await getStopById(current.id)) ?? current;
      if (allPhotosFullySynced(current) && !needsStatusSync(current)) {
        await completeStop(current.id, hbls);
      }
      return { synced: current.scans.length, errors: 0 };
    } catch (retryErr) {
      const retryMsg = extractApiErrorMessage(retryErr);
      if (isDuplicateStopError(retryMsg)) {
        for (const photo of needingAttach) {
          await markPhotoAttachedToBackend(photo.id);
        }
        if (filesLeft === 0 && !needsStatusSync(current)) {
          await completeStop(current.id, hbls);
          return { synced: current.scans.length, errors: 0 };
        }
        await markStopStatus(
          current.id,
          'partial',
          `Estado en servidor · ${filesLeft} foto(s) pendientes`,
        );
        return { synced: 0, errors: 0 };
      }
      await applyStopSyncError(current.id, retryErr, retryMsg);
      return { synced: 0, errors: 0 };
    }
  }

  if (filesLeft === 0) {
    await completeStop(current.id, hbls);
    return { synced: current.scans.length, errors: 0 };
  }

  await markStopStatus(
    current.id,
    'partial',
    `Estado en servidor · ${filesLeft} foto(s) pendientes`,
  );
  return { synced: 0, errors: 0 };
}

async function syncStopToBackend(stop: GroupedStop, photos: PhotoPayload[]) {
  const invalidScans = stop.scans.filter((scan) => !isValidScannedHbl(scan.hbl));
  for (const scan of invalidScans) {
    await markError(scan.id, 'Código de barras inválido');
  }

  const hbls = stop.scans.map((scan) => scan.hbl).filter(isValidScannedHbl);
  if (hbls.length === 0) {
    throw new Error('No HBLs to sync for this stop');
  }
  if (!stop.local_id?.trim()) {
    throw new Error('Stop is missing local_id');
  }
  if (!hasValidStopLocation(stop)) {
    throw new Error('Stop is missing GPS coordinates');
  }

  return withTimeout(
    api.delivery.syncStop({
      local_id: stop.local_id,
      latitude: stop.latitude,
      longitude: stop.longitude,
      accuracy: stop.accuracy ?? 0,
      photos,
      hbls,
    }),
    API_SYNC_TIMEOUT_MS,
    'delivery sync',
  ) as Promise<DeliverySyncResponse>;
}

async function processStatusSyncResult(
  stop: GroupedStop,
  result: DeliverySyncResponse,
): Promise<{ accepted: number; total: number; successHbls: string[] }> {
  const { updated = [], not_found = [], already_delivered = [], deliveries = [] } = result;
  const successHbls = [...updated, ...already_delivered];
  const successIds = stop.scans.filter((scan) => successHbls.includes(scan.hbl)).map((scan) => scan.id);

  if (successIds.length > 0) {
    await markSynced(successIds);
  }

  if (deliveries.length > 0) {
    await saveDeliveryEventIds(
      deliveries.map((entry) => ({ hbl: entry.hbl, event_id: entry.event_id })),
    );
  }

  for (const hbl of not_found) {
    const scan = stop.scans.find((item) => item.hbl === hbl);
    if (scan) await markError(scan.id, 'HBL no encontrado');
  }

  return { accepted: successHbls.length, total: stop.scans.length, successHbls };
}

async function enrichSyncedHbls(hbls: string[]): Promise<void> {
  for (const hbl of hbls) {
    if (!isValidScannedHbl(hbl)) {
      console.warn(`[delivery-sync] Skipping enrichment for invalid HBL: ${hbl}`);
      continue;
    }
    try {
      const raw = await withTimeout(api.tracking.lookup(hbl), ENRICHMENT_TIMEOUT_MS, 'enrichment lookup');
      await saveEnrichment(hbl, normalizeTrackingResponse(raw));
    } catch (err) {
      console.warn(`[delivery-sync] Enrichment failed for ${hbl}:`, err);
    }
  }
}

async function uploadNextPhoto(
  stop: GroupedStop,
  uploaded: PhotoPayload[],
  photoBytesSentSoFar: number,
): Promise<{ payloads: PhotoPayload[]; uploadedCount: number; bytesSent: number }> {
  const pending = getPendingPhotos(stop.photos_full);
  if (pending.length === 0) {
    return { payloads: uploaded, uploadedCount: 0, bytesSent: 0 };
  }

  const photo = pending[0];
  const firstHbl = stop.scans[0]?.hbl ?? 'batch';
  const photoBytes = getLocalPhotoBytes(photo.photo_uri);
  const timeoutMs = estimatePhotoUploadTimeoutMs(photoBytes);
  const totalPhotos = stop.photos_full.filter((p) => p.photo_uri.startsWith('file://') || p.cloud_url).length;
  const uploadedCountBefore = totalPhotos - pending.length;

  emitSyncProgress(
    buildProgressEvent(stop, 'photo', {
      statusComplete: true,
      photoBytesSent: photoBytesSentSoFar,
      photoIndex: uploadedCountBefore,
      photoCount: totalPhotos,
    }),
  );

  try {
    const { url, bytesSent } = await withTimeout(
      uploadToCloudinary(photo.photo_uri, `${firstHbl}_${photo.id}`, { timeoutMs }),
      timeoutMs + 5_000,
      'photo upload',
    );
    await markPhotoUploaded(photo.id, url);
    console.log(
      `[delivery-sync] Stop ${stop.id}: photo ${uploadedCountBefore + 1}/${totalPhotos} ${formatBytes(bytesSent)} OK`,
    );
    return {
      payloads: [...uploaded, { url, public_id: getCloudinaryPublicId(url) || url }],
      uploadedCount: 1,
      bytesSent,
    };
  } catch (err) {
    console.warn(`[delivery-sync] Photo upload failed for photo ${photo.id}`, err);
    return { payloads: uploaded, uploadedCount: 0, bytesSent: 0 };
  }
}

/** Photo queue: one action per cycle — Cloudinary upload OR POST /stops/photos, not both. */
async function syncPhotoPhase(stop: GroupedStop): Promise<{ synced: number; errors: number }> {
  if (!hasAuthToken()) {
    console.log('[delivery-sync] Skipping photos — auth token not ready');
    return { synced: 0, errors: 0 };
  }
  if (activeStopId != null) return { synced: 0, errors: 0 };

  activeStopId = stop.id;

  try {
    let current = (await getStopById(stop.id)) ?? stop;
    const plan = estimateStopUploadPlan(current);
    console.log(
      `[delivery-sync] Stop ${current.id}: photo phase (${plan.photos.pendingCount} cloud pending, ${getPhotosNeedingBackendAttach(current.photos_full).length} backend pending)`,
    );

    const hbls = getStopHbls(current);
    const pendingFiles = getPendingPhotos(current.photos_full);

    if (allPhotosFullySynced(current) && !needsStatusSync(current)) {
      await completeStop(current.id, hbls);
      return { synced: 0, errors: 0 };
    }

    // One action: upload a single local file to Cloudinary.
    if (pendingFiles.length > 0) {
      const { uploadedCount } = await uploadNextPhoto(
        current,
        buildPhotoPayload(current.photos_full),
        0,
      );
      current = (await getStopById(current.id)) ?? current;
      const filesLeft = getPendingPhotos(current.photos_full).length;

      if (uploadedCount === 0) {
        await markStopStatus(
          current.id,
          'partial',
          `${pendingFiles.length} foto(s) pendientes de subir`,
        );
      } else {
        await markStopStatus(
          current.id,
          'partial',
          filesLeft > 0
            ? `${filesLeft} foto(s) pendientes`
            : 'Registrando foto en servidor…',
        );
      }
      emitSyncProgressIdle(current);
      return { synced: 0, errors: 0 };
    }

    const needingAttach = getPhotosNeedingBackendAttach(current.photos_full);
    if (needingAttach.length === 0) {
      if (!needsStatusSync(current)) {
        await completeStop(current.id, hbls);
      } else {
        emitSyncProgressIdle(current);
      }
      return { synced: 0, errors: 0 };
    }

    // One action: POST /delivery/stops/photos (one photo per cycle).
    const batch = needingAttach.slice(0, 1);
    const payloads = buildPhotoPayloadFromRecords(batch);

    try {
      await attachPhotosToBackend(current, payloads, batch);
      current = (await getStopById(current.id)) ?? current;

      if (allPhotosFullySynced(current) && !needsStatusSync(current)) {
        await completeStop(current.id, hbls);
      } else {
        const attachLeft = getPhotosNeedingBackendAttach(current.photos_full).length;
        const filesLeft = getPendingPhotos(current.photos_full).length;
        await markStopStatus(
          current.id,
          'partial',
          attachLeft > 0 || filesLeft > 0
            ? `Estado OK · ${attachLeft + filesLeft} foto(s) pendientes`
            : undefined,
        );
        emitSyncProgressIdle(current);
      }
    } catch (err) {
      const apiMessage = extractApiErrorMessage(err);
      console.warn(`[delivery-sync] Stop ${current.id} photo attach failed:`, apiMessage);

      const kind = await applyStopSyncError(current.id, err, apiMessage);
      emitSyncProgressIdle(current);
      if (kind === 'duplicate') {
        return handleDuplicateStop(current, hbls);
      }
      return { synced: 0, errors: kind === 'business' ? 1 : 0 };
    }

    return { synced: 0, errors: 0 };
  } catch (err) {
    console.error(`[delivery-sync] Error in photo phase for stop ${stop.id}:`, err);
    await applyStopSyncError(stop.id, err, String(err));
    emitSyncProgressIdle();
    return { synced: 0, errors: 0 };
  } finally {
    activeStopId = null;
    lastSyncPhase = 'photo';
  }
}
/** Status queue: POST /stops/sync with photos=[] (~1 KB). */
async function syncStatusPhase(stop: GroupedStop): Promise<{ synced: number; errors: number }> {
  if (!needsStatusSync(stop)) return { synced: 0, errors: 0 };
  if (!hasAuthToken()) {
    console.log('[delivery-sync] Skipping status — auth token not ready');
    return { synced: 0, errors: 0 };
  }
  if (activeStopId != null) return { synced: 0, errors: 0 };

  activeStopId = stop.id;
  let synced = 0;

  try {
    let current = (await getStopById(stop.id)) ?? stop;
    console.log(`[delivery-sync] Stop ${current.id}: status phase (pending scans)`);

    const located = await ensureStopHasLocation(current);
    if (!located) {
      emitSyncProgressIdle(current);
      return { synced: 0, errors: 0 };
    }
    current = located;

    const hbls = getStopHbls(current);
    const pendingFiles = getPendingPhotos(current.photos_full);

    try {
      const result = await pushStatusOnly(current);
      const { accepted } = await processStatusSyncResult(current, result);
      synced = accepted;

      if (accepted === 0) {
        await markStopStatus(current.id, 'failed', 'No HBLs were accepted by backend');
        return { synced: 0, errors: 1 };
      }

      const message =
        pendingFiles.length > 0
          ? `${pendingFiles.length} foto(s) pendientes`
          : undefined;
      await markStopStatus(current.id, 'partial', message);
      return { synced, errors: 0 };
    } catch (err) {
      const apiMessage = extractApiErrorMessage(err);
      console.warn(`[delivery-sync] Stop ${current.id} status failed:`, apiMessage);

      const kind = await applyStopSyncError(current.id, err, apiMessage);
      if (kind === 'duplicate') {
        return handleDuplicateStop(current, hbls);
      }
      return { synced: 0, errors: kind === 'business' ? 1 : 0 };
    }
  } catch (err) {
    console.error(`[delivery-sync] Error in status phase for stop ${stop.id}:`, err);
    await applyStopSyncError(stop.id, err, String(err));
    return { synced: 0, errors: 0 };
  } finally {
    activeStopId = null;
    lastSyncPhase = 'status';
  }
}

async function hasActionableSyncWork(): Promise<boolean> {
  const stops = await getPendingStops();
  return stops.some((stop) => isStopActionable(stop, stops));
}

async function scheduleContinueSyncIfNeeded(): Promise<void> {
  if (!hasAuthToken()) return;

  const online = await isOnline();
  if (!online) return;

  if (!(await hasActionableSyncWork())) return;

  const stops = await getPendingStops();
  const delay = hasActionableStatusWork(stops)
    ? SYNC_STATUS_CONTINUE_DELAY_MS
    : SYNC_PHOTO_CONTINUE_DELAY_MS;

  setTimeout(() => requestDeliverySync(true), delay);
}

TaskManager.defineTask(BACKGROUND_SYNC_TASK, async () => {
  try {
    console.log('[delivery-sync] Background fetch execution...');
    const result = await syncPendingDeliveries();
    return result.synced > 0 || result.errors > 0
      ? BackgroundFetch.BackgroundFetchResult.NewData
      : BackgroundFetch.BackgroundFetchResult.NoData;
  } catch (error) {
    console.error('[delivery-sync] Background fetch failed:', error);
    return BackgroundFetch.BackgroundFetchResult.Failed;
  }
});

export async function registerBackgroundSync() {
  try {
    const Constants = require('expo-constants').default;
    if (Constants.appOwnership === 'expo') {
      console.log('[delivery-sync] Skipping background task registration in Expo Go.');
      return;
    }

    const isRegistered = await TaskManager.isTaskRegisteredAsync(BACKGROUND_SYNC_TASK);
    if (!isRegistered) {
      console.log(`[delivery-sync] Registering task ${BACKGROUND_SYNC_TASK}...`);
      await BackgroundFetch.registerTaskAsync(BACKGROUND_SYNC_TASK, {
        minimumInterval: 15 * 60,
        stopOnTerminate: false,
        startOnBoot: true,
      });
      console.log(`[delivery-sync] SUCCESS: Task ${BACKGROUND_SYNC_TASK} registered.`);
    } else {
      console.log(`[delivery-sync] Task ${BACKGROUND_SYNC_TASK} already registered.`);
    }
  } catch (err) {
    console.error('[delivery-sync] CRITICAL: Background task registration failed:', err);
    console.error('[delivery-sync] Ensure fetch is enabled in UIBackgroundModes in Info.plist');
  }
}

/**
 * Sync pending stops — dual queue: drain all status pending first, then one photo action.
 */
export async function syncPendingDeliveries(): Promise<{
  synced: number;
  errors: number;
}> {
  if (isSyncing) {
    syncQueued = true;
    return { synced: 0, errors: 0 };
  }

  const online = await isOnline();
  if (!online) return { synced: 0, errors: 0 };

  if (!hasAuthToken()) {
    console.log('[delivery-sync] Deferred — waiting for auth token');
    return { synced: 0, errors: 0 };
  }

  isSyncing = true;
  let totalSynced = 0;
  let totalErrors = 0;

  try {
    await resetStaleSyncingStops(STALE_SYNCING_RESET_MS);
    const stops = await getPendingStops();
    const actionableStops = sortActionableStops(
      stops.filter((stop) => isStopActionable(stop, stops)),
    );
    if (actionableStops.length === 0) {
      emitSyncProgressIdle();
      return { synced: 0, errors: 0 };
    }

    const statusQueue = actionableStops.filter(needsStatusSync);
    if (statusQueue.length > 0) {
      console.log(
        `[delivery-sync] Status burst: ${statusQueue.length} stop(s) with pending scans`,
      );
      for (const stop of statusQueue) {
        const result = await syncStatusPhase(stop);
        totalSynced += result.synced;
        totalErrors += result.errors;
      }
      return { synced: totalSynced, errors: totalErrors };
    }

    const photoStops = actionableStops.filter(needsPhotoWork);
    const photoStop =
      photoStops.find((s) => getPendingPhotos(s.photos_full).length > 0) ?? photoStops[0];
    if (photoStop) {
      console.log(`[delivery-sync] Photo queue: stop ${photoStop.id}`);
      const result = await syncPhotoPhase(photoStop);
      totalSynced += result.synced;
      totalErrors += result.errors;
    }
  } finally {
    isSyncing = false;

    if (syncQueued) {
      syncQueued = false;
      setTimeout(() => {
        void runDeliverySync();
      }, 500);
    } else {
      void scheduleContinueSyncIfNeeded();
    }
  }

  return { synced: totalSynced, errors: totalErrors };
}

export async function runDeliverySync(): Promise<{ synced: number; errors: number }> {
  try {
    const result = await syncPendingDeliveries();
    notifySyncComplete(result);
    return result;
  } catch (e) {
    console.error('[delivery-sync] Sync error:', e);
    const result = { synced: 0, errors: 0 };
    notifySyncComplete(result);
    return result;
  }
}

function notifySyncComplete(result: { synced: number; errors: number }): void {
  for (const listener of syncCompleteListeners) {
    listener(result);
  }
}

export function subscribeSyncComplete(
  listener: (result: { synced: number; errors: number }) => void,
): () => void {
  syncCompleteListeners.add(listener);
  return () => syncCompleteListeners.delete(listener);
}

export function requestDeliverySync(immediate = false): void {
  if (syncDebounceTimer) {
    clearTimeout(syncDebounceTimer);
    syncDebounceTimer = null;
  }

  const delay = immediate ? 0 : AUTO_SYNC_DEBOUNCE_MS;
  syncDebounceTimer = setTimeout(async () => {
    syncDebounceTimer = null;
    await runDeliverySync();
  }, delay);
}

export function startGlobalAutoSync(): void {
  if (netInfoUnsubscribe) return;

  netInfoUnsubscribe = NetInfo.addEventListener(async (state: NetInfoState) => {
    const online = await isOnline(state);

    if (online && !wasOnline) {
      console.log('[delivery-sync] Connection restored — auto-sync scheduled');
      requestDeliverySync(true);
    }

    wasOnline = online;
  });

  NetInfo.fetch()
    .then(async (state) => {
      wasOnline = await isOnline(state);
      if (wasOnline) {
        requestDeliverySync(true);
      }
    })
    .catch((err) => console.warn('[delivery-sync] Initial NetInfo fetch failed:', err));
}

export function stopGlobalAutoSync(): void {
  netInfoUnsubscribe?.();
  netInfoUnsubscribe = null;
  if (syncDebounceTimer) {
    clearTimeout(syncDebounceTimer);
    syncDebounceTimer = null;
  }
}

export function startSyncListener(onSyncComplete?: (result: { synced: number; errors: number }) => void): void {
  startGlobalAutoSync();
  if (onSyncComplete) subscribeSyncComplete(onSyncComplete);
}

export function stopSyncListener(): void {
  stopGlobalAutoSync();
}

export async function isOnline(state?: NetInfoState | null): Promise<boolean> {
  const net = state ?? (await NetInfo.fetch());
  return isNetworkOnline(net);
}
