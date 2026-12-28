export const DDL_CONFIRM_HEADER = 'x-ddl-confirm';

/**
 * Carries the project slug when it can't be derived from a subdomain.
 * In production nginx injects it from the matched server_name; tests set it
 * explicitly. Resolution order is always subdomain → this header.
 */
export const PROJECT_SLUG_HEADER = 'x-project-slug';
