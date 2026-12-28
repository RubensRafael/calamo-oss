/** Joins react-hook-form field path segments with dots. */
export function joinPath(...segments: Array<string | number>): string {
  return segments.join(".");
}
