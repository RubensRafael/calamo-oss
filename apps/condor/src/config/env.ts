export function getHawkUrl(): string {
  const url = process.env.NEXT_PUBLIC_HAWK_URL;
  if (!url) throw new Error("NEXT_PUBLIC_HAWK_URL is not set");
  return url;
}
