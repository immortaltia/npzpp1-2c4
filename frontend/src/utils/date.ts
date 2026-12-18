const DATE_LOCALE = "en-GB";

export function formatDay(date: Date): string {
  return date.toLocaleDateString(DATE_LOCALE, { day: "2-digit" });
}

export function formatMonth(date: Date): string {
  return date.toLocaleDateString(DATE_LOCALE, { month: "short" });
}

export function formatTime(date: Date): string {
  return date.toLocaleTimeString(DATE_LOCALE, {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

export function formatShortDate(date: Date): string {
  return date.toLocaleDateString(DATE_LOCALE, {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export function formatLongDate(date: Date): string {
  return date.toLocaleDateString(DATE_LOCALE, {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}
