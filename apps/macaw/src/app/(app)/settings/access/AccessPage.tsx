"use client";

import { useState } from "react";
import { Copy, Plus, Shield, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useProject } from "@/contexts/ProjectContext";
import { useQuery } from "@/hooks/use-query";
import { displayArrayToastErrors } from "@/lib/utils";
import {
  listScopeGroups,
  createScopeGroup,
  deleteScopeGroup,
} from "@/data/services/access.api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { TextH1, TextMuted } from "@/components/ui/typography";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import type { ActionResponseDto, ScopeGroupDto } from "@calamo/shared";
import { projectApiUrl } from "@/lib/project-url";

export default function AccessPage() {
  const { currentProject } = useProject();
  if (!currentProject) return <TextMuted>Select a project first.</TextMuted>;
  return (
    <AccessContent
      projectId={currentProject.id}
      projectSlug={currentProject.slug}
    />
  );
}

function AccessContent({
  projectId,
  projectSlug,
}: {
  projectId: string;
  projectSlug: string;
}) {
  const { actions } = useProject();
  const routeActions = actions.filter((a) => a.type === "route");

  const groupsQuery = useQuery(
    () => listScopeGroups(projectId).then((r) => r.data ?? []),
    [projectId],
  );

  const tokensEndpoint = projectApiUrl(projectSlug, "/_tokens");

  const createSnippet = JSON.stringify(
    {
      name: "user@example.com",
      scopeGroup: "<scope-group-slug>",
      expiresAt: "2026-12-31T23:59:59Z",
      metadata: { userId: "123", role: "customer" },
    },
    null,
    2,
  );

  const curlCreate = `curl -X POST ${tokensEndpoint} \\
  -H "Authorization: Bearer <api-key>" \\
  -H "Content-Type: application/json" \\
  -d '${JSON.stringify({ name: "user@example.com", scopeGroup: "<scope-group-slug>" })}'`;

  const curlUse = `curl ${projectApiUrl(projectSlug, "/<route>")} \\
  -H "Authorization: Bearer <end-user-token>"`;

  return (
    <div className="mx-auto max-w-2xl space-y-10">
      <div>
        <TextH1 className="mb-1">End-User Access</TextH1>
        <TextMuted>
          Issue short-lived tokens to your end users so they can call this
          project&apos;s dynamic API routes directly. Scope groups let you
          restrict which routes a token can call.
        </TextMuted>
      </div>

      {/* ── Scope Groups ──────────────────────────────────────────────── */}
      <section className="space-y-4">
        <div>
          <p className="text-[13px] font-medium">Scope Groups</p>
          <p className="text-[12px] text-muted-foreground mt-0.5">
            Define named sets of allowed route actions. A token without a scope
            group has full access.
          </p>
        </div>

        <ScopeGroupForm
          projectId={projectId}
          routeActions={routeActions}
          onCreated={() => void groupsQuery.refetch()}
        />

        {groupsQuery.isLoading ? (
          <Spinner />
        ) : groupsQuery.data?.length === 0 ? (
          <TextMuted className="text-[12px]">
            No scope groups yet. Tokens without a group have full project
            access.
          </TextMuted>
        ) : (
          <div className="space-y-2">
            {groupsQuery.data?.map((group) => (
              <ScopeGroupRow
                key={group.id}
                group={group}
                routeActions={routeActions}
                projectId={projectId}
                onDeleted={() => void groupsQuery.refetch()}
              />
            ))}
          </div>
        )}
      </section>

      <hr className="border-border" />

      {/* ── Issuing tokens ────────────────────────────────────────────── */}
      <section className="space-y-4">
        <div>
          <p className="text-[13px] font-medium">Issuing Tokens</p>
          <p className="text-[12px] text-muted-foreground mt-0.5">
            From your backend, call{" "}
            <code className="rounded bg-muted px-1 font-mono text-[11px]">
              POST /api/_tokens
            </code>{" "}
            with your project API key to generate a token for an end user.
          </p>
        </div>

        <CodeSnippet
          label="Create a token (server-side)"
          note="Requires an API key or dashboard token — never call from the browser"
          code={curlCreate}
        />

        <CodeSnippet
          label="Request body"
          note="scopeGroup and expiresAt are optional"
          code={createSnippet}
          language="json"
        />

        <CodeSnippet
          label="Use the token (client-side)"
          note="Pass the returned token as a Bearer header on any dynamic API call"
          code={curlUse}
        />

        {/* ISSUE_TOKEN command */}
        <div className="rounded-lg border border-border p-4 space-y-3">
          <p className="text-[12px] font-semibold">
            Alternative: ISSUE_TOKEN command
          </p>
          <p className="text-[11.5px] text-muted-foreground leading-relaxed">
            Instead of calling{" "}
            <code className="rounded bg-muted px-1 font-mono text-[11px] text-foreground">
              POST /_tokens
            </code>{" "}
            from your backend, you can issue tokens directly inside an action
            using the{" "}
            <code className="rounded bg-muted px-1 font-mono text-[11px] text-foreground">
              ISSUE_TOKEN
            </code>{" "}
            engine command. This is how the built-in{" "}
            <span className="font-medium text-foreground">
              register / login
            </span>{" "}
            actions work when you enable user auth on the tables page. The
            command takes an object plural and a record{" "}
            <code className="rounded bg-muted px-1 font-mono text-[11px] text-foreground">
              id
            </code>{" "}
            as arguments and returns the token string as its output — which you
            can then return from the action or pass to another step.
          </p>

          <p className="text-[11.5px] text-muted-foreground leading-relaxed">
            Regardless of how the token was issued, subsequent actions
            authenticated with it can read its metadata via{" "}
            <code className="rounded bg-muted px-1 font-mono text-[11px] text-foreground">
              ref.token.metadata
            </code>
            . What that metadata contains depends on the method:
          </p>
          <div className="space-y-1.5 pl-3 border-l-2 border-border">
            <p className="text-[11.5px] text-muted-foreground leading-relaxed">
              <span className="font-medium text-foreground">
                Via POST /_tokens
              </span>{" "}
              — the{" "}
              <code className="rounded bg-muted px-1 font-mono text-[11px] text-foreground">
                metadata
              </code>{" "}
              object you pass in the request body is stored verbatim and
              available as{" "}
              <code className="rounded bg-muted px-1 font-mono text-[11px] text-foreground">
                ref.token.metadata
              </code>
              .
            </p>
            <p className="text-[11.5px] text-muted-foreground leading-relaxed">
              <span className="font-medium text-foreground">
                Via ISSUE_TOKEN command
              </span>{" "}
              — fields on the object that have the{" "}
              <span className="font-medium text-foreground">
                Auth token metadata
              </span>{" "}
              flag enabled are read from the record at issue time and embedded
              as metadata. Toggle this flag per field in the Fields tab.
            </p>
          </div>
        </div>

        {/* Built-in user setup */}
        <div className="rounded-lg border border-border p-4 space-y-2">
          <p className="text-[12px] font-semibold">
            Quick setup: built-in user auth
          </p>
          <p className="text-[11.5px] text-muted-foreground leading-relaxed">
            On the <span className="font-medium text-foreground">Tables</span>{" "}
            page, click{" "}
            <span className="font-medium text-foreground">
              Set up User Auth
            </span>{" "}
            on any object to automatically add{" "}
            <code className="rounded bg-muted px-1 font-mono text-[11px] text-foreground">
              email
            </code>{" "}
            and{" "}
            <code className="rounded bg-muted px-1 font-mono text-[11px] text-foreground">
              password_hash
            </code>{" "}
            fields plus{" "}
            <span className="font-medium text-foreground">register</span> and{" "}
            <span className="font-medium text-foreground">login</span> route
            actions pre-wired with{" "}
            <code className="rounded bg-muted px-1 font-mono text-[11px] text-foreground">
              DB_VERIFY_PASSWORD
            </code>{" "}
            and{" "}
            <code className="rounded bg-muted px-1 font-mono text-[11px] text-foreground">
              ISSUE_TOKEN
            </code>
            . The actions are published immediately, so they work in production
            right after setup.
          </p>
        </div>
      </section>
    </div>
  );
}

function ScopeGroupForm({
  projectId,
  routeActions,
  onCreated,
}: {
  projectId: string;
  routeActions: ActionResponseDto[];
  onCreated: () => void;
}) {
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [slugLocked, setSlugLocked] = useState(false);
  const [selectedActions, setSelectedActions] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);

  const handleNameChange = (val: string) => {
    setName(val);
    if (!slugLocked) {
      setSlug(
        val
          .toLowerCase()
          .replace(/\s+/g, "_")
          .replace(/[^a-z0-9_]/g, ""),
      );
    }
  };

  const toggleAction = (id: string) => {
    setSelectedActions((prev) =>
      prev.includes(id) ? prev.filter((a) => a !== id) : [...prev, id],
    );
  };

  const handleSubmit = async () => {
    if (!name.trim() || !slug.trim()) return;
    setSubmitting(true);
    const result = await createScopeGroup(projectId, {
      name: name.trim(),
      slug: slug.trim(),
      actionIds: selectedActions,
    });
    setSubmitting(false);
    if (result.errors) {
      displayArrayToastErrors(result.errors);
      return;
    }
    setName("");
    setSlug("");
    setSlugLocked(false);
    setSelectedActions([]);
    onCreated();
  };

  return (
    <div className="rounded-lg border border-border p-4 space-y-3">
      <p className="text-[12px] font-medium text-muted-foreground uppercase tracking-wide">
        New scope group
      </p>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1">
          <p className="text-[11px] text-muted-foreground">Display name</p>
          <Input
            placeholder="Read Only"
            value={name}
            onChange={(e) => handleNameChange(e.target.value)}
            className="h-8 text-[12px]"
          />
        </div>
        <div className="space-y-1">
          <p className="text-[11px] text-muted-foreground">
            Slug (used in API)
          </p>
          <Input
            placeholder="read_only"
            value={slug}
            onChange={(e) => {
              setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ""));
              setSlugLocked(true);
            }}
            className="h-8 font-mono text-[12px]"
          />
        </div>
      </div>

      {routeActions.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-[11px] text-muted-foreground">
            Allowed route actions{" "}
            <span className="text-muted-foreground/60">
              (leave empty = full access)
            </span>
          </p>
          <div className="flex flex-wrap gap-1.5">
            {routeActions.map((action) => {
              const selected = selectedActions.includes(action.id);
              return (
                <button
                  key={action.id}
                  type="button"
                  onClick={() => toggleAction(action.id)}
                  className={`rounded border px-2 py-0.5 font-mono text-[11px] transition-colors ${
                    selected
                      ? "border-primary bg-primary/10 text-primary"
                      : "border-border text-muted-foreground hover:border-primary/40"
                  }`}
                >
                  {action.name}
                </button>
              );
            })}
          </div>
        </div>
      )}

      <Button
        size="sm"
        onClick={() => void handleSubmit()}
        disabled={submitting || !name.trim() || !slug.trim()}
      >
        {submitting ? <Spinner /> : <Plus className="h-3.5 w-3.5" />}
        Create group
      </Button>
    </div>
  );
}

function ScopeGroupRow({
  group,
  routeActions,
  projectId,
  onDeleted,
}: {
  group: ScopeGroupDto;
  routeActions: ActionResponseDto[];
  projectId: string;
  onDeleted: () => void;
}) {
  const [pendingConfirm, setPendingConfirm] = useState<{
    token: string;
    warnings: string[];
  } | null>(null);

  const handleDelete = async () => {
    const result = await deleteScopeGroup(projectId, group.id);
    if (result.errors) {
      displayArrayToastErrors(result.errors);
      return;
    }
    const body = result.data!;
    if ("requiresConfirmation" in body && body.requiresConfirmation) {
      setPendingConfirm({
        token: body.token!,
        warnings: body.warnings,
      });
      return;
    }
    toast.success(`Scope group "${group.name}" deleted`);
    onDeleted();
  };

  const handleConfirm = async () => {
    if (!pendingConfirm) return;
    const result = await deleteScopeGroup(
      projectId,
      group.id,
      pendingConfirm.token,
    );
    setPendingConfirm(null);
    if (result.errors) {
      displayArrayToastErrors(result.errors);
      return;
    }
    toast.success(`Scope group "${group.name}" deleted`);
    onDeleted();
  };

  const actionNames = group.actionIds
    .map((id) => routeActions.find((a) => a.id === id)?.name ?? id.slice(0, 8))
    .slice(0, 5);

  return (
    <>
      <div className="flex items-start gap-3 rounded-md border border-border bg-card px-3 py-2">
        <Shield className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" />
        <div className="min-w-0 flex-1">
          <span className="text-[13px] font-medium">{group.name}</span>
          <span className="ml-2 font-mono text-[11px] text-muted-foreground">
            {group.slug}
          </span>
        </div>
        {group.actionIds.length === 0 ? (
          <span className="text-[11px] text-muted-foreground">full access</span>
        ) : (
          <div className="flex flex-wrap gap-1">
            {actionNames.map((name) => (
              <span
                key={name}
                className="rounded border border-border px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground"
              >
                {name}
              </span>
            ))}
            {group.actionIds.length > 5 && (
              <span className="text-[10px] text-muted-foreground">
                +{group.actionIds.length - 5}
              </span>
            )}
          </div>
        )}
        <Button
          size="sm"
          variant="ghost"
          onClick={() => void handleDelete()}
          className="mt-0.5 h-7 w-7 shrink-0 px-0 text-muted-foreground hover:text-destructive"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </Button>
      </div>

      <AlertDialog
        open={pendingConfirm !== null}
        onOpenChange={(open) => {
          if (!open) setPendingConfirm(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete scope group?</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-1">
                {pendingConfirm?.warnings.map((w) => (
                  <p key={w}>{w}</p>
                ))}
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => void handleConfirm()}
            >
              Delete anyway
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function CodeSnippet({
  label,
  note,
  code,
  language = "bash",
}: {
  label: string;
  note: string;
  code: string;
  language?: string;
}) {
  return (
    <div className="rounded-lg border border-border bg-background p-4 space-y-2">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-[13px] font-medium">{label}</p>
          <p className="text-[11px] text-muted-foreground">{note}</p>
        </div>
        <Button
          size="sm"
          variant="ghost"
          onClick={() => {
            void navigator.clipboard.writeText(code);
            toast.success("Copied");
          }}
          className="shrink-0"
        >
          <Copy className="h-3.5 w-3.5" />
          Copy
        </Button>
      </div>
      <pre
        className={`overflow-x-auto rounded bg-muted p-3 font-mono text-[11px] text-foreground`}
        data-language={language}
      >
        {code}
      </pre>
    </div>
  );
}
