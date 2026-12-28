export interface RunRecord {
  id: string;
  ts: number;
  method: string;
  path: string;
  status: number;
  latencyMs: number;
  ok: boolean;
  request: Record<string, unknown>;
  response: { headers: Record<string, string>; body: unknown };
}
