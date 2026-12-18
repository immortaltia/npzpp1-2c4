interface ModeInput {
  isOnline: boolean;
  location?: string | null;
  onlineUrl?: string | null;
}

export type ModeResult =
  | { ok: true; value: { isOnline: boolean; location: string; onlineUrl: string | null } }
  | { ok: false; error: string };

export function resolveEventMode(input: ModeInput): ModeResult {
  const location = (input.location ?? "").trim();
  const onlineUrl = input.onlineUrl ? input.onlineUrl : null;

  if (input.isOnline) {
    if (!onlineUrl) {
      return { ok: false, error: "Online events require an online link" };
    }
    return { ok: true, value: { isOnline: true, location: "", onlineUrl } };
  }

  if (!location) {
    return { ok: false, error: "Offline events require a location" };
  }
  return { ok: true, value: { isOnline: false, location, onlineUrl: null } };
}

export function isInPast(date: Date, now: number = Date.now()): boolean {
  return date.getTime() <= now;
}

export function isSameMinute(a: Date, b: Date): boolean {
  return Math.floor(a.getTime() / 60000) === Math.floor(b.getTime() / 60000);
}
