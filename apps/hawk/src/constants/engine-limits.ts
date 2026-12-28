/**
 * Per-run engine safety limits. These are flat ceilings applied to every run to
 * protect shared infra from a single pathological action (huge loop, slow query,
 * deep nesting) — distinct from billing/tier limits, which are soft, monthly and
 * per-account. Kept as constants (not env) on purpose: they are a floor for
 * everyone, not an operational knob. May become tier-aware later.
 */
export const ENGINE_LIMITS = {
  /** Wall-clock budget for one action run, checked cooperatively between steps. */
  runTimeoutMs: 30_000,
  /**
   * Per-connection Postgres `statement_timeout`. Bounds a single slow query that
   * the cooperative between-steps check cannot interrupt mid-execution.
   */
  statementTimeoutMs: 25_000,
  /** Max command executions in one run, including nested loop/branch bodies. */
  maxCommandsPerRun: 50_000,
  /** Max items a single FOR_EACH may iterate. */
  forEachMaxItems: 10_000,
} as const; // as const is important to use inside the tests so we can mutate at runtime without TS complaining about it being readonly
