/** Parse timestamps from SQLite (UTC without Z) or ISO strings from the API. */
export function parseStoredTimestamp(value: string | undefined | null): Date {
  if (!value?.trim()) return new Date(NaN);
  const trimmed = value.trim();
  if (trimmed.includes("T")) return new Date(trimmed);
  return new Date(trimmed.replace(" ", "T") + "Z");
}

export function formatStoredTimestamp(value: string | undefined | null): string {
  const dateObj = parseStoredTimestamp(value);
  if (Number.isNaN(dateObj.getTime())) return "";
  const month = dateObj.toLocaleDateString("en-US", { month: "short" }).toUpperCase();
  const day = dateObj.getDate();
  const time = dateObj.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }).toUpperCase();
  return `${month} ${day} · ${time}`;
}
