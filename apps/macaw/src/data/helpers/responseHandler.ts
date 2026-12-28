/* eslint-disable @typescript-eslint/no-explicit-any */

import { BackendErrorResponse, formatErrors } from "./errorFormatter";

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL;

/** Routes that render without a session; they must not bounce to the login page. */
const PUBLIC_PATHS = ["/", "/terms", "/animation-export"];

function redirectToLogin(): void {
  if (PUBLIC_PATHS.includes(window.location.pathname)) return;
  const url = new URL("/", window.location.origin);
  url.searchParams.set("redirectTo", window.location.href);
  window.location.href = url.toString();
}

/**
 * Under subdomain routing, callers may pass a full project URL
 * (e.g. `https://{slug}.calamo.dev/api/...`) instead of a path relative to
 * API_BASE_URL. Absolute URLs are used as-is; paths get API_BASE_URL prepended.
 */
function isAbsoluteUrl(path: string): boolean {
  return /^https?:\/\//i.test(path);
}

export type ApiResponse<T> =
  | { data: T; errors: null; rawErrors: null; status: number }
  | {
      data: null;
      errors: string[];
      rawErrors: BackendErrorResponse;
      status: number;
    };

export async function responseHandler<T>(
  path: string,
  options?: {
    method?: string;
    body?: any;
    headers?: Record<string, string>;
  }
): Promise<ApiResponse<T>> {
  try {
    const {
      body: requestBody,
      headers: customHeaders,
      method = "GET",
    } = options || {};

    const headers: Record<string, string> = {
      ...customHeaders,
    };

    if (requestBody && method !== "GET") {
      headers["Content-Type"] = "application/json";
    }

    const response = await fetch(
      isAbsoluteUrl(path) ? path : `${API_BASE_URL}${path}`,
      {
        method,
        headers,
        body: requestBody ? JSON.stringify(requestBody) : undefined,
        credentials: "include",
      },
    );

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));

      if (response.status === 401 && typeof window !== "undefined") {
        redirectToLogin();
      }

      const formattedErrors = formatErrors(errorData);

      if (formattedErrors.length > 0) {
        return {
          data: null,
          errors: formattedErrors,
          rawErrors: errorData,
          status: response.status,
        };
      }

      return {
        data: null,
        errors: [`Error ${response.status}: ${response.statusText}`],
        rawErrors: errorData,
        status: response.status,
      };
    }

    let data: T;
    const contentType = response.headers.get("content-type");
    if (response.status === 204 || !contentType?.includes("application/json")) {
      data = null as T;
    } else {
      data = await response.json();
    }

    return { data, errors: null, rawErrors: null, status: response.status };
  } catch (error) {
    console.error("Error connecting to API", error);
    return {
      data: null,
      errors: ["Connection error"],
      rawErrors: error as BackendErrorResponse,
      status: 0,
    };
  }
}
