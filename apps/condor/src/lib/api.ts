import { cookies } from "next/headers";
import { getHawkUrl } from "@/config/env";

export async function hawkFetch(
  path: string,
  init?: RequestInit,
): Promise<Response> {
  const cookieStore = await cookies();
  const token = cookieStore.get("condor_token")?.value;

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(init?.headers as Record<string, string> | undefined),
  };

  return fetch(`${getHawkUrl()}${path}`, { ...init, headers });
}
