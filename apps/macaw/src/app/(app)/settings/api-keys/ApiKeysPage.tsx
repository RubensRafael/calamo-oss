"use client";

import { useState } from "react";
import { Copy, KeyRound, Link2, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useProject } from "@/contexts/ProjectContext";
import { useQuery } from "@/hooks/use-query";
import type { ApiKeyResponseDto } from "@calamo/shared";
import {
  listApiKeys,
  createApiKey,
  revokeApiKey,
} from "@/data/services/api-keys.api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { TextH1, TextMuted } from "@/components/ui/typography";
import { projectMcpUrl } from "@/lib/project-url";

export default function ApiKeysPage() {
  const { currentProject } = useProject();

  if (!currentProject) {
    return <TextMuted>Select a project first.</TextMuted>;
  }

  return (
    <ApiKeysContent
      projectId={currentProject.id}
      projectSlug={currentProject.slug}
    />
  );
}

function ApiKeysContent({
  projectId,
  projectSlug,
}: {
  projectId: string;
  projectSlug: string;
}) {
  const keysQuery = useQuery(
    () => listApiKeys(projectId).then((r) => r.data ?? []),
    [projectId],
  );

  const [creating, setCreating] = useState(false);
  const [label, setLabel] = useState("");
  const [newToken, setNewToken] = useState<string | null>(null);

  const handleCreate = async () => {
    if (!label.trim()) return;
    setCreating(true);
    const result = await createApiKey(projectId, label.trim());
    setCreating(false);
    if (result.errors) {
      toast.error(result.errors[0]);
      return;
    }
    setLabel("");
    setNewToken(result.data!.token);
    await keysQuery.refetch();
  };

  const handleRevoke = async (key: ApiKeyResponseDto) => {
    if (!confirm(`Revoke key "${key.label}"? This cannot be undone.`)) return;
    const result = await revokeApiKey(projectId, key.id);
    if (result.errors) {
      toast.error(result.errors[0]);
      return;
    }
    toast.success("Key revoked");
    await keysQuery.refetch();
  };

  const keys = keysQuery.data ?? [];
  const activeKeys = keys.filter((k: ApiKeyResponseDto) => !k.revokedAt);
  const revokedKeys = keys.filter((k: ApiKeyResponseDto) => k.revokedAt);

  const mcpUrl = projectMcpUrl(projectSlug);
  const apiKey = "<api-key>";

  const snippetClaudeDesktop = JSON.stringify(
    {
      mcpServers: {
        [projectSlug]: {
          command: "npx",
          args: [
            "mcp-remote",
            mcpUrl,
            "--header",
            `Authorization:Bearer ${apiKey}`,
          ],
        },
      },
    },
    null,
    2,
  );

  const snippetHttp = JSON.stringify(
    {
      mcpServers: {
        [projectSlug]: {
          type: "http",
          url: mcpUrl,
          headers: { Authorization: `Bearer ${apiKey}` },
        },
      },
    },
    null,
    2,
  );


  return (
    <div className="mx-auto max-w-2xl space-y-8">
      <div>
        <TextH1 className="mb-1">API Keys</TextH1>
        <TextMuted>
          Keys allow external consumers to call this project&apos;s dynamic API
          routes. Send them as{" "}
          <code className="rounded bg-muted px-1 font-mono text-[12px]">
            Authorization: Bearer &lt;token&gt;
          </code>
          .
        </TextMuted>
      </div>

      {/* Create form */}
      <div className="space-y-2">
        <p className="text-[13px] font-medium">New key</p>
        <div className="flex flex-wrap gap-2">
          <Input
            placeholder="Label (e.g. production, staging)"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") void handleCreate();
            }}
            className="h-9 flex-1 min-w-0 font-mono text-[12px]"
          />
          <Button
            size="sm"
            onClick={() => void handleCreate()}
            disabled={creating || !label.trim()}
          >
            {creating ? <Spinner /> : <Plus className="h-3.5 w-3.5" />}
            Create
          </Button>
        </div>
      </div>

      {/* One-time token reveal */}
      {newToken && (
        <div className="rounded-lg border border-primary/40 bg-primary-soft/20 p-4 space-y-2">
          <p className="text-[13px] font-medium text-foreground">
            Copy your token — it won&apos;t be shown again.
          </p>
          <div className="flex items-center gap-2">
            <code className="flex-1 truncate rounded bg-muted px-3 py-2 font-mono text-[12px] text-foreground">
              {newToken}
            </code>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                void navigator.clipboard.writeText(newToken);
                toast.success("Copied");
              }}
            >
              <Copy className="h-3.5 w-3.5" />
            </Button>
          </div>
          <button
            type="button"
            onClick={() => setNewToken(null)}
            className="text-[11px] text-muted-foreground underline hover:text-foreground"
          >
            I&apos;ve copied it
          </button>
        </div>
      )}

      {/* Active keys */}
      {keysQuery.isLoading ? (
        <Spinner />
      ) : (
        <div className="space-y-3">
          {activeKeys.length === 0 && !newToken && (
            <TextMuted className="text-[13px]">No active keys.</TextMuted>
          )}
          {activeKeys.map((key) => (
            <KeyRow
              key={key.id}
              apiKey={key}
              onRevoke={() => void handleRevoke(key)}
            />
          ))}
          {revokedKeys.length > 0 && (
            <details className="group">
              <summary className="cursor-pointer text-[12px] text-muted-foreground hover:text-foreground">
                {revokedKeys.length} revoked key
                {revokedKeys.length > 1 ? "s" : ""}
              </summary>
              <div className="mt-2 space-y-2">
                {revokedKeys.map((key) => (
                  <KeyRow key={key.id} apiKey={key} />
                ))}
              </div>
            </details>
          )}
        </div>
      )}

      {/* Connect via MCP */}
      <div className="space-y-4">
        <div>
          <p className="text-[13px] font-medium">Connect via MCP</p>
          <p className="text-[12px] text-muted-foreground mt-0.5">
            Your project&apos;s route actions are exposed as MCP tools. Create
            an API key above, then paste it into a snippet below.
          </p>
        </div>

        {/* Highlighted MCP URL */}
        <div className="rounded-lg border border-primary/40 bg-primary-soft/20 p-4 space-y-2">
          <div className="flex items-center gap-2">
            <Link2 className="h-4 w-4 shrink-0 text-primary" />
            <p className="text-[13px] font-semibold text-foreground">
              Your MCP connector URL
            </p>
          </div>
          <div className="flex items-center gap-2">
            <code className="flex-1 truncate rounded bg-muted px-3 py-2 font-mono text-[12px] text-foreground">
              {mcpUrl}
            </code>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                void navigator.clipboard.writeText(mcpUrl);
                toast.success("Copied");
              }}
            >
              <Copy className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>

        {/* Quick start sequence */}
        <ol className="space-y-2">
          <ConnectStep step={1}>
            Open your preferred MCP client (Claude Desktop, Cursor, ChatGPT,
            …).
          </ConnectStep>
          <ConnectStep step={2}>
            Add a new connector using the{" "}
            <span className="font-medium text-foreground">URL above</span>.
          </ConnectStep>
          <ConnectStep step={3}>
            When the client connects, an Auth page will appear (see the{" "}
            <span className="font-medium text-foreground">MCP Auth page</span>).
            Paste an API key created above in the authentication form — or
            instruct your users to use their own end-user tokens (
            <span className="font-medium text-foreground">see the Access tab</span>
            ).
          </ConnectStep>
          <ConnectStep step={4}>
            Done — your project&apos;s route actions are available as tools.
          </ConnectStep>
        </ol>

        {/* OAuth authentication */}
        <div className="rounded-lg border border-border p-4 space-y-2">
          <p className="text-[12px] font-semibold">
            OAuth — per-user identity
          </p>
          <p className="text-[11.5px] text-muted-foreground leading-relaxed">
            MCP clients that support OAuth (Claude Desktop, ChatGPT, and
            others) discover the auth server automatically from the MCP URL and
            open a browser window. When the client asks for authorization, paste
            the{" "}
            <span className="font-medium text-foreground">
              API key created above
            </span>{" "}
            — or an{" "}
            <span className="font-medium text-foreground">end-user token</span>{" "}
            (see the Access tab). This enables per-user identity and scope
            restrictions.
          </p>
        </div>

        <McpSnippet
          label="Cursor / Cline / Claude Code"
          note="Native HTTP — no proxy needed"
          snippet={snippetHttp}
        />
        <McpSnippet
          label="Claude Desktop (direct API key)"
          note="Requires npx mcp-remote (stdio proxy)"
          snippet={snippetClaudeDesktop}
        />
      </div>
    </div>
  );
}

function ConnectStep({
  step,
  children,
}: {
  step: number;
  children: React.ReactNode;
}) {
  return (
    <li className="flex items-start gap-3">
      <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary text-[11px] font-semibold text-primary-foreground">
        {step}
      </span>
      <p className="text-[12px] text-muted-foreground leading-relaxed">
        {children}
      </p>
    </li>
  );
}

function McpSnippet({
  label,
  note,
  snippet,
}: {
  label: string;
  note: string;
  snippet: string;
}) {
  return (
    <div className="rounded-lg border border-border bg-background p-4 space-y-2">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-[13px] font-medium">{label}</p>
          <p className="text-[11px] text-muted-foreground">{note}</p>
        </div>
        <Button
          size="sm"
          variant="ghost"
          onClick={() => {
            void navigator.clipboard.writeText(snippet);
            toast.success("Copied");
          }}
        >
          <Copy className="h-3.5 w-3.5" />
          Copy
        </Button>
      </div>
      <pre className="overflow-x-auto rounded bg-muted p-3 font-mono text-[11px] text-foreground">
        {snippet}
      </pre>
    </div>
  );
}

function KeyRow({
  apiKey,
  onRevoke,
}: {
  apiKey: ApiKeyResponseDto;
  onRevoke?: () => void;
}) {
  const revoked = !!apiKey.revokedAt;
  return (
    <div
      className={`flex flex-col gap-2 rounded-lg border px-4 py-3 transition-colors sm:flex-row sm:items-center sm:gap-3 ${
        revoked
          ? "border-border opacity-50"
          : "border-border bg-background"
      }`}
    >
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <KeyRound className="h-4 w-4 shrink-0 text-muted-foreground" />
        <div className="min-w-0 flex-1">
          <p className="font-mono text-[13px] font-medium">{apiKey.label}</p>
          <p className="font-mono text-[11px] text-muted-foreground">
            {apiKey.prefix}••••••••
            {revoked && (
              <span className="ml-2 text-destructive">
                revoked {new Date(apiKey.revokedAt!).toLocaleDateString()}
              </span>
            )}
          </p>
        </div>
      </div>
      <div className="flex items-center gap-2">
        <p className="shrink-0 font-mono text-[11px] text-muted-foreground">
          {new Date(apiKey.createdAt).toLocaleDateString()}
        </p>
        {!revoked && onRevoke && (
          <Button
            size="sm"
            variant="ghost"
            onClick={onRevoke}
            className="h-7 w-7 shrink-0 px-0 text-muted-foreground hover:text-destructive"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        )}
      </div>
    </div>
  );
}
