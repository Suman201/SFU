/** Booking-backed class groups append an internal UUID for uniqueness. Keep it out of display labels; requests retain the original IDs. */
export function displayClassName(value: string): string {
  return value.replace(
    / · [0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}(?= session \d+$|$)/i,
    '',
  );
}
