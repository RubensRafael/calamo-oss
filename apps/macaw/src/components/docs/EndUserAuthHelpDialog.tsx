"use client";

import { HelpCircle } from "lucide-react";
import { projectApiUrl, projectMcpUrl, projectWellKnownUrl } from "@/lib/project-url";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

function CodeBlock({ code }: { code: string }) {
  return (
    <pre className="overflow-x-auto rounded-lg bg-muted p-3 font-mono text-[11px] leading-relaxed text-foreground">
      {code}
    </pre>
  );
}

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-2">
      <p className="text-[12px] font-semibold text-foreground">{title}</p>
      {children}
    </div>
  );
}

export function EndUserAuthHelpDialog({
  projectSlug,
}: {
  projectSlug: string;
}) {
  const mcpUrl = projectMcpUrl(projectSlug);
  const tokensEndpoint = projectApiUrl(projectSlug, "/_tokens");
  const wellKnownUrl = projectWellKnownUrl(projectSlug);

  const curlToken = `curl -X POST ${tokensEndpoint} \\
  -H "Authorization: Bearer <api-key>" \\
  -H "Content-Type: application/json" \\
  -d '{"name": "alice@example.com", "scopeGroup": "<optional-scope>"}'`;

  const snippetMcpOauth = JSON.stringify(
    {
      mcpServers: {
        [projectSlug]: {
          command: "npx",
          args: ["mcp-remote", mcpUrl],
        },
      },
    },
    null,
    2,
  );

  return (
    <Dialog>
      <DialogTrigger asChild>
        <button
          type="button"
          aria-label="End-user auth help"
          className="inline-flex items-center text-muted-foreground transition-colors hover:text-foreground"
        >
          <HelpCircle className="h-3.5 w-3.5" />
        </button>
      </DialogTrigger>

      <DialogContent className="max-h-[85vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>End-user tokens & OAuth</DialogTitle>
        </DialogHeader>

        <div className="space-y-6 text-[13px] text-muted-foreground">
          <p>
            End-user tokens let each user of your app authenticate with the
            dynamic API and MCP independently — with their own identity and
            optional scope restrictions.
          </p>

          {/* ── Issuing tokens ────────────────────────────────────────── */}
          <Section title="1. Issue a token for each user (server-side)">
            <p>
              From your backend, call the token endpoint with your project API
              key. Never call this from the browser.
            </p>
            <CodeBlock code={curlToken} />
            <p className="text-[12px]">
              The response includes a{" "}
              <code className="rounded bg-muted px-1 font-mono text-[11px] text-foreground">
                token
              </code>{" "}
              field. Store it securely per user. Tokens expire after the
              configured TTL (default: 30 days).
            </p>
          </Section>

          <hr className="border-border" />

          {/* ── Using tokens in API calls ─────────────────────────────── */}
          <Section title="2. Use the token in API calls">
            <p>
              Pass the token as a Bearer header in any dynamic API request:
            </p>
            <CodeBlock
              code={`curl ${projectApiUrl(projectSlug, "/<route>")} \\
  -H "Authorization: Bearer <end-user-token>"`}
            />
          </Section>

          <hr className="border-border" />

          {/* ── MCP OAuth flow ────────────────────────────────────────── */}
          <Section title="3. MCP with OAuth (per-user identity)">
            <p>
              MCP clients that support OAuth (like Claude Desktop) can
              authenticate each user independently. The client discovers the
              auth server automatically from{" "}
              <code className="rounded bg-muted px-1 font-mono text-[11px] text-foreground">
                {wellKnownUrl}
              </code>
              .
            </p>
            <p>
              Configure the MCP client without a token — it will open a browser
              window for each user:
            </p>
            <CodeBlock code={snippetMcpOauth} />
            <p className="text-[12px]">
              In the authorization form, the user pastes their personal
              end-user token (issued by your backend in step 1). The MCP client
              receives a scoped OAuth access token valid for 7 days.
            </p>
          </Section>

          <hr className="border-border" />

          {/* ── Scope groups ─────────────────────────────────────────── */}
          <Section title="Scope groups (optional)">
            <p>
              Scope groups restrict which routes a token can call. A token
              without a scope group has full access to all routes. Assign a
              scope group when issuing the token to limit exposure.
            </p>
            <div className="rounded-lg border border-border p-3 text-[12px] space-y-1">
              <p>
                <span className="font-medium text-foreground">No scope group</span>{" "}
                → token can call any route in the project
              </p>
              <p>
                <span className="font-medium text-foreground">With scope group</span>{" "}
                → token is limited to the routes in that group
              </p>
            </div>
          </Section>
        </div>
      </DialogContent>
    </Dialog>
  );
}
