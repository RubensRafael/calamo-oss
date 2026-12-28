import type { HttpMethodDto } from "@calamo/shared";

const METHOD_STYLES: Record<HttpMethodDto, string> = {
  GET: "bg-muted text-foreground",
  POST: "bg-primary-soft text-foreground",
  PATCH: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-100",
  DELETE: "bg-destructive/10 text-destructive",
};

export function MethodBadge({ method }: { method: HttpMethodDto }) {
  return (
    <span
      className={`inline-flex h-5 items-center rounded px-1.5 font-mono text-[10px] font-semibold tracking-wide ${METHOD_STYLES[method]}`}
    >
      {method}
    </span>
  );
}
