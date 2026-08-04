import { useQuery } from "@tanstack/react-query";
import api from "../services/api";
import { TrackingResponse } from "../data/types";
import { normalizeTrackingResponse } from "../lib/normalize-tracking";
import { normalizeTrackingHbl } from "../lib/normalize-hbl";
import { withTimeout } from "../lib/with-timeout";

export const packageKeys = {
   all: ["packages"] as const,
   tracking: (orderId: string) => [...packageKeys.all, "tracking", orderId] as const,
   order: (orderId: number) => ["orders", orderId] as const,
};

const TRACKING_LOOKUP_TIMEOUT_MS = 10_000;

/** API-first lookup for Scan tab and History items without a local scan. */
export const useScanLookup = (rawHbl: string | string[] | undefined | null) => {
   const hbl = normalizeTrackingHbl(rawHbl);

   return useQuery<TrackingResponse>({
      queryKey: packageKeys.tracking(hbl),
      queryFn: async (): Promise<TrackingResponse> => {
         const apiData = normalizeTrackingResponse(
            await withTimeout(api.tracking.lookup(hbl), TRACKING_LOOKUP_TIMEOUT_MS, "Tracking lookup"),
         );
         if (apiData?.parcels?.length) {
            return { ...apiData, isLocalOnly: false };
         }
         throw new Error("Package not found");
      },
      enabled: !!hbl,
      staleTime: 0,
      refetchOnMount: true,
      retry: (failureCount) => failureCount < 2,
   });
};

/** @deprecated Use useScanLookup for API lookup or useLocalDeliveryDetail for delivery items */
export const useParcelTracking = useScanLookup;

export const useOrderDetails = (orderId?: number) => {
   return useQuery({
      queryKey: packageKeys.order(orderId ?? 0),
      queryFn: () => api.orders.getById(orderId!),
      enabled: !!orderId && orderId > 0,
   });
};
