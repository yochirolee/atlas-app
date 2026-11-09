import { useMemo } from 'react';
import { useQuery, type QueryClient } from '@tanstack/react-query';
import api from '../services/api';
import { parseStoredTimestamp } from '../lib/parse-timestamp';
import { normalizeTrackingResponse } from '../lib/normalize-tracking';
import { searchLocalScans, type ScannedDelivery } from '../services/delivery-db';
import { isOnline as checkNetworkOnline } from '../services/delivery-sync';
import type { ParcelStatus } from '../data/types';

export type ParcelSearchIn = 'description' | 'customer' | 'receiver' | 'order_id' | 'hbl';

export type ParcelListRow = {
  id: string | number;
  tracking_number: string;
  status: string;
  scanned_at?: string;
  isLocal?: boolean;
  order_id?: number;
  stop_id?: number | null;
  stop_status?: string | null;
  /** Local-only sync queue label (not a destination city). */
  syncLabel?: string;
  description?: string;
  order?: {
    id?: number;
    customer?: { name?: string };
    receiver?: {
      city?: string | { name?: string };
      province?: string | { name?: string };
    };
    agency?: string;
  };
  [key: string]: unknown;
};

export type ParcelListResult = {
  rows: ParcelListRow[];
  total: number;
  hasLocal: boolean;
  hasApi: boolean;
};

/**
 * Infer which backend query param to use (see GET /parcels filters):
 * hbl | q, order_id, description, customer, receiver
 */
export function inferParcelSearchIn(searchQuery: string): ParcelSearchIn {
  const trimmed = searchQuery.trim();
  if (trimmed === '') return 'description';
  if (/^\d+$/.test(trimmed)) return 'order_id';
  if (/^[A-Za-z0-9]+$/.test(trimmed) && /\d/.test(trimmed) && /[A-Za-z]/.test(trimmed)) {
    return 'hbl';
  }
  if (/[A-Za-zÀ-ÿ]/.test(trimmed)) return 'customer';
  return 'description';
}

export const parcelKeys = {
  all: ['parcels'] as const,
  local: (searchQuery: string) => [...parcelKeys.all, 'local', searchQuery] as const,
  api: (
    searchQuery: string,
    page: number,
    limit: number,
    status?: ParcelStatus,
    searchIn?: ParcelSearchIn,
  ) => [...parcelKeys.all, 'api', searchQuery, page, limit, status, searchIn] as const,
  search: (
    searchQuery: string,
    page: number,
    limit: number,
    status?: ParcelStatus,
    searchIn?: ParcelSearchIn,
  ) => [...parcelKeys.all, 'search', searchQuery, page, limit, status, searchIn] as const,
};

/** Refresh SQLite-backed rows only — avoids hammering GET /parcels on every sync tick. */
export function invalidateLocalParcelQueries(queryClient: QueryClient): void {
  queryClient.invalidateQueries({ queryKey: [...parcelKeys.all, 'local'] });
}

/** User-initiated refresh: local + API list. */
export function invalidateAllParcelQueries(queryClient: QueryClient): void {
  queryClient.invalidateQueries({ queryKey: parcelKeys.all });
}

function mapLocalStatus(scan: ScannedDelivery): string {
  if (scan.status === 'error' || scan.stop_status === 'failed') return 'ERROR';
  if (scan.stop_status === 'syncing') return 'SYNCING';
  if (scan.status === 'synced') return 'DELIVERED';
  if (!scan.stop_id) return 'PENDING_SYNC';
  if (scan.stop_status === 'partial') return 'PENDING_SYNC';
  if (scan.status === 'pending' || scan.stop_status === 'pending') return 'PENDING_SYNC';
  return 'PENDING_SYNC';
}

function localStatusLabel(scan: ScannedDelivery): string {
  if (scan.status === 'error' || scan.stop_status === 'failed') {
    return scan.error_msg ?? 'Error al sincronizar';
  }
  if (scan.stop_status === 'syncing') return 'Sincronizando…';
  if (scan.status === 'synced' && scan.stop_status === 'partial') return 'Entregado · fotos pendientes';
  if (scan.status === 'synced') return 'Entregado';
  if (scan.stop_status === 'partial') return 'Sync parcial — fotos pendientes';
  if (!scan.stop_id) return 'Sin comprobante de entrega';
  return 'Pendiente de sync';
}

/** Local rows that should stay visible even when the same HBL exists on the server. */
function isLocalPendingDisplay(row: ParcelListRow): boolean {
  if (!row.isLocal) return false;
  const status = (row.status || '').toUpperCase();
  return status !== 'DELIVERED';
}

function parseLocalEnrichment(scan: ScannedDelivery): {
  orderId: number | null;
  city: string | null;
  province: string | null;
  description: string | null;
  customer: string | null;
} {
  const fromScan = scan.order_id != null && scan.order_id > 0 ? scan.order_id : null;
  if (!scan.enrichment_json) {
    return { orderId: fromScan, city: null, province: null, description: null, customer: null };
  }
  try {
    const data = normalizeTrackingResponse(JSON.parse(scan.enrichment_json));
    const orderId =
      fromScan ??
      data.orderId ??
      data.order_id ??
      (typeof data.order?.id === 'number' ? data.order.id : null);
    const receiverCity = data.order?.receiver?.city;
    const receiverProvince = data.order?.receiver?.province;
    const city =
      (typeof receiverCity === 'object' ? receiverCity?.name : receiverCity) ??
      (typeof data.city === 'string' ? data.city : null);
    const province =
      (typeof receiverProvince === 'object' ? receiverProvince?.name : receiverProvince) ??
      (typeof data.province === 'string' ? data.province : null);
    const raw = data as { description?: unknown; parcels?: Array<{ description?: string }> };
    const description =
      typeof raw.description === 'string'
        ? raw.description
        : typeof raw.parcels?.[0]?.description === 'string'
          ? raw.parcels[0].description
          : null;
    const customer =
      typeof data.order?.customer?.name === 'string' ? data.order.customer.name : null;
    return {
      orderId: orderId ?? null,
      city: city ?? null,
      province: province ?? null,
      description: description ?? null,
      customer,
    };
  } catch {
    return { orderId: fromScan, city: null, province: null, description: null, customer: null };
  }
}

export function formatLocalScans(localScans: ScannedDelivery[]): ParcelListRow[] {
  return localScans.map((scan) => {
    const enriched = parseLocalEnrichment(scan);
    const receiver =
      enriched.city || enriched.province
        ? {
            ...(enriched.city ? { city: enriched.city } : {}),
            ...(enriched.province ? { province: enriched.province } : {}),
          }
        : undefined;
    return {
      id: `local-${scan.id}`,
      tracking_number: scan.hbl,
      status: mapLocalStatus(scan),
      scanned_at: scan.scanned_at,
      isLocal: true,
      order_id: enriched.orderId ?? undefined,
      stop_id: scan.stop_id,
      stop_status: scan.stop_status,
      syncLabel: localStatusLabel(scan),
      description: enriched.description ?? undefined,
      order: {
        id: enriched.orderId ?? undefined,
        customer: enriched.customer ? { name: enriched.customer } : { name: 'Entrega local' },
        receiver,
        agency: 'Este dispositivo',
      },
    };
  });
}

function mergeLocalAndApi(
  localRows: ParcelListRow[],
  apiRows: unknown[],
  apiTotal: number,
): ParcelListResult {
  const pendingLocals = localRows.filter(isLocalPendingDisplay);
  const pendingHbls = new Set(pendingLocals.map((row) => row.tracking_number));

  const apiHbls = new Set(
    apiRows.map((row: any) => row.tracking_number ?? row.hbl).filter(Boolean),
  );

  const apiFiltered = apiRows.filter((row: any) => {
    const hbl = row.tracking_number ?? row.hbl;
    return !pendingHbls.has(hbl);
  });

  const syncedLocalsNotInApi = localRows.filter(
    (row) => !isLocalPendingDisplay(row) && !apiHbls.has(row.tracking_number),
  );

  const merged = [...pendingLocals, ...syncedLocalsNotInApi, ...apiFiltered].sort((a: any, b: any) => {
    const dateA = parseStoredTimestamp(a.scanned_at || a.created_at).getTime();
    const dateB = parseStoredTimestamp(b.scanned_at || b.created_at).getTime();
    return dateB - dateA;
  }) as ParcelListRow[];

  return {
    rows: merged,
    total: apiTotal + pendingLocals.length + syncedLocalsNotInApi.length,
    hasLocal: localRows.length > 0,
    hasApi: apiFiltered.length > 0,
  };
}

function dedupeParcelRows(rows: unknown[]): unknown[] {
  const seen = new Set<string>();
  return rows.filter((row: any) => {
    const key = String(row.tracking_number ?? row.hbl ?? row.id ?? '');
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

async function fetchApiParcels(
  searchQuery: string,
  page: number,
  limit: number,
  status?: ParcelStatus,
  searchIn?: ParcelSearchIn,
): Promise<{ rows: unknown[]; total: number }> {
  const resolvedSearchIn = searchIn ?? inferParcelSearchIn(searchQuery);
  const trimmed = searchQuery.trim();
  const nameSearch = !searchIn && resolvedSearchIn === 'customer' && trimmed;

  if (nameSearch) {
    const [byCustomer, byReceiver] = await Promise.all([
      api.parcels.search(searchQuery, page, limit, status, 'customer'),
      api.parcels.search(searchQuery, page, limit, status, 'receiver'),
    ]);
    const rows = dedupeParcelRows([...(byCustomer?.rows ?? []), ...(byReceiver?.rows ?? [])]);
    return { rows, total: rows.length };
  }

  const apiResult = await api.parcels.search(searchQuery, page, limit, status, resolvedSearchIn);
  return {
    rows: apiResult?.rows ?? [],
    total: apiResult?.total ?? 0,
  };
}

/** True when we should hit the API (online + list view or no local search hits). */
function shouldFetchApi(searchQuery: string, localCount: number, online: boolean): boolean {
  if (!online) return false;
  const trimmed = searchQuery.trim();
  if (!trimmed) return true;
  return localCount === 0;
}

export const useParcels = {
  search: (
    searchQuery: string,
    page: number,
    limit: number,
    status?: ParcelStatus,
    searchIn?: ParcelSearchIn,
  ) => {
    const resolvedSearchIn = searchIn ?? inferParcelSearchIn(searchQuery);

    const onlineQuery = useQuery({
      queryKey: [...parcelKeys.all, 'online'],
      queryFn: (): Promise<boolean> => checkNetworkOnline(),
      staleTime: 15_000,
    });

    const online = onlineQuery.data === true;

    const localQuery = useQuery({
      queryKey: parcelKeys.local(searchQuery),
      queryFn: () => searchLocalScans(searchQuery),
      staleTime: 30_000,
    });

    const localRows = useMemo(
      () => formatLocalScans(localQuery.data ?? []),
      [localQuery.data],
    );

    const fetchApi = shouldFetchApi(searchQuery, localRows.length, online);

    const apiQuery = useQuery({
      queryKey: parcelKeys.api(searchQuery, page, limit, status, resolvedSearchIn),
      queryFn: () => fetchApiParcels(searchQuery, page, limit, status, resolvedSearchIn),
      enabled: fetchApi && localQuery.isSuccess,
      staleTime: 1000 * 60 * 5,
      refetchOnMount: false,
    });

    const data = useMemo((): ParcelListResult | undefined => {
      if (!localQuery.isSuccess) return undefined;

      if (!fetchApi) {
        return {
          rows: localRows,
          total: localRows.length,
          hasLocal: localRows.length > 0,
          hasApi: false,
        };
      }

      if (apiQuery.isSuccess && apiQuery.data) {
        return mergeLocalAndApi(localRows, apiQuery.data.rows, apiQuery.data.total);
      }

      return {
        rows: localRows,
        total: localRows.length,
        hasLocal: localRows.length > 0,
        hasApi: false,
      };
    }, [localQuery.isSuccess, localRows, fetchApi, apiQuery.isSuccess, apiQuery.data]);

    const refetch = async (): Promise<void> => {
      await Promise.all([
        localQuery.refetch(),
        fetchApi ? apiQuery.refetch() : Promise.resolve(),
      ]);
    };

    return {
      data,
      isLoading: localQuery.isLoading,
      isFetching: localQuery.isFetching || apiQuery.isFetching,
      isError: localQuery.isError,
      refetch,
      online,
    };
  },
};
