import type { TrackingParty } from "../data/types";
import { Alert, Linking } from "react-native";

export type PersonLike = TrackingParty;

export interface PersonDetailField {
  label: string;
  value: string;
  icon: string;
  callPhone?: string;
}

const PERSON_FIELD_ORDER: { key: string; label: string; icon: string }[] = [
  { key: 'first_name', label: 'First Name', icon: 'person-outline' },
  { key: 'last_name', label: 'Last Name', icon: 'person-outline' },
  { key: 'ci', label: 'CI', icon: 'card-outline' },
  { key: 'passport', label: 'Passport', icon: 'card-outline' },
  { key: 'mobile', label: 'Mobile', icon: 'phone-portrait-outline' },
  { key: 'phone', label: 'Phone', icon: 'call-outline' },
  { key: 'email', label: 'Email', icon: 'mail-outline' },
  { key: 'company', label: 'Company', icon: 'business-outline' },
  { key: 'address', label: 'Address', icon: 'home-outline' },
  { key: 'street', label: 'Street', icon: 'trail-sign-outline' },
  { key: 'municipality', label: 'Municipality', icon: 'map-outline' },
  { key: 'country', label: 'Country', icon: 'earth-outline' },
  { key: 'zip', label: 'ZIP', icon: 'mail-open-outline' },
  { key: 'postal_code', label: 'Postal Code', icon: 'mail-open-outline' },
  { key: 'notes', label: 'Notes', icon: 'document-text-outline' },
];

const SKIP_KEYS = new Set(['name']);

const HIDDEN_DETAIL_KEYS = new Set([
  'id',
  'city_id',
  'province_id',
  'municipality_id',
  'country_id',
  'second_last_name',
  'created_at',
  'updated_at',
]);

export function resolvePlaceName(value: string | { name?: string } | null | undefined): string | null {
  if (value == null) return null;
  if (typeof value === 'object') return value.name?.trim() || null;
  const trimmed = String(value).trim();
  return trimmed || null;
}

export function formatPersonName(person: PersonLike | null | undefined): string | null {
  if (!person) return null;
  if (person.name?.trim()) return person.name.trim();

  const parts = [person.first_name, person.last_name, person.second_last_name]
    .filter(Boolean)
    .map((part) => String(part).trim())
    .filter(Boolean);

  return parts.length > 0 ? parts.join(' ') : null;
}

export function formatCityProvince(person: PersonLike | null | undefined): string | null {
  if (!person) return null;
  const city = resolvePlaceName(person.city);
  const province = resolvePlaceName(person.province);
  const location = [city, province].filter(Boolean).join(', ');
  return location || null;
}

export function formatPersonPhone(person: PersonLike | null | undefined): string | null {
  if (!person) return null;
  const phone = person.mobile ?? person.phone;
  if (phone == null) return null;
  const trimmed = String(phone).trim();
  return trimmed || null;
}

function formatFieldValue(value: unknown): string | null {
  if (value == null) return null;
  if (typeof value === 'object') return resolvePlaceName(value as { name?: string });
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (typeof value === 'number') return String(value);
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed || null;
  }
  return null;
}

const CI_KEYS = ["ci", "ci_number", "document", "identity_card", "id_number"] as const;

export function getPersonCi(person: PersonLike | null | undefined): string | null {
  if (!person) return null;
  for (const key of CI_KEYS) {
    const value = formatFieldValue(person[key]);
    if (value) return value;
  }
  return null;
}

export function getPersonAddress(person: PersonLike | null | undefined): string | null {
  if (!person) return null;
  return formatFieldValue(person.address) ?? formatFieldValue(person.street);
}

export function mergeParty(
  primary?: PersonLike | null,
  fallback?: PersonLike | null,
): PersonLike | undefined {
  if (!primary && !fallback) return undefined;
  const merged = { ...fallback, ...primary } as PersonLike;
  if (!formatFieldValue(merged.ci)) {
    for (const key of CI_KEYS) {
      const value = formatFieldValue(primary?.[key] ?? fallback?.[key]);
      if (value) {
        merged.ci = value;
        break;
      }
    }
  }
  if (!formatPersonPhone(merged)) {
    merged.mobile = formatFieldValue(primary?.mobile ?? fallback?.mobile) ?? merged.mobile;
    merged.phone = formatFieldValue(primary?.phone ?? fallback?.phone) ?? merged.phone;
  }
  return merged;
}

export function normalizePhoneForDial(phone: string): string {
  return phone.replace(/[^\d+]/g, "");
}

export async function dialPhoneNumber(phone: string): Promise<void> {
  const tel = normalizePhoneForDial(phone);
  if (!tel) return;
  const url = `tel:${tel}`;
  const canOpen = await Linking.canOpenURL(url);
  if (!canOpen) {
    Alert.alert("Cannot call", "Unable to open the phone dialer on this device.");
    return;
  }
  await Linking.openURL(url);
}

export async function openWhatsApp(phone: string): Promise<void> {
  const tel = normalizePhoneForDial(phone);
  if (!tel) return;
  const url = `https://wa.me/${tel.replace(/^\+/, '')}`;
  const canOpen = await Linking.canOpenURL(url);
  if (!canOpen) {
    Alert.alert('WhatsApp', 'Unable to open WhatsApp on this device.');
    return;
  }
  await Linking.openURL(url);
}

function formatUnknownLabel(key: string): string {
  return key
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

/** Build detail rows for customer/receiver — shows every populated field from the API. */
export function buildPersonDetailFields(person: PersonLike | null | undefined): PersonDetailField[] {
  if (!person || typeof person !== 'object') return [];

  const fields: PersonDetailField[] = [];
  const usedKeys = new Set<string>(SKIP_KEYS);

  const fullName = formatPersonName(person);
  if (fullName && !person.first_name && !person.last_name) {
    fields.push({ label: 'Full Name', value: fullName, icon: 'person-circle-outline' });
  }

  const ci = getPersonCi(person);
  if (ci) {
    fields.push({ label: 'CI', value: ci, icon: 'card-outline' });
    usedKeys.add('ci');
    for (const key of CI_KEYS) usedKeys.add(key);
  }

  for (const { key, label, icon } of PERSON_FIELD_ORDER) {
    if (usedKeys.has(key) || HIDDEN_DETAIL_KEYS.has(key)) continue;
    const value = formatFieldValue(person[key]);
    if (!value) continue;
    const callPhone = key === "mobile" || key === "phone" ? value : undefined;
    fields.push({ label, value, icon, callPhone });
    usedKeys.add(key);
  }

  const cityProvince = formatCityProvince(person);
  if (cityProvince) {
    fields.push({ label: 'City / Province', value: cityProvince, icon: 'location-outline' });
    usedKeys.add('city');
    usedKeys.add('province');
  }

  for (const [key, raw] of Object.entries(person)) {
    if (usedKeys.has(key) || HIDDEN_DETAIL_KEYS.has(key)) continue;
    if (raw == null) continue;
    if (typeof raw === 'object') {
      const nested = formatFieldValue(raw);
      if (!nested) continue;
      fields.push({
        label: formatUnknownLabel(key),
        value: nested,
        icon: 'information-circle-outline',
      });
      usedKeys.add(key);
      continue;
    }
    const value = formatFieldValue(raw);
    if (!value) continue;
    fields.push({
      label: formatUnknownLabel(key),
      value,
      icon: 'information-circle-outline',
    });
    usedKeys.add(key);
  }

  return fields;
}

/** Remove fields already shown in the contact card header. */
export function filterPersonDetailFieldsForCard(
  fields: PersonDetailField[],
  person: PersonLike | null | undefined,
): PersonDetailField[] {
  const ci = getPersonCi(person);
  const phone = formatPersonPhone(person);
  const name = formatPersonName(person);

  return fields.filter((row) => {
    if (ci && row.label === "CI") return false;
    if (phone && (row.label === "Mobile" || row.label === "Phone")) return false;
    if (name && (row.label === "First Name" || row.label === "Last Name" || row.label === "Full Name" || row.label === "Second Last Name")) {
      return false;
    }
    if (row.label === "ID") return false;
    return true;
  });
}

export function formatReceiverLocation(source: {
  order?: { receiver?: PersonLike };
  city?: string | { name?: string };
  province?: string | { name?: string };
}): string {
  const receiver = source.order?.receiver;
  const city = resolvePlaceName(receiver?.city ?? source.city);
  const province = resolvePlaceName(receiver?.province ?? source.province);

  if (city && province) return `${city}, ${province}`;
  if (city) return city;
  if (province) return province;
  return 'No Destination';
}
