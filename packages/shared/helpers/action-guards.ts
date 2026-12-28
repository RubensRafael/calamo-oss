import type { HttpMethod } from "@calamo/db";

// Generic shape both raw Prisma `ActionDefinition` records and the response
// DTO satisfy. Keeps the guards agnostic to which side of the wire the value
// came from.
export interface ActionShape {
  type: "route" | "function";
  method: HttpMethod | null;
  path: string | null;
}

export type RouteShaped<TAction extends ActionShape> = TAction & {
  type: "route";
  method: HttpMethod;
  path: string;
};

export type FunctionShaped<TAction extends ActionShape> = TAction & {
  type: "function";
  method: null;
  path: null;
};

// Save-time validation guarantees that `type='route'` rows have non-null
// method + path; the guard narrows TS to that contract without an explicit
// assertion at every call site.
export const isRouteAction = <TAction extends ActionShape>(
  action: TAction,
): action is RouteShaped<TAction> => action.type === "route";

export const isFunctionAction = <TAction extends ActionShape>(
  action: TAction,
): action is FunctionShaped<TAction> => action.type === "function";
