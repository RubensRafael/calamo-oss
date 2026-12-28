import type { ActionResponseDto } from "@calamo/shared";

export type MethodGroup = {
  kind: "route";
  method: "GET" | "POST" | "PATCH" | "DELETE";
  actions: ActionResponseDto[];
} | {
  kind: "function";
  actions: ActionResponseDto[];
};

const METHOD_ORDER = ["GET", "POST", "PATCH", "DELETE"] as const;

export function groupActionsByMethod(
  actions: ActionResponseDto[],
): MethodGroup[] {
  const byMethod: Record<string, ActionResponseDto[]> = {
    GET: [],
    POST: [],
    PATCH: [],
    DELETE: [],
  };
  const functions: ActionResponseDto[] = [];

  for (const action of actions) {
    if (action.type === "route" && action.method) {
      const bucket = byMethod[action.method];
      if (bucket) bucket.push(action);
    } else {
      functions.push(action);
    }
  }

  const groups: MethodGroup[] = [];

  for (const method of METHOD_ORDER) {
    const bucket = byMethod[method];
    if (bucket.length > 0) {
      groups.push({ kind: "route", method, actions: bucket });
    }
  }

  if (functions.length > 0) {
    groups.push({ kind: "function", actions: functions });
  }

  return groups;
}
