import AsyncStorage from "@react-native-async-storage/async-storage";

export const RECEIVE_ERROR_REASONS = {
   not_in_dispatch: "not_in_dispatch",
   no_parcel_data: "no_parcel_data",
   already_received: "already_received",
   duplicate: "duplicate",
   invalid_format: "invalid_format",
} as const;

export type ReceiveErrorReason = (typeof RECEIVE_ERROR_REASONS)[keyof typeof RECEIVE_ERROR_REASONS];

export interface ReceiveDraftScan {
   tracking_number: string;
   scanned_at: number;
   expected: boolean | null;
   kind: "valid" | "error";
   error_reason?: ReceiveErrorReason;
   description?: string;
   weight?: string;
   agency_name?: string;
}

interface ReceiveDraft {
   dispatchId: number | null;
   scans: ReceiveDraftScan[];
   updatedAt: number;
}

function draftKey(dispatchId: number | null): string {
   return dispatchId != null ? `dispatch-receive-draft:${dispatchId}` : "dispatch-receive-draft:free";
}

function normalizeScan(raw: Partial<ReceiveDraftScan>): ReceiveDraftScan | null {
   if (typeof raw?.tracking_number !== "string" || raw.tracking_number.length === 0) return null;

   const kind: "valid" | "error" =
      raw.kind === "valid" || raw.kind === "error"
         ? raw.kind
         : raw.expected === false
           ? "error"
           : "valid";

   return {
      tracking_number: raw.tracking_number,
      scanned_at: typeof raw.scanned_at === "number" ? raw.scanned_at : Date.now(),
      expected: raw.expected ?? null,
      kind,
      error_reason: raw.error_reason,
      description: raw.description,
      weight: raw.weight,
      agency_name: raw.agency_name,
   };
}

export function parseScanWeight(weight?: string | number | null): number {
   if (weight == null || weight === "") return 0;
   const n = typeof weight === "number" ? weight : parseFloat(String(weight).replace(/,/g, "").replace(/[^\d.-]/g, ""));
   return Number.isFinite(n) ? n : 0;
}

export function formatTotalWeight(scans: ReceiveDraftScan[]): string {
   const total = scans.reduce((sum, s) => sum + parseScanWeight(s.weight), 0);
   if (total <= 0) return "—";
   return Number.isInteger(total) ? `${total}` : total.toFixed(1);
}

/** Pull weight from common API field shapes on dispatch/tracking payloads. */
export function extractParcelWeight(source: any): string | undefined {
   if (!source || typeof source !== "object") return undefined;
   const candidates = [
      source.weight,
      source.Weight,
      source.weight_lb,
      source.weight_lbs,
      source.lbs,
      source.lb,
      source.gross_weight,
      source.net_weight,
      source.declared_weight,
      source.parcel?.weight,
      source.parcel_weight,
      source.order?.weight,
      source.data?.weight,
   ];
   for (const value of candidates) {
      if (value == null || value === "") continue;
      const asString = String(value).trim();
      if (!asString || asString === "null" || asString === "undefined") continue;
      if (parseScanWeight(asString) <= 0 && !/^\d/.test(asString)) continue;
      return asString;
   }
   return undefined;
}

export function extractParcelDescription(source: any): string | undefined {
   if (!source || typeof source !== "object") return undefined;
   const value = source.description ?? source.Description ?? source.parcel?.description;
   if (value == null || value === "") return undefined;
   return String(value);
}

export function extractAgencyName(source: any): string | undefined {
   if (!source || typeof source !== "object") return undefined;
   if (typeof source.agency === "string" && source.agency.trim()) return source.agency.trim();
   if (source.agency?.name) return String(source.agency.name);
   if (source.agency_name) return String(source.agency_name);
   return undefined;
}

/** Index parcels by both tracking_number and hbl so scans resolve either way. */
export function indexParcelsByTracking(rows: any[]): Map<string, any> {
   const map = new Map<string, any>();
   for (const row of rows) {
      const tracking = String(row?.tracking_number || "").trim().toUpperCase();
      const hbl = String(row?.hbl || "").trim().toUpperCase();
      if (tracking) map.set(tracking, row);
      if (hbl) map.set(hbl, row);
   }
   return map;
}

export function errorReasonLabel(reason?: ReceiveErrorReason): string {
   switch (reason) {
      case "not_in_dispatch":
         return "Not in this dispatch";
      case "no_parcel_data":
         return "No parcel data / HBL";
      case "already_received":
         return "Already received";
      case "duplicate":
         return "Already scanned";
      case "invalid_format":
         return "Invalid tracking format";
      default:
         return "Scan error";
   }
}

export async function loadReceiveDraft(dispatchId: number | null): Promise<ReceiveDraftScan[]> {
   const raw = await AsyncStorage.getItem(draftKey(dispatchId));
   if (!raw) return [];

   const parsed = JSON.parse(raw) as ReceiveDraft;
   if (!Array.isArray(parsed?.scans)) return [];
   return parsed.scans.map(normalizeScan).filter((s): s is ReceiveDraftScan => s != null);
}

export interface ReceiveDraftSummary {
   dispatchId: number | null;
   scans: ReceiveDraftScan[];
   validCount: number;
   updatedAt: number;
}

function parseDraftSummary(key: string, raw: string): ReceiveDraftSummary | null {
   try {
      const parsed = JSON.parse(raw) as ReceiveDraft;
      const scans = Array.isArray(parsed?.scans)
         ? parsed.scans.map(normalizeScan).filter((s): s is ReceiveDraftScan => s != null)
         : [];
      if (scans.length === 0) return null;

      const updatedAt = typeof parsed.updatedAt === "number" ? parsed.updatedAt : 0;
      const fromKey = key.replace("dispatch-receive-draft:", "");
      const dispatchId =
         parsed.dispatchId != null
            ? parsed.dispatchId
            : fromKey === "free"
              ? null
              : Number.parseInt(fromKey, 10) || null;

      return {
         dispatchId,
         scans,
         validCount: scans.filter((s) => s.kind === "valid").length,
         updatedAt,
      };
   } catch {
      return null;
   }
}

/** All in-progress local receive drafts (with at least one scan). */
export async function listReceiveDrafts(): Promise<ReceiveDraftSummary[]> {
   const keys = await AsyncStorage.getAllKeys();
   const draftKeys = keys.filter((key) => key.startsWith("dispatch-receive-draft:"));
   if (draftKeys.length === 0) return [];

   const pairs = await AsyncStorage.multiGet(draftKeys);
   const drafts: ReceiveDraftSummary[] = [];

   for (const [key, raw] of pairs) {
      if (!raw) continue;
      const summary = parseDraftSummary(key, raw);
      if (summary) drafts.push(summary);
   }

   return drafts.sort((a, b) => b.updatedAt - a.updatedAt);
}

/** Most recent in-progress receive draft (with at least one scan), if any. */
export async function findActiveReceiveDraft(): Promise<ReceiveDraftSummary | null> {
   const drafts = await listReceiveDrafts();
   return drafts[0] ?? null;
}

export async function saveReceiveDraft(dispatchId: number | null, scans: ReceiveDraftScan[]): Promise<void> {
   if (scans.length === 0) {
      await AsyncStorage.removeItem(draftKey(dispatchId));
      return;
   }

   const draft: ReceiveDraft = {
      dispatchId,
      scans,
      updatedAt: Date.now(),
   };
   await AsyncStorage.setItem(draftKey(dispatchId), JSON.stringify(draft));
}

export async function clearReceiveDraft(dispatchId: number | null): Promise<void> {
   await AsyncStorage.removeItem(draftKey(dispatchId));
}
