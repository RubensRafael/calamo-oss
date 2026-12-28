export type ArgKind = "literal" | "ref" | "object";

const KIND_STYLES: Record<ArgKind, string> = {
  literal: "border-border bg-muted text-muted-foreground",
  ref: "border-primary/30 bg-primary-soft text-foreground",
  object: "border-amber-500/40 bg-amber-50 text-amber-700 dark:bg-amber-950/30 dark:text-amber-400",
};

interface KindBadgeProps {
  kind: ArgKind;
  onClick?: () => void;
  disabled?: boolean;
}

export function KindBadge({ kind, onClick, disabled }: KindBadgeProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`inline-flex h-5 items-center rounded border px-1.5 font-mono text-[10px] font-medium uppercase tracking-wide transition-colors ${KIND_STYLES[kind]} ${disabled ? "cursor-default opacity-60" : "hover:brightness-95"}`}
    >
      {kind}
    </button>
  );
}

/** Toggles literal ↔ ref. */
export function nextKind(current: ArgKind): ArgKind {
  return current === "literal" ? "ref" : "literal";
}
