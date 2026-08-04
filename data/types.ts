import { z } from "zod";

export const agencySchema = z.object({
   id: z.number().optional(),
   name: z.string(),
});
export type Agency = z.infer<typeof agencySchema>;

export const userSchema = z.object({
   id: z.number().optional(),
   email: z.string().email(),
   name: z.string(),
   agency_id: z.number().optional(),
});
export type User = z.infer<typeof userSchema>;

export type Customer = any;
export type Receiver = any;
export type Customs = any;
export type Provider = any;
export type Service = any;
export type ShippingRate = any;
export type Order = any;
export type Payment = any;
export type Product = any;
export type Discount = any;
export type ParcelStatus = string;
export type FinancialDashboard = any;
export type DailyClosing = any;
export type DispatchPaymentCreate = any;
export type Port = any;
export type ShippingLine = any;

// Tracking / Packages
export interface TrackingEvent {
   locationId?: number;
   updatedAt?: string;
   timestamp?: string;
   created_at?: string;
   location?: string | null;
   status?: string;
   statusCode?: string;
   statusName?: string;
   status_details?: string;
   statusDescription?: string;
   notes?: string | null;
   latitude?: string | number | null;
   longitude?: string | number | null;
   photos?: Array<string | { url?: string; id?: number }>;
}

export interface TrackingParcel {
   hbl: string;
   tracking_number?: string;
   weight: string;
   description: string;
   status?: string;
   events: TrackingEvent[];
   photos?: string[];
   latitude?: string | number;
   longitude?: string | number;
}

export interface TrackingParty {
   id?: number | string;
   name?: string;
   first_name?: string;
   last_name?: string;
   second_last_name?: string;
   phone?: string | null;
   mobile?: string | null;
   email?: string;
   address?: string;
   street?: string;
   ci?: string;
   passport?: string;
   municipality?: string | { name?: string };
   city?: string | { name?: string };
   province?: string | { name?: string };
   country?: string | { name?: string };
   zip?: string;
   postal_code?: string;
   company?: string;
   notes?: string;
   [key: string]: unknown;
}

export interface TrackingOrder {
   id?: number;
   customer?: TrackingParty;
   receiver?: TrackingParty;
}

export interface TrackingResponse {
   invoiceId?: number;
   orderId?: number;
   order_id?: number;
   agency: string;
   province: string | { name: string };
   city: string | { name: string };
   status?: string;
   weight?: string;
   order?: TrackingOrder;
   parcels: TrackingParcel[];
   /** True when data comes from local SQLite (offline or not yet on server). */
   isLocalOnly?: boolean;
}

/** POST /delivery/stops/sync — mark DELIVERED (photos optional, often []). */
export interface DeliverySyncDeliveryEntry {
   hbl: string;
   parcel_id: number;
   event_id: number;
}

export interface DeliverySyncResponse {
   updated?: string[];
   not_found?: string[];
   already_delivered?: string[];
   deliveries?: DeliverySyncDeliveryEntry[];
   photos_attached?: string[];
}

/** POST /delivery/stops/photos — attach Cloudinary URLs to existing DELIVERED event. */
export interface DeliveryPhotoAttachResponse {
   photos_attached?: string[];
   deliveries?: DeliverySyncDeliveryEntry[];
}
