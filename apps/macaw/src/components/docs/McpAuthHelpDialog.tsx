"use client";

import { HelpCircle } from "lucide-react";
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

export function McpAuthHelpDialog({
  projectSlug,
  mcpUrl,
}: {
  projectSlug: string;
  mcpUrl: string;
}) {
  const authBaseUrl = mcpUrl.replace(/\/mcp$/, "");

  const snippetDirectHttp = JSON.stringify(
    {
      mcpServers: {
        [projectSlug]: {
          type: "http",
          url: mcpUrl,
          headers: { Authorization: "Bearer <your-api-key>" },
        },
      },
    },
    null,
    2,
  );

  const snippetDirectDesktop = JSON.stringify(
    {
      mcpServers: {
        [projectSlug]: {
          command: "npx",
          args: [
            "mcp-remote",
            mcpUrl,
            "--header",
            "Authorization:Bearer <your-api-key>",
          ],
        },
      },
    },
    null,
    2,
  );

  const snippetOauthDesktop = JSON.stringify(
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
          aria-label="MCP authentication help"
          className="inline-flex items-center text-muted-foreground transition-colors hover:text-foreground"
        >
          <HelpCircle className="h-3.5 w-3.5" />
        </button>
      </DialogTrigger>

      <DialogContent className="max-h-[85vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Connecting MCP clients</DialogTitle>
        </DialogHeader>

        <div className="space-y-6 text-[13px] text-muted-foreground">
          <p>
            MCP clients authenticate to{" "}
            <code className="rounded bg-muted px-1 font-mono text-[11px] text-foreground">
              {mcpUrl}
            </code>{" "}
            using a Bearer token. Two methods are supported.
          </p>

          {/* ── Method 1: API key ─────────────────────────────────────── */}
          <Section title="Method 1 — API key (simpler)">
            <p>
              Pass an API key directly in the{" "}
              <code className="rounded bg-muted px-1 font-mono text-[11px] text-foreground">
                Authorization
              </code>{" "}
              header. Any API key created in this page works. The MCP client
              acts on behalf of the whole project, with no per-user identity.
            </p>

            <p className="font-medium text-foreground">
              Cursor / Cline / Claude Code (native HTTP):
            </p>
            <CodeBlock code={snippetDirectHttp} />

            <p className="font-medium text-foreground">Claude Desktop (via mcp-remote):</p>
            <CodeBlock code={snippetDirectDesktop} />
          </Section>

          <hr className="border-border" />

          {/* ── Method 2: OAuth ───────────────────────────────────────── */}
          <Section title="Method 2 — OAuth (per-user identity)">
            <p>
              When the MCP client supports OAuth, it discovers the authorization
              server automatically via{" "}
              <code className="rounded bg-muted px-1 font-mono text-[11px] text-foreground">
                /.well-known/oauth-authorization-server
              </code>{" "}
              and opens a browser window for the user to authenticate.
            </p>
            <p>
              In the authorization form, the user pastes either an{" "}
              <span className="font-medium text-foreground">API key</span> or an{" "}
              <span className="font-medium text-foreground">
                end-user token
              </span>{" "}
              (issued from the Access tab). This enables per-user identity and
              scope restrictions.
            </p>

            <p className="font-medium text-foreground">
              Claude Desktop (OAuth auto-discovery — no token in config):
            </p>
            <CodeBlock code={snippetOauthDesktop} />

            <p className="text-[12px]">
              On first connection, Claude Desktop opens a browser to{" "}
              <code className="rounded bg-muted px-1 font-mono text-[11px] text-foreground">
                {authBaseUrl}/authorize
              </code>{" "}
              where the user pastes their token.
            </p>
          </Section>

          <hr className="border-border" />

          {/* ── When to use which ─────────────────────────────────────── */}
          <Section title="Which method should I use?">
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-lg border border-border p-3 space-y-1">
                <p className="font-medium text-foreground">API key (direct)</p>
                <p className="text-[12px]">
                  Best for single-user or developer setups. Simpler config, no
                  browser flow.
                </p>
              </div>
              <div className="rounded-lg border border-border p-3 space-y-1">
                <p className="font-medium text-foreground">OAuth</p>
                <p className="text-[12px]">
                  Best when multiple end-users each need their own identity and
                  scope restrictions.
                </p>
              </div>
            </div>
          </Section>
        </div>
      </DialogContent>
    </Dialog>
  );
}
