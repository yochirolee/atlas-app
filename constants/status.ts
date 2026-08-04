import { Colors } from './theme';

export interface StatusConfig {
  label: string;
  icon: string;
  color: string;
  dimColor: string;
}

function dim(hex: string): string {
  const map: Record<string, string> = {
    '#3B82F6': 'rgba(59,130,246,0.15)',
    '#6366F1': 'rgba(99,102,241,0.15)',
    '#818CF8': 'rgba(129,140,248,0.15)',
    '#8B5CF6': 'rgba(139,92,246,0.15)',
    '#A78BFA': 'rgba(167,139,250,0.15)',
    '#A855F7': 'rgba(168,85,247,0.15)',
    '#D946EF': 'rgba(217,70,239,0.15)',
    '#06B6D4': 'rgba(6,182,212,0.15)',
    '#22D3EE': 'rgba(34,211,238,0.15)',
    '#F97316': 'rgba(249,115,22,0.15)',
    '#FB923C': 'rgba(251,146,60,0.15)',
    '#14B8A6': 'rgba(20,184,166,0.15)',
    '#2DD4BF': 'rgba(45,212,191,0.15)',
    '#F59E0B': 'rgba(245,158,11,0.15)',
    '#FBBF24': 'rgba(251,191,36,0.15)',
    '#EF4444': 'rgba(239,68,68,0.15)',
    '#84CC16': 'rgba(132,204,22,0.15)',
    '#A3E635': 'rgba(163,230,53,0.15)',
    '#0EA5E9': 'rgba(14,165,233,0.15)',
    '#38BDF8': 'rgba(56,189,248,0.15)',
    '#22C55E': 'rgba(34,197,94,0.15)',
    '#4ADE80': 'rgba(74,222,128,0.15)',
    '#F43F5E': 'rgba(244,63,94,0.15)',
  };
  return map[hex] ?? 'rgba(148,163,184,0.15)';
}

/** Parcel status display config — aligned with web app STATUS_CONFIG. */
export const STATUS_CONFIG = Object.freeze({
  // Base statuses
  IN_AGENCY: { label: 'En Agencia', icon: 'storefront-outline', color: '#3B82F6', dimColor: dim('#3B82F6') },
  IN_PALLET: { label: 'En Pallet', icon: 'cube-outline', color: '#6366F1', dimColor: dim('#6366F1') },
  IN_DISPATCH: { label: 'En Despacho', icon: 'send-outline', color: '#8B5CF6', dimColor: dim('#8B5CF6') },
  RECEIVED_IN_DISPATCH: { label: 'Recibido', icon: 'checkmark-done-outline', color: '#A855F7', dimColor: dim('#A855F7') },
  IN_WAREHOUSE: { label: 'En Almacén', icon: 'business-outline', color: '#D946EF', dimColor: dim('#D946EF') },
  IN_CONTAINER: { label: 'En Contenedor', icon: 'archive-outline', color: '#06B6D4', dimColor: dim('#06B6D4') },
  NOT_MANIFESTED: { label: 'No Manifestado', icon: 'alert-circle-outline', color: '#F97316', dimColor: dim('#F97316') },
  IN_TRANSIT: { label: 'En Tránsito', icon: 'boat-outline', color: '#14B8A6', dimColor: dim('#14B8A6') },
  AT_PORT_OF_ENTRY: { label: 'En Puerto', icon: 'flag-outline', color: '#F97316', dimColor: dim('#F97316') },
  CUSTOMS_INSPECTION: { label: 'En Aduana', icon: 'shield-checkmark-outline', color: '#F59E0B', dimColor: dim('#F59E0B') },
  CUSTOMS_HOLD: { label: 'Canal Rojo', icon: 'shield-outline', color: '#EF4444', dimColor: dim('#EF4444') },
  RELEASED_FROM_CUSTOMS: { label: 'Liberado', icon: 'checkmark-circle-outline', color: '#84CC16', dimColor: dim('#84CC16') },
  OUT_FOR_DELIVERY: { label: 'En Reparto', icon: 'car-outline', color: '#0EA5E9', dimColor: dim('#0EA5E9') },
  FAILED_DELIVERY: { label: 'Fallo Entrega', icon: 'close-circle-outline', color: '#EF4444', dimColor: dim('#EF4444') },
  DELIVERED: { label: 'Entregado', icon: 'checkmark-circle', color: '#22C55E', dimColor: dim('#22C55E') },
  RETURNED_TO_SENDER: { label: 'Devuelto', icon: 'return-down-back-outline', color: '#F43F5E', dimColor: dim('#F43F5E') },
  CANCELLED: { label: 'Cancelado', icon: 'close-circle-outline', color: '#EF4444', dimColor: dim('#EF4444') },
  // Partial statuses
  PARTIALLY_IN_PALLET: { label: 'Parcial en Pallet', icon: 'cube-outline', color: '#818CF8', dimColor: dim('#818CF8') },
  PARTIALLY_IN_DISPATCH: { label: 'Parcial en Despacho', icon: 'send-outline', color: '#A78BFA', dimColor: dim('#A78BFA') },
  PARTIALLY_IN_CONTAINER: { label: 'Parcial en Contenedor', icon: 'archive-outline', color: '#22D3EE', dimColor: dim('#22D3EE') },
  PARTIALLY_IN_TRANSIT: { label: 'Parcial en Tránsito', icon: 'boat-outline', color: '#2DD4BF', dimColor: dim('#2DD4BF') },
  PARTIALLY_AT_PORT: { label: 'Parcial en Puerto', icon: 'flag-outline', color: '#FB923C', dimColor: dim('#FB923C') },
  PARTIALLY_IN_CUSTOMS: { label: 'Parcial en Aduana', icon: 'shield-checkmark-outline', color: '#FBBF24', dimColor: dim('#FBBF24') },
  PARTIALLY_RELEASED: { label: 'Parcial Liberado', icon: 'checkmark-circle-outline', color: '#A3E635', dimColor: dim('#A3E635') },
  PARTIALLY_OUT_FOR_DELIVERY: { label: 'Parcial en Reparto', icon: 'car-outline', color: '#38BDF8', dimColor: dim('#38BDF8') },
  PARTIALLY_DELIVERED: { label: 'Parcial Entregado', icon: 'checkmark-circle', color: '#4ADE80', dimColor: dim('#4ADE80') },
  // Mobile / legacy
  PENDING: { label: 'Pendiente', icon: 'time-outline', color: Colors.amber, dimColor: Colors.amberDim },
  PENDING_SYNC: { label: 'En Cola', icon: 'cloud-offline-outline', color: Colors.textSecondary, dimColor: Colors.elevated },
  SYNCING: { label: 'Sincronizando', icon: 'sync-outline', color: '#3B82F6', dimColor: dim('#3B82F6') },
  PARTIAL: { label: 'Parcial', icon: 'warning-outline', color: Colors.amber, dimColor: Colors.amberDim },
  ERROR: { label: 'Error', icon: 'alert-circle-outline', color: Colors.red, dimColor: Colors.redDim },
  DEFAULT: { label: 'Desconocido', icon: 'help-circle-outline', color: Colors.textMuted, dimColor: Colors.elevated },
} satisfies Record<string, StatusConfig>);

export type StatusKey = keyof typeof STATUS_CONFIG;

export function isValidStatus(key: string): key is StatusKey {
  return key in STATUS_CONFIG;
}

export function normalizeStatusKey(raw: string | undefined | null): StatusKey {
  const code = (raw ?? '').trim().toUpperCase();
  if (code && isValidStatus(code)) return code;
  return 'DEFAULT';
}

export function getStatusConfig(raw: string | undefined | null): StatusConfig {
  return STATUS_CONFIG[normalizeStatusKey(raw)];
}

/** Status pills for history filter — main lifecycle statuses + local sync queue. */
export const STATUS_FILTER_OPTIONS: { key: string; label: string }[] = [
  { key: 'all', label: 'Todos' },
  { key: 'PENDING_SYNC', label: 'En Cola' },
  { key: 'IN_AGENCY', label: 'En Agencia' },
  { key: 'IN_TRANSIT', label: 'En Tránsito' },
  { key: 'OUT_FOR_DELIVERY', label: 'En Reparto' },
  { key: 'DELIVERED', label: 'Entregado' },
  { key: 'CUSTOMS_HOLD', label: 'Canal Rojo' },
  { key: 'FAILED_DELIVERY', label: 'Fallo Entrega' },
  { key: 'CANCELLED', label: 'Cancelado' },
];
