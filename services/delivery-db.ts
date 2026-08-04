import * as SQLite from "expo-sqlite";
import * as Crypto from "expo-crypto";
import type { TrackingResponse } from "../data/types";
import { dedupePhotoUrls } from "../lib/photo-dedupe";
import { parseStoredTimestamp } from "../lib/parse-timestamp";
import { deleteLocalPhotoFile, deleteLocalPhotoFiles } from "../lib/delete-local-photo";
import { isValidScannedHbl } from "../lib/validate-hbl";

const DB_NAME = "deliveries.db";

let db: SQLite.SQLiteDatabase | null = null;

function utcNowIso(): string {
   return new Date().toISOString();
}

function generateLocalId(): string {
   try {
      const id = Crypto.randomUUID?.();
      if (typeof id === "string" && id.length > 0) return id;
   } catch {
      // expo-crypto may be unavailable in some runtimes
   }
   return `stop-${Date.now()}-${Math.random().toString(36).slice(2, 11)}`;
}

export async function getDB(): Promise<SQLite.SQLiteDatabase> {
   if (!db) {
      db = await SQLite.openDatabaseAsync(DB_NAME);
      console.log("DB path:", db.databasePath);


      // Initial creation
      await db.execAsync(`
      CREATE TABLE IF NOT EXISTS delivery_stops (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        local_id TEXT NOT NULL UNIQUE,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        latitude REAL,
        longitude REAL,
        accuracy REAL,
        status TEXT NOT NULL DEFAULT 'pending',
        retry_count INTEGER NOT NULL DEFAULT 0,
        last_error TEXT,
        last_sync_attempt_at TEXT,
        synced_at TEXT
      );

      CREATE TABLE IF NOT EXISTS delivery_photos (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        stop_id INTEGER NOT NULL,
        photo_uri TEXT NOT NULL,
        cloud_url TEXT,
        status TEXT NOT NULL DEFAULT 'pending',
        FOREIGN KEY (stop_id) REFERENCES delivery_stops (id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS scanned_deliveries (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        hbl TEXT NOT NULL UNIQUE,
        scanned_at TEXT NOT NULL DEFAULT (datetime('now')),
        status TEXT NOT NULL DEFAULT 'pending',
        stop_id INTEGER,
        latitude REAL,
        longitude REAL,
        accuracy REAL,
        photo_uri TEXT,
        error_msg TEXT,
        synced_at TEXT,
        FOREIGN KEY (stop_id) REFERENCES delivery_stops (id)
      );
    `);

      // Migration for existing tables missing new columns
      try {
         // scanned_deliveries migration
         const scanInfo = await db.getAllAsync<{ name: string }>("PRAGMA table_info(scanned_deliveries)");
         const scanColumns = scanInfo.map((c) => c.name.toLowerCase());

         if (!scanColumns.includes("stop_id")) {
            await db.execAsync("ALTER TABLE scanned_deliveries ADD COLUMN stop_id INTEGER;");
         }
         if (!scanColumns.includes("latitude")) {
            await db.execAsync("ALTER TABLE scanned_deliveries ADD COLUMN latitude REAL;");
            await db.execAsync("ALTER TABLE scanned_deliveries ADD COLUMN longitude REAL;");
            await db.execAsync("ALTER TABLE scanned_deliveries ADD COLUMN accuracy REAL;");
         }
         if (!scanColumns.includes("photo_uri")) {
            await db.execAsync("ALTER TABLE scanned_deliveries ADD COLUMN photo_uri TEXT;");
         }
         if (!scanColumns.includes("order_id")) {
            await db.execAsync("ALTER TABLE scanned_deliveries ADD COLUMN order_id INTEGER;");
         }
         if (!scanColumns.includes("enrichment_json")) {
            await db.execAsync("ALTER TABLE scanned_deliveries ADD COLUMN enrichment_json TEXT;");
         }
         if (!scanColumns.includes("enriched_at")) {
            await db.execAsync("ALTER TABLE scanned_deliveries ADD COLUMN enriched_at TEXT;");
         }
         if (!scanColumns.includes("delivery_event_id")) {
            await db.execAsync("ALTER TABLE scanned_deliveries ADD COLUMN delivery_event_id INTEGER;");
         }

         // delivery_stops migration
         const stopInfo = await db.getAllAsync<{ name: string }>("PRAGMA table_info(delivery_stops)");
         const stopColumns = stopInfo.map((c) => c.name.toLowerCase());

         if (!stopColumns.includes("local_id")) {
            await db.execAsync("ALTER TABLE delivery_stops ADD COLUMN local_id TEXT;");
            // Backfill local_id for legacy rows if any
            const legacyStops = await db.getAllAsync<{ id: number }>(
               "SELECT id FROM delivery_stops WHERE local_id IS NULL",
            );
            for (const ls of legacyStops) {
               await db.runAsync("UPDATE delivery_stops SET local_id = ? WHERE id = ?", [Crypto.randomUUID(), ls.id]);
            }
         }
         if (!stopColumns.includes("status")) {
            await db.execAsync("ALTER TABLE delivery_stops ADD COLUMN status TEXT NOT NULL DEFAULT 'pending';");
            await db.execAsync("ALTER TABLE delivery_stops ADD COLUMN retry_count INTEGER NOT NULL DEFAULT 0;");
            await db.execAsync("ALTER TABLE delivery_stops ADD COLUMN last_error TEXT;");
            await db.execAsync("ALTER TABLE delivery_stops ADD COLUMN last_sync_attempt_at TEXT;");
            await db.execAsync("ALTER TABLE delivery_stops ADD COLUMN synced_at TEXT;");
         }

         // delivery_photos migration
         const photoInfo = await db.getAllAsync<{ name: string }>("PRAGMA table_info(delivery_photos)");
         const photoColumns = photoInfo.map((c) => c.name.toLowerCase());
         if (!photoColumns.includes("cloud_url")) {
            await db.execAsync("ALTER TABLE delivery_photos ADD COLUMN cloud_url TEXT;");
            await db.execAsync("ALTER TABLE delivery_photos ADD COLUMN status TEXT NOT NULL DEFAULT 'pending';");
         }
         if (!photoColumns.includes("backend_synced_at")) {
            await db.execAsync("ALTER TABLE delivery_photos ADD COLUMN backend_synced_at TEXT;");
         }
      } catch (e) {
         console.error("Migration error handling failed:", e);
      }
   }
   return db;
}

export interface ScannedDelivery {
   id: number;
   hbl: string;
   scanned_at: string;
   status: "pending" | "synced" | "error";
   latitude: number | null;
   longitude: number | null;
   accuracy: number | null;
   photo_uri: string | null;
   stop_id: number | null;
   error_msg: string | null;
   synced_at: string | null;
   order_id: number | null;
   enrichment_json: string | null;
   enriched_at: string | null;
   delivery_event_id: number | null;
   /** Joined from delivery_stops when listing scans */
   stop_status?: DeliveryStop["status"] | null;
}

export interface DeliveryStop {
   id: number;
   local_id: string;
   created_at: string;
   latitude: number | null;
   longitude: number | null;
   accuracy: number | null;
   status: "pending" | "syncing" | "synced" | "partial" | "failed";
   retry_count: number;
   last_error: string | null;
   last_sync_attempt_at: string | null;
   synced_at: string | null;
}

export interface DeliveryPhoto {
   id: number;
   stop_id: number;
   photo_uri: string;
   cloud_url: string | null;
   status: "pending" | "uploaded" | "failed";
   backend_synced_at: string | null;
}

export interface GroupedStop extends DeliveryStop {
   photos: string[];
   scans: ScannedDelivery[];
}

/** Add only the HBL for later proof of delivery. Returns the new row ID if successful, null if duplicate. */
export async function addScanHbl(hbl: string): Promise<number | null> {
   const normalized = hbl.trim();
   if (!normalized || !isValidScannedHbl(normalized)) return null;

   const database = await getDB();
   const now = utcNowIso();
   try {
      const result = await database.runAsync(
         `INSERT INTO scanned_deliveries (hbl, scanned_at, status) VALUES (?, ?, 'pending')`,
         [normalized, now],
      );
      return result.lastInsertRowId;
   } catch (e: any) {
      if (e?.message?.includes("UNIQUE")) return null;
      throw e;
   }
}

/** Create a delivery stop with multiple photos and associate it with multiple parcels. */
export async function createStopWithPhotos(
   parcelIds: number[],
   location: { latitude: number; longitude: number; accuracy: number } | null,
   photoUris: string[],
): Promise<number> {
   const database = await getDB();
   const uniquePhotoUris = [...new Set(photoUris.filter(Boolean))];
   if (uniquePhotoUris.length === 0) {
      throw new Error('Add at least one delivery photo');
   }
   if (parcelIds.length === 0) {
      throw new Error('No packages linked to this delivery stop');
   }

   const placeholders = parcelIds.map(() => "?").join(",");
   const linked = await database.getAllAsync<{ id: number }>(
      `SELECT id FROM scanned_deliveries WHERE id IN (${placeholders}) AND stop_id IS NULL`,
      ...parcelIds,
   );
   if (linked.length === 0) {
      throw new Error('Packages already have proof or were removed. Scan again from Delivery.');
   }
   const linkedIds = linked.map((row) => row.id).filter((id) => Number.isFinite(id));
   if (linkedIds.length === 0) {
      throw new Error('No valid packages found for this stop.');
   }

   const localId = generateLocalId();
   const now = utcNowIso();
   const stopResult = location
      ? await database.runAsync(
           `INSERT INTO delivery_stops (local_id, created_at, latitude, longitude, accuracy, status) VALUES (?, ?, ?, ?, ?, 'pending')`,
           localId,
           now,
           location.latitude,
           location.longitude,
           location.accuracy,
        )
      : await database.runAsync(
           `INSERT INTO delivery_stops (local_id, created_at, status) VALUES (?, ?, 'pending')`,
           localId,
           now,
        );
   const stopId = stopResult.lastInsertRowId;
   if (!stopId) {
      throw new Error('Failed to create delivery stop');
   }

   // 2. Add photos
   for (const uri of uniquePhotoUris) {
      await database.runAsync(
         `INSERT INTO delivery_photos (stop_id, photo_uri, status) VALUES (?, ?, 'pending')`,
         stopId,
         uri,
      );
   }

   // 3. Link orphaned scans to this stop (omit null GPS binds — Android SQLite NPE)
   const linkPlaceholders = linkedIds.map(() => "?").join(",");
   const primaryPhotoUri = uniquePhotoUris[0];
   if (location) {
      await database.runAsync(
         `UPDATE scanned_deliveries SET 
        stop_id = ?, 
        latitude = ?, 
        longitude = ?, 
        accuracy = ?, 
        photo_uri = ? 
       WHERE id IN (${linkPlaceholders})`,
         stopId,
         location.latitude,
         location.longitude,
         location.accuracy,
         primaryPhotoUri,
         ...linkedIds,
      );
   } else {
      await database.runAsync(
         `UPDATE scanned_deliveries SET stop_id = ?, photo_uri = ? WHERE id IN (${linkPlaceholders})`,
         stopId,
         primaryPhotoUri,
         ...linkedIds,
      );
   }

   return stopId;
}

/** Legacy update function for backward compatibility if needed */
export async function updateBatchProof(
   ids: number[],
   location: { latitude: number; longitude: number; accuracy: number } | null,
   photo_uri: string,
): Promise<void> {
   await createStopWithPhotos(ids, location, [photo_uri]);
}

/** Get all local scanned deliveries */
export async function getLocalScans(): Promise<ScannedDelivery[]> {
   const database = await getDB();
   return database.getAllAsync<ScannedDelivery>(
      `SELECT s.*, st.status AS stop_status
       FROM scanned_deliveries s
       LEFT JOIN delivery_stops st ON st.id = s.stop_id
       ORDER BY s.scanned_at DESC`,
   );
}

/** Search local scans by HBL (offline-first). Empty query returns all. */
export async function searchLocalScans(query?: string): Promise<ScannedDelivery[]> {
   const database = await getDB();
   const trimmed = query?.trim();
   if (!trimmed) {
      return getLocalScans();
   }
   return database.getAllAsync<ScannedDelivery>(
      `SELECT s.*, st.status AS stop_status
       FROM scanned_deliveries s
       LEFT JOIN delivery_stops st ON st.id = s.stop_id
       WHERE s.hbl LIKE ? COLLATE NOCASE
       ORDER BY s.scanned_at DESC`,
      [`%${trimmed}%`],
   );
}

/** Mark rows as synced */
export async function markSynced(ids: number[]): Promise<void> {
   if (ids.length === 0) return;
   const database = await getDB();
   const now = utcNowIso();
   const placeholders = ids.map(() => "?").join(",");
   await database.runAsync(
      `UPDATE scanned_deliveries SET status = 'synced', synced_at = ? WHERE id IN (${placeholders})`,
      [now, ...ids],
   );
}

/** Mark a stop as synced and set finished timestamp */
export async function markStopSynced(stopId: number): Promise<void> {
   const database = await getDB();
   const now = utcNowIso();
   await database.runAsync(
      `UPDATE delivery_stops SET status = 'synced', synced_at = ?, last_error = NULL WHERE id = ?`,
      [now, stopId],
   );
   await database.runAsync(
      `UPDATE scanned_deliveries SET status = 'synced', synced_at = ? WHERE stop_id = ?`,
      [now, stopId],
   );

   const photos = await database.getAllAsync<DeliveryPhoto>(
      "SELECT * FROM delivery_photos WHERE stop_id = ?",
      [stopId],
   );
   for (const photo of photos) {
      if (!photo.cloud_url || !photo.photo_uri.startsWith("file://")) continue;
      await deleteLocalPhotoFile(photo.photo_uri);
      if (photo.photo_uri !== photo.cloud_url) {
         await database.runAsync("UPDATE delivery_photos SET photo_uri = ? WHERE id = ?", [
            photo.cloud_url,
            photo.id,
         ]);
      }
   }
}

export interface DeliveryLocation {
   latitude: number;
   longitude: number;
   accuracy: number;
}

/** Persist GPS on a stop and its linked scans before API sync. */
export async function updateStopLocation(stopId: number, location: DeliveryLocation): Promise<void> {
   const database = await getDB();
   await database.runAsync(
      `UPDATE delivery_stops SET latitude = ?, longitude = ?, accuracy = ? WHERE id = ?`,
      [location.latitude, location.longitude, location.accuracy, stopId],
   );
   await database.runAsync(
      `UPDATE scanned_deliveries SET latitude = ?, longitude = ?, accuracy = ? WHERE stop_id = ?`,
      [location.latitude, location.longitude, location.accuracy, stopId],
   );
}

/** Update the status and error tracking for a stop */
export async function markStopStatus(stopId: number, status: DeliveryStop["status"], error?: string): Promise<void> {
   const database = await getDB();
   const now = utcNowIso();
   // Android SQLite NPE when binding null — use SQL NULL literal instead
   if (error) {
      await database.runAsync(
         `UPDATE delivery_stops SET 
        status = ?, 
        last_error = ?, 
        retry_count = CASE WHEN ? = 'failed' THEN retry_count + 1 ELSE retry_count END,
        last_sync_attempt_at = ?
       WHERE id = ?`,
         status,
         error,
         status,
         now,
         stopId,
      );
   } else {
      await database.runAsync(
         `UPDATE delivery_stops SET 
        status = ?, 
        last_error = NULL, 
        retry_count = CASE WHEN ? = 'failed' THEN retry_count + 1 ELSE retry_count END,
        last_sync_attempt_at = ?
       WHERE id = ?`,
         status,
         status,
         now,
         stopId,
      );
   }
}

/** Persist DELIVERED event_id returned by POST /delivery/stops/sync. */
export async function saveDeliveryEventIds(
   entries: Array<{ hbl: string; event_id: number }>,
): Promise<void> {
   if (entries.length === 0) return;
   const database = await getDB();
   for (const entry of entries) {
      await database.runAsync(
         "UPDATE scanned_deliveries SET delivery_event_id = ? WHERE hbl = ?",
         entry.event_id,
         entry.hbl,
      );
   }
}

/** Mark a Cloudinary photo as attached on the backend (POST /delivery/stops/photos). */
export async function markPhotoAttachedToBackend(photoId: number): Promise<void> {
   const database = await getDB();
   await database.runAsync(
      "UPDATE delivery_photos SET backend_synced_at = ? WHERE id = ?",
      utcNowIso(),
      photoId,
   );
}

/** Mark a specific photo as uploaded with its cloud URL */
export async function markPhotoUploaded(photoId: number, cloudUrl: string): Promise<void> {
   const database = await getDB();
   const photo = await database.getFirstAsync<DeliveryPhoto>(
      "SELECT * FROM delivery_photos WHERE id = ?",
      [photoId],
   );
   const localUri =
      photo?.photo_uri?.startsWith("file://") && photo.photo_uri !== cloudUrl ? photo.photo_uri : null;

   await database.runAsync(
      `UPDATE delivery_photos SET cloud_url = ?, status = 'uploaded', photo_uri = ? WHERE id = ?`,
      [cloudUrl, cloudUrl, photoId],
   );

   if (localUri) {
      await deleteLocalPhotoFile(localUri);
   }
}

/** Mark a row as error */
export async function markError(id: number, msg: string): Promise<void> {
   const database = await getDB();
   await database.runAsync("UPDATE scanned_deliveries SET status = 'error', error_msg = ? WHERE id = ?", [msg, id]);
}

/** Load a single stop with photos and scans. */
export async function getStopById(stopId: number): Promise<GroupedStop | null> {
   const database = await getDB();
   const stop = await database.getFirstAsync<DeliveryStop>("SELECT * FROM delivery_stops WHERE id = ?", [stopId]);
   if (!stop) return null;

   const [photos, scans] = await Promise.all([
      database.getAllAsync<DeliveryPhoto>("SELECT * FROM delivery_photos WHERE stop_id = ?", [stopId]),
      database.getAllAsync<ScannedDelivery>("SELECT * FROM scanned_deliveries WHERE stop_id = ?", [stopId]),
   ]);

   return {
      ...stop,
      photos: photos.map((p) => p.photo_uri),
      photos_full: photos,
      scans,
   };
}

/** Recover stops stuck in syncing after an interrupted sync. */
export async function resetStaleSyncingStops(maxAgeMs = 10 * 60 * 1000): Promise<number> {
   const database = await getDB();
   const stale = await database.getAllAsync<DeliveryStop>(
      "SELECT * FROM delivery_stops WHERE status = 'syncing'",
   );
   let resetCount = 0;

   for (const stop of stale) {
      const lastAttempt = stop.last_sync_attempt_at ? parseStoredTimestamp(stop.last_sync_attempt_at).getTime() : 0;
      const isStale = !lastAttempt || Date.now() - lastAttempt > maxAgeMs;
      if (!isStale) continue;

      const hasPendingPhotos = await database.getFirstAsync<{ cnt: number }>(
         "SELECT COUNT(*) as cnt FROM delivery_photos WHERE stop_id = ? AND status != 'uploaded'",
         [stop.id],
      );
      const scansSynced = await database.getFirstAsync<{ cnt: number }>(
         "SELECT COUNT(*) as cnt FROM scanned_deliveries WHERE stop_id = ? AND status = 'pending'",
         [stop.id],
      );

      const nextStatus =
         (scansSynced?.cnt ?? 0) > 0
            ? "pending"
            : (hasPendingPhotos?.cnt ?? 0) > 0
              ? "partial"
              : "pending";
      await markStopStatus(stop.id, nextStatus, "Recovered from interrupted sync");
      resetCount++;
   }

   return resetCount;
}

/** Get all pending stops (stops not fully synced or with partial errors) */
export async function getPendingStops(): Promise<GroupedStop[]> {
   const database = await getDB();
   const stops = await database.getAllAsync<DeliveryStop>(
      `SELECT DISTINCT s.* FROM delivery_stops s
     LEFT JOIN delivery_photos p ON p.stop_id = s.id
     WHERE s.status IN ('pending', 'failed', 'partial', 'syncing')
        OR (s.status = 'synced' AND p.status != 'uploaded')
     ORDER BY s.created_at ASC`,
   );

   const results: GroupedStop[] = [];
   for (const stop of stops) {
      const [photos, scans] = await Promise.all([
         database.getAllAsync<DeliveryPhoto>("SELECT * FROM delivery_photos WHERE stop_id = ?", [stop.id]),
         database.getAllAsync<ScannedDelivery>("SELECT * FROM scanned_deliveries WHERE stop_id = ?", [stop.id]),
      ]);
      results.push({
         ...stop,
         photos: photos.map((p) => p.photo_uri),
         photos_full: photos,
         scans,
      });
   }
   return results;
}

/** Synced stops that have Cloudinary URLs but may never have reached the backend. */
export async function getSyncedStopIdsWithCloudPhotos(): Promise<number[]> {
   const database = await getDB();
   const rows = await database.getAllAsync<{ id: number }>(
      `SELECT DISTINCT s.id FROM delivery_stops s
     INNER JOIN delivery_photos p ON p.stop_id = s.id
     WHERE s.status = 'synced'
       AND p.status = 'uploaded'
       AND p.cloud_url IS NOT NULL`,
   );
   return rows.map((row) => row.id);
}

export interface GroupedStop extends DeliveryStop {
   photos: string[]; // for UI compatibility
   photos_full: DeliveryPhoto[];
   scans: ScannedDelivery[];
}

/** Get all stops with their scans and photos */
export async function getAllStops(): Promise<GroupedStop[]> {
   const database = await getDB();

   // 1. Get all stops
   const stops = await database.getAllAsync<DeliveryStop>("SELECT * FROM delivery_stops ORDER BY created_at DESC");

   const groupedStops: GroupedStop[] = [];

   for (const stop of stops) {
      const [photos, scans] = await Promise.all([
         database.getAllAsync<DeliveryPhoto>("SELECT * FROM delivery_photos WHERE stop_id = ?", [stop.id]),
         database.getAllAsync<ScannedDelivery>("SELECT * FROM scanned_deliveries WHERE stop_id = ?", [stop.id]),
      ]);

      groupedStops.push({
         ...stop,
         photos: photos.map((p) => p.photo_uri),
         photos_full: photos,
         scans: scans,
      });
   }

   // Also get "orphan" scans (no stop_id)
   const orphanScans = await database.getAllAsync<ScannedDelivery>(
      "SELECT * FROM scanned_deliveries WHERE stop_id IS NULL ORDER BY scanned_at DESC",
   );

   if (orphanScans.length > 0) {
      // Add a virtual stop for orphan scans or just treat them specially
      // For now, let's keep it simple and focus on stops
   }

   return groupedStops;
}

/** Get orphan scans (no stop_id) for the current delivery batch. */
export async function getOrphanedScans(): Promise<ScannedDelivery[]> {
   const database = await getDB();
   return database.getAllAsync<ScannedDelivery>(
      "SELECT * FROM scanned_deliveries WHERE stop_id IS NULL ORDER BY scanned_at ASC",
   );
}

/** Remove a scan that has not been linked to proof yet (current delivery batch only). */
export async function removeOrphanScan(scanId: number): Promise<boolean> {
   const database = await getDB();
   const result = await database.runAsync(
      "DELETE FROM scanned_deliveries WHERE id = ? AND stop_id IS NULL",
      scanId,
   );
   return (result.changes ?? 0) > 0;
}

/** Get IDs of scans that have not been assigned to a stop yet (orphaned scans) */
export async function getOrphanedScanIds(): Promise<number[]> {
   const scans = await getOrphanedScans();
   return scans.map((scan) => scan.id);
}

/** Get parcel counts by status */
export async function getParcelStats(): Promise<{ total: number; pending: number; synced: number; error: number }> {
   const database = await getDB();
   const rows = await database.getAllAsync<{ status: string; cnt: number }>(
      "SELECT status, COUNT(*) as cnt FROM scanned_deliveries GROUP BY status",
   );
   const stats = { total: 0, pending: 0, synced: 0, error: 0 };
   for (const r of rows) {
      stats[r.status as keyof typeof stats] = r.cnt;
      stats.total += r.cnt;
   }
   return stats;
}

/** Get stop counts by status */
export async function getStopStats(): Promise<{ total: number; pending: number; synced: number; error: number }> {
   const stops = await getAllStops();
   const stats = { total: stops.length, pending: 0, synced: 0, error: 0 };

   for (const stop of stops) {
      const hasPending = stop.scans.some((s) => s.status === "pending");
      const hasError = stop.scans.some((s) => s.status === "error");
      const allSynced = stop.scans.length > 0 && stop.scans.every((s) => s.status === "synced" || s.status === "error");

      // A stop is pending if it has any pending scans
      if (hasPending) {
         stats.pending++;
      }
      // A stop is in error if it has NO pending scans but HAS error scans
      else if (hasError) {
         stats.error++;
      }
      // A stop is synced if all its scans are either synced or errors (processed)
      else if (allSynced) {
         stats.synced++;
      }
   }
   return stats;
}

/** Clear all synced records */
export async function clearSynced(): Promise<void> {
   const database = await getDB();
   await database.runAsync("DELETE FROM scanned_deliveries WHERE status = 'synced'");
}

/** Clear all records (reset) */
export async function clearAll(): Promise<void> {
   const database = await getDB();
   const photos = await database.getAllAsync<Pick<DeliveryPhoto, "photo_uri">>(
      "SELECT photo_uri FROM delivery_photos",
   );
   await deleteLocalPhotoFiles(photos.map((photo) => photo.photo_uri));
   await database.runAsync("DELETE FROM delivery_photos");
   await database.runAsync("DELETE FROM delivery_stops");
   await database.runAsync("DELETE FROM scanned_deliveries");
}
/** Get a single local scan by HBL (case-insensitive, trims stored value). */
export async function getScanByHbl(hbl: string): Promise<ScannedDelivery | null> {
   const database = await getDB();
   const normalized = hbl.trim();
   if (!normalized) return null;

   return database.getFirstAsync<ScannedDelivery>(
      "SELECT * FROM scanned_deliveries WHERE TRIM(hbl) = ? COLLATE NOCASE",
      [normalized],
   );
}

/** Get all photos for a given HBL from the local database. */
export async function getPhotosByHbl(hbl: string): Promise<string[]> {
   const scan = await getScanByHbl(hbl);
   if (!scan) return [];

   if (scan.stop_id) {
      const database = await getDB();
      const photos = await database.getAllAsync<DeliveryPhoto>(
         "SELECT * FROM delivery_photos WHERE stop_id = ? ORDER BY id ASC",
         [scan.stop_id],
      );
      return dedupePhotoUrls(photos.map((p) => p.cloud_url || p.photo_uri));
   }

   return scan.photo_uri ? [scan.photo_uri] : [];
}
/** Resolve delivery coordinates from scan row or linked stop. */
export async function getDeliveryLocationForScan(
   scan: ScannedDelivery,
): Promise<{ latitude: number; longitude: number } | null> {
   if (scan.latitude != null && scan.longitude != null) {
      return { latitude: scan.latitude, longitude: scan.longitude };
   }

   if (!scan.stop_id) return null;

   const database = await getDB();
   const stop = await database.getFirstAsync<{ latitude: number | null; longitude: number | null }>(
      "SELECT latitude, longitude FROM delivery_stops WHERE id = ?",
      scan.stop_id,
   );
   if (stop?.latitude == null || stop?.longitude == null) return null;
   return { latitude: stop.latitude, longitude: stop.longitude };
}

/** Get delivery location (lat, lng) for a given HBL. */
export async function getLocationByHbl(hbl: string): Promise<{ latitude: number; longitude: number } | null> {
   const scan = await getScanByHbl(hbl);
   if (!scan) return null;
   return getDeliveryLocationForScan(scan);
}

/** Save server tracking snapshot after successful sync. */
export async function saveEnrichment(hbl: string, data: TrackingResponse): Promise<void> {
   const scan = await getScanByHbl(hbl);
   if (!scan) return;

   const database = await getDB();
   const orderId = data.orderId ?? data.order_id ?? data.order?.id;
   const now = utcNowIso();
   const enrichmentJson = JSON.stringify(data);
   // Android SQLite NPE when binding null order_id
   if (orderId != null) {
      await database.runAsync(
         `UPDATE scanned_deliveries SET order_id = ?, enrichment_json = ?, enriched_at = ? WHERE id = ?`,
         orderId,
         enrichmentJson,
         now,
         scan.id,
      );
   } else {
      await database.runAsync(
         `UPDATE scanned_deliveries SET enrichment_json = ?, enriched_at = ? WHERE id = ?`,
         enrichmentJson,
         now,
         scan.id,
      );
   }
}

/** Queue stats for delivery UI indicators. */
export async function getDeliveryQueueStats(): Promise<{
   orphans: number;
   pendingStops: number;
   errorStops: number;
}> {
   const database = await getDB();
   const orphanRow = await database.getFirstAsync<{ cnt: number }>(
      "SELECT COUNT(*) as cnt FROM scanned_deliveries WHERE stop_id IS NULL",
   );
   const stopStats = await getStopStats();
   return {
      orphans: orphanRow?.cnt ?? 0,
      pendingStops: stopStats.pending,
      errorStops: stopStats.error,
   };
}
