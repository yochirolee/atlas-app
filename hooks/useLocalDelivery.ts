import { useQuery } from '@tanstack/react-query';
import { searchLocalScans, getScanByHbl } from '../services/delivery-db';
import { formatLocalScans } from './useParcels';
import { buildDeliveryDetail } from '../lib/delivery-detail';
import { normalizeTrackingHbl } from '../lib/normalize-hbl';
import type { TrackingResponse } from '../data/types';

export const localDeliveryKeys = {
  all: ['local-delivery'] as const,
  list: (search: string) => [...localDeliveryKeys.all, 'list', search] as const,
  detail: (hbl: string) => [...localDeliveryKeys.all, 'detail', hbl] as const,
  hasScan: (hbl: string) => [...localDeliveryKeys.all, 'has-scan', hbl] as const,
};

export function useLocalDeliveries(searchQuery: string) {
  return useQuery({
    queryKey: localDeliveryKeys.list(searchQuery),
    queryFn: () => searchLocalScans(searchQuery),
    select: (scans) => formatLocalScans(scans),
    staleTime: 0,
  });
}

export function useLocalDeliveryDetail(rawHbl: string | string[] | undefined | null) {
  const hbl = normalizeTrackingHbl(rawHbl);

  return useQuery<TrackingResponse | null>({
    queryKey: localDeliveryKeys.detail(hbl),
    queryFn: () => buildDeliveryDetail(hbl),
    enabled: !!hbl,
    staleTime: 0,
  });
}

export function useHasLocalScan(rawHbl: string | string[] | undefined | null) {
  const hbl = normalizeTrackingHbl(rawHbl);

  return useQuery<boolean>({
    queryKey: localDeliveryKeys.hasScan(hbl),
    queryFn: async () => (await getScanByHbl(hbl)) != null,
    enabled: !!hbl,
    staleTime: 0,
  });
}
