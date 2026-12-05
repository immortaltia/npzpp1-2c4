export function stripOnlineUrl<T extends { onlineUrl?: string | null }>(
  event: T
): Omit<T, "onlineUrl"> {
  const { onlineUrl: _omit, ...rest } = event;
  return rest;
}
