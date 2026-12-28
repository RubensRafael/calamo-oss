/**
 * Backend error response format (dashboard API — NestJS default shape)
 */
export interface BackendErrorResponse {
  statusCode?: number;
  details?: string[];
  fields?: Record<string, string[]>;
  /** Dynamic API wraps errors in an envelope: { error: { ... } } */
  error?: {
    code?: string;
    message?: string;
    fields?: Record<string, string[]>;
    details?: Record<string, unknown>;
  };
}

export function formatErrors(
  errorResponse: BackendErrorResponse | string[] | string
): string[] {
  if (!errorResponse) return [];

  if (typeof errorResponse === "string") return [errorResponse];

  if (Array.isArray(errorResponse)) return errorResponse;

  const errors: string[] = [];

  // Dynamic API shape: { error: { code, message, fields } }
  if (errorResponse.error && typeof errorResponse.error === "object") {
    const envelope = errorResponse.error;
    if (envelope.fields && typeof envelope.fields === "object") {
      Object.entries(envelope.fields).forEach(([field, fieldErrors]) => {
        if (Array.isArray(fieldErrors)) {
          fieldErrors.forEach((err) => {
            errors.push(`${formatFieldName(field)}: ${err}`);
          });
        }
      });
    }
    if (errors.length === 0 && envelope.message) {
      errors.push(envelope.message);
    }
    if (errors.length > 0) return errors;
  }

  // Dashboard API shape: { details: string[], fields: Record<string, string[]> }
  if (errorResponse.details && Array.isArray(errorResponse.details)) {
    errors.push(...errorResponse.details);
  }

  if (errorResponse.fields && typeof errorResponse.fields === "object") {
    Object.entries(errorResponse.fields).forEach(([field, fieldErrors]) => {
      if (Array.isArray(fieldErrors)) {
        fieldErrors.forEach((err) => {
          errors.push(`${formatFieldName(field)}: ${err}`);
        });
      }
    });
  }

  return errors;
}

/**
 * Formats a field name for display
 * Converts snake_case to Title Case
 */
function formatFieldName(field: string): string {
  const result = field.replaceAll("_", " ");
  return result.charAt(0).toUpperCase() + result.slice(1);
}
