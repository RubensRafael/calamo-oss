"use client";

import { useCallback, useState } from "react";
import type { ActionInputDto, HttpMethodDto } from "@calamo/shared";
import { isObjectShapedInputType } from "@calamo/shared";
import { createRunToken } from "@/data/services/projects.api";
import { projectApiUrl } from "@/lib/project-url";
import type { RunRecord } from "./types";

interface RunArgs {
  projectId: string;
  projectSlug: string;
  method: HttpMethodDto;
  path: string;
  inputs: ActionInputDto[];
  values: Record<string, unknown>;
  env: "staging" | "prod";
}

interface BuiltRequest {
  url: string;
  init: RequestInit & { headers: Record<string, string> };
  resolvedPath: string;
}

function buildRequest(args: RunArgs): BuiltRequest {
  const { projectSlug, method, path, inputs, values, env } = args;

  let resolvedPath = path;
  const queryParts: string[] = [];
  const headers: Record<string, string> = {};
  let body: Record<string, unknown> = {};
  let bodyTouched = false;

  for (const input of inputs) {
    const value = values[input.name];
    if (value === undefined || value === "") continue;

    if (isObjectShapedInputType(input.type)) {
      // Object-shaped inputs become the entire request body. Multiple
      // object-shaped inputs aren't a supported pattern; we merge them.
      if (typeof value === "object" && value !== null) {
        body = { ...body, ...(value as Record<string, unknown>) };
        bodyTouched = true;
      }
      continue;
    }

    const config = input.primitiveSourceConfig;
    if (!config) {
      // Default destination is body keyed by input name.
      body[input.name] = value;
      bodyTouched = true;
      continue;
    }

    const { source, target } = config;
    if (source === "url") {
      const escaped = encodeURIComponent(String(value));
      resolvedPath = resolvedPath.replace(`:${target}`, escaped);
    } else if (source === "query") {
      queryParts.push(
        `${encodeURIComponent(target)}=${encodeURIComponent(String(value))}`,
      );
    } else if (source === "header") {
      headers[target] = String(value);
    } else if (source === "body") {
      body[target] = value;
      bodyTouched = true;
    }
  }

  queryParts.push(`env=${env}`);
  const queryString = `?${queryParts.join("&")}`;
  const url = `${projectApiUrl(projectSlug, resolvedPath)}${queryString}`;

  const init: BuiltRequest["init"] = { method, headers };
  if (bodyTouched && method !== "GET") {
    headers["Content-Type"] = "application/json";
    init.body = JSON.stringify(body);
  }

  return { url, init, resolvedPath };
}

async function readBody(
  response: Response,
): Promise<{ headers: Record<string, string>; body: unknown }> {
  const headers: Record<string, string> = {};
  response.headers.forEach((value, key) => {
    headers[key] = value;
  });
  const contentType = response.headers.get("content-type") ?? "";
  if (response.status === 204) return { headers, body: null };
  if (contentType.includes("application/json")) {
    try {
      const json: unknown = await response.json();
      // Dynamic API wraps success in { data: value }; unwrap for cleaner display.
      const body =
        json !== null &&
        typeof json === "object" &&
        "data" in json &&
        !("error" in json)
          ? (json as { data: unknown }).data
          : json;
      return { headers, body };
    } catch {
      return { headers, body: null };
    }
  }
  const text = await response.text();
  return { headers, body: text };
}

export function useRunAction() {
  const [running, setRunning] = useState(false);
  const [current, setCurrent] = useState<RunRecord | null>(null);

  const run = useCallback(async (args: RunArgs): Promise<RunRecord> => {
    setRunning(true);
    const built = buildRequest(args);
    const runToken = await createRunToken(args.projectId);
    const started = performance.now();
    let status = runToken.status;
    let payload: { headers: Record<string, string>; body: unknown } = {
      headers: {},
      body: runToken.data
        ? null
        : { error: { code: "UNAUTHORIZED", message: runToken.errors.join(", ") } },
    };
    try {
      if (runToken.data) {
        const response = await fetch(built.url, {
          ...built.init,
          headers: {
            ...built.init.headers,
            Authorization: `Bearer ${runToken.data.token}`,
          },
        });
        status = response.status;
        payload = await readBody(response);
      }
    } catch (error) {
      payload = {
        headers: {},
        body: { error: { code: "NETWORK_ERROR", message: String(error) } },
      };
    }
    const latencyMs = Math.round(performance.now() - started);
    const record: RunRecord = {
      id: `run_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      ts: Date.now(),
      method: args.method,
      path: built.resolvedPath,
      status,
      latencyMs,
      ok: status >= 200 && status < 300,
      request: { ...args.values },
      response: payload,
    };
    setCurrent(record);
    setRunning(false);
    return record;
  }, []);

  const setFromHistory = useCallback((record: RunRecord) => {
    setCurrent(record);
  }, []);

  return { running, current, run, setFromHistory };
}
