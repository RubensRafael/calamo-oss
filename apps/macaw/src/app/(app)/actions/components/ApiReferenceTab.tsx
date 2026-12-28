"use client";

import { useState } from "react";
import { ExternalLink, Copy, Check, ChevronDown, ChevronRight } from "lucide-react";
import { useProject } from "@/contexts/ProjectContext";
import { TextMuted } from "@/components/ui/typography";
import { MethodBadge } from "@/components/MethodBadge";
import { Button } from "@/components/ui/button";
import type { ActionInputDto, HttpMethodDto } from "@calamo/shared";
import {
  DYNAMIC_API_DOCS_SEGMENT,
  DYNAMIC_API_OPENAPI_SEGMENT,
} from "@calamo/shared";
import { projectApiUrl } from "@/lib/project-url";

// ── helpers ──────────────────────────────────────────────────────────────

function exampleForType(type: string): string {
  switch (type) {
    case "NUMBER": return "42";
    case "BOOLEAN": return "true";
    case "UUID": return "00000000-0000-0000-0000-000000000001";
    default: return "value";
  }
}

function buildCurl(
  method: HttpMethodDto,
  rawPath: string,
  slug: string,
  inputs: ActionInputDto[],
): string {
  const urlInputs = inputs.filter((i) => i.primitiveSourceConfig?.source === "url");
  const queryInputs = inputs.filter((i) => i.primitiveSourceConfig?.source === "query");
  const headerInputs = inputs.filter((i) => i.primitiveSourceConfig?.source === "header");
  const bodyInputs = inputs.filter(
    (i) => !i.primitiveSourceConfig || i.primitiveSourceConfig.source === "body",
  );

  // resolve path params
  let resolvedPath = rawPath;
  for (const input of urlInputs) {
    const target = input.primitiveSourceConfig!.target;
    resolvedPath = resolvedPath.replace(`:${target}`, exampleForType(input.type));
  }

  // query string
  const qs =
    queryInputs.length > 0
      ? "?" +
        queryInputs
          .map((input) => `${input.primitiveSourceConfig!.target}=${exampleForType(input.type)}`)
          .join("&")
      : "";

  const url = `${projectApiUrl(slug, resolvedPath)}${qs}`;
  const lines: string[] = [`curl -X ${method} '${url}'`];

  // auth header
  lines.push(`  -H 'Authorization: Bearer <API_KEY>'`);

  // custom headers
  for (const input of headerInputs) {
    lines.push(`  -H '${input.primitiveSourceConfig!.target}: ${exampleForType(input.type)}'`);
  }

  // body
  if (bodyInputs.length > 0) {
    lines.push(`  -H 'Content-Type: application/json'`);
    const bodyObj: Record<string, unknown> = {};
    for (const input of bodyInputs) {
      const target = input.primitiveSourceConfig?.target ?? input.name;
      bodyObj[target] = exampleForType(input.type);
    }
    lines.push(`  -d '${JSON.stringify(bodyObj, null, 2).replace(/\n/g, "\n    ")}'`);
  }

  return lines.join(" \\\n");
}

// ── sub-components ────────────────────────────────────────────────────────

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    void navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      className="rounded p-1 text-muted-foreground transition-colors hover:text-foreground"
      title="Copy"
    >
      {copied ? <Check className="h-3.5 w-3.5 text-green-500" /> : <Copy className="h-3.5 w-3.5" />}
    </button>
  );
}

function ParameterTable({ params }: { params: Array<{ name: string; location: string; type: string; required: boolean }> }) {
  if (params.length === 0) return null;
  return (
    <table className="w-full text-[11.5px]">
      <thead>
        <tr className="border-b border-border text-left text-[10px] uppercase tracking-wide text-muted-foreground">
          <th className="pb-1 pr-4 font-medium">Name</th>
          <th className="pb-1 pr-4 font-medium">In</th>
          <th className="pb-1 pr-4 font-medium">Type</th>
          <th className="pb-1 font-medium">Required</th>
        </tr>
      </thead>
      <tbody>
        {params.map((param) => (
          <tr key={`${param.location}-${param.name}`} className="border-b border-border/40">
            <td className="py-1 pr-4 font-mono">{param.name}</td>
            <td className="py-1 pr-4 text-muted-foreground">{param.location}</td>
            <td className="py-1 pr-4 text-muted-foreground">{param.type}</td>
            <td className="py-1">
              {param.required ? (
                <span className="text-destructive">yes</span>
              ) : (
                <span className="text-muted-foreground">no</span>
              )}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function RouteCard({
  action,
  slug,
}: {
  action: { name: string; description: string | null; method: HttpMethodDto; path: string; inputs: ActionInputDto[] };
  slug: string;
}) {
  const [expanded, setExpanded] = useState(false);

  const params = action.inputs
    .filter((input) => input.primitiveSourceConfig)
    .map((input) => ({
      name: input.primitiveSourceConfig!.target,
      location: input.primitiveSourceConfig!.source === "url" ? "path" : input.primitiveSourceConfig!.source,
      type: input.type,
      required: input.primitiveSourceConfig!.source === "url" ? true : (input.primitiveInputValidation?.required ?? true),
    }));

  const bodyInputs = action.inputs.filter(
    (input) => !input.primitiveSourceConfig || input.primitiveSourceConfig.source === "body",
  );

  const curlExample = buildCurl(action.method, action.path, slug, action.inputs);

  return (
    <div className="rounded-lg border border-border bg-card">
      {/* header row */}
      <button
        type="button"
        className="flex w-full items-center gap-3 p-4 text-left"
        onClick={() => setExpanded((prev) => !prev)}
      >
        <MethodBadge method={action.method} />
        <code className="flex-1 truncate text-[13px]">{action.path}</code>
        <span className="truncate text-[12px] text-muted-foreground">{action.name}</span>
        {expanded ? (
          <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />
        ) : (
          <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
        )}
      </button>

      {expanded && (
        <div className="space-y-4 border-t border-border px-4 pb-4 pt-3">
          {action.description && (
            <p className="text-[12.5px] text-muted-foreground">{action.description}</p>
          )}

          {params.length > 0 && (
            <div>
              <p className="mb-2 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                Parameters
              </p>
              <ParameterTable params={params} />
            </div>
          )}

          {bodyInputs.length > 0 && (
            <div>
              <p className="mb-2 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                Request body
              </p>
              <div className="rounded border border-border bg-muted/40 p-2">
                <table className="w-full text-[11.5px]">
                  <thead>
                    <tr className="border-b border-border text-left text-[10px] uppercase tracking-wide text-muted-foreground">
                      <th className="pb-1 pr-4 font-medium">Field</th>
                      <th className="pb-1 pr-4 font-medium">Type</th>
                      <th className="pb-1 font-medium">Required</th>
                    </tr>
                  </thead>
                  <tbody>
                    {bodyInputs.map((input) => {
                      const target = input.primitiveSourceConfig?.target ?? input.name;
                      const isRequired = input.primitiveInputValidation?.required ?? true;
                      return (
                        <tr key={input.name} className="border-b border-border/40">
                          <td className="py-1 pr-4 font-mono">{target}</td>
                          <td className="py-1 pr-4 text-muted-foreground">{input.type}</td>
                          <td className="py-1">
                            {isRequired ? (
                              <span className="text-destructive">yes</span>
                            ) : (
                              <span className="text-muted-foreground">no</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* curl example */}
          <div>
            <div className="mb-1 flex items-center justify-between">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                Example
              </p>
              <CopyButton text={curlExample} />
            </div>
            <pre className="overflow-x-auto rounded border border-border bg-muted/50 p-3 font-mono text-[11px] leading-relaxed">
              {curlExample}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
}

// ── main component ────────────────────────────────────────────────────────

export function ApiReferenceTab() {
  const { currentProject, actions } = useProject();

  if (!currentProject) {
    return <TextMuted>Select a project to view the API reference.</TextMuted>;
  }

  const routes = actions.filter(
    (action): action is typeof action & { method: HttpMethodDto; path: string } =>
      action.type === "route" && action.method !== null && action.path !== null,
  );

  const openApiUrl = projectApiUrl(currentProject.slug, `/${DYNAMIC_API_OPENAPI_SEGMENT}`);
  const docsUrl = projectApiUrl(currentProject.slug, `/${DYNAMIC_API_DOCS_SEGMENT}`);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-[12.5px] text-muted-foreground">
          {routes.length === 0
            ? "No route actions yet. Create an action with type = route to expose HTTP endpoints."
            : `${routes.length} route${routes.length === 1 ? "" : "s"} in the dynamic API.`}
        </p>
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="sm" asChild>
            <a href={docsUrl} target="_blank" rel="noreferrer" className="gap-1.5 text-[12px]">
              <ExternalLink className="h-3.5 w-3.5" />
              Swagger UI
            </a>
          </Button>
          <Button variant="ghost" size="sm" asChild>
            <a href={openApiUrl} target="_blank" rel="noreferrer" className="gap-1.5 text-[12px]">
              <ExternalLink className="h-3.5 w-3.5" />
              openapi.json
            </a>
          </Button>
        </div>
      </div>

      {routes.length > 0 && (
        <div className="space-y-2">
          {routes.map((action) => (
            <RouteCard
              key={action.id}
              action={action}
              slug={currentProject.slug}
            />
          ))}
        </div>
      )}
    </div>
  );
}
