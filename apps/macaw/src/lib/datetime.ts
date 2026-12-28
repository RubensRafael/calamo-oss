/**
 * Converts a UTC ISO string to the `YYYY-MM-DDTHH:mm` format that
 * `<input type="datetime-local">` expects, adjusted to the browser's local
 * timezone so the displayed time matches what the user sees on their clock.
 */
export function toLocalInputValue(iso: string): string {
  const d = new Date(iso);
  const offset = d.getTimezoneOffset() * 60000;
  return new Date(d.getTime() - offset).toISOString().slice(0, 16);
}
