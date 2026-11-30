/** Parse timestamps from SQLite (UTC without Z) or ISO strings from the API. */
export function parseStoredTimestamp(value: string | undefined | null): Date {
  if (!value?.trim()) return new Date(NaN);
  const trimmed = value.trim();
  if (trimmed.includes("T")) return new Date(trimmed);
  return new Date(trimmed.replace(" ", "T") + "Z");
}

export interface TimestampParts {
  time: string;
  day: string;
}

/** Split into "08:30" and "Today" / "Yesterday" / "Nov 28" for compact timeline rows. */
export function formatTimestampParts(value: string | undefined | null): TimestampParts | null {
  const dateObj = parseStoredTimestamp(value);
  if (Number.isNaN(dateObj.getTime())) return null;

  const time = dateObj.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  const startOfDay = (d: Date): number => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diffDays = Math.round((startOfDay(new Date()) - startOfDay(dateObj)) / 86_400_000);

  const day =
    diffDays === 0
      ? "Today"
      : diffDays === 1
        ? "Yesterday"
        : dateObj.toLocaleDateString("en-US", { month: "short", day: "numeric" });

  return { time, day };
}

export function formatStoredTimestamp(value: string | undefined | null): string {
  const dateObj = parseStoredTimestamp(value);
  if (Number.isNaN(dateObj.getTime())) return "";
  const month = dateObj.toLocaleDateString("en-US", { month: "short" }).toUpperCase();
  const day = dateObj.getDate();
  const time = dateObj.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }).toUpperCase();
  return `${month} ${day} · ${time}`;
}
