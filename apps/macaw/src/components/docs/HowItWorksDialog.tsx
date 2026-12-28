"use client";

import { startTransition, useEffect, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";

interface Step {
  title: string;
  description: string;
  /** Image URL — owner provides. Rendered as a screenshot preview. */
  image?: string;
  detail: React.ReactNode;
}

const STEPS: Step[] = [
  {
    title: "Define your data model with Objects",
    description:
      "Objects are the foundation. Each object becomes a Postgres table with typed columns and an auto-generated set of scaffold actions.",
    detail: (
      <p>
        Go to <span className="font-medium text-foreground">Tables</span> in the
        sidebar and click{" "}
        <span className="font-medium text-foreground">New object</span>. Give it
        a singular name and a plural form. Calamo creates the physical table,
        applies the schema to both production and staging, and auto-publishes
        five scaffold route actions (list, get, create, update, delete).
      </p>
    ),
  },
  {
    title: "Add typed Fields",
    description:
      "Fields map to columns. Choose a type, set nullable/required/unique flags, and optionally link to another object with a foreign key.",
    detail: (
      <p>
        Open an object → <span className="font-medium text-foreground">Fields</span> tab.
        Types:{" "}
        <code className="rounded bg-muted px-1 font-mono text-[11px] text-foreground">TEXT</code>{" "}
        <code className="rounded bg-muted px-1 font-mono text-[11px] text-foreground">NUMBER</code>{" "}
        <code className="rounded bg-muted px-1 font-mono text-[11px] text-foreground">UUID</code>{" "}
        <code className="rounded bg-muted px-1 font-mono text-[11px] text-foreground">DATETIME</code>{" "}
        <code className="rounded bg-muted px-1 font-mono text-[11px] text-foreground">ENUM</code>{" "}
        <code className="rounded bg-muted px-1 font-mono text-[11px] text-foreground">PASSWORD</code>.
        Set{" "}
        <span className="font-medium text-foreground">Relates to</span> on a{" "}
        <code className="rounded bg-muted px-1 font-mono text-[11px] text-foreground">UUID</code>{" "}
        field to create a FK constraint and enable eager loading via{" "}
        <code className="rounded bg-muted px-1 font-mono text-[11px] text-foreground">include</code>.
      </p>
    ),
  },
  {
    title: "Build Actions — commands, flow control, and routes",
    description:
      "Actions are workflows composed of engine commands. Set the type to Route to expose the action as a REST endpoint with a method and path.",
    detail: (
      <div className="space-y-2">
        <p>
          Open an action in the canvas. Drag commands from the{" "}
          <span className="font-medium text-foreground">Library</span> panel on
          the right. DB commands read/write your objects. Flow control (
          <code className="rounded bg-muted px-1 font-mono text-[11px] text-foreground">IF_ELSE</code>,{" "}
          <code className="rounded bg-muted px-1 font-mono text-[11px] text-foreground">FOR_EACH</code>)
          lets you branch and iterate.
        </p>
        <p>
          To expose an action as a REST endpoint, set its type to{" "}
          <span className="font-medium text-foreground">Route</span>, choose a
          method and a path like{" "}
          <code className="rounded bg-muted px-1 font-mono text-[11px] text-foreground">
            /orders/:id
          </code>
          . Path parameters become URL-sourced inputs automatically.
        </p>
      </div>
    ),
  },
  {
    title: "Inputs & Refs — how data flows between steps",
    description:
      "Inputs define the action's external interface. Refs wire outputs of one step into arguments of another — without writing any code.",
    detail: (
      <div className="space-y-2">
        <p>
          <span className="font-medium text-foreground">Inputs</span> declare
          what the caller must pass (body, URL params, headers). Inside a step,
          use{" "}
          <code className="rounded bg-muted px-1 font-mono text-[11px] text-foreground">
            ref.inputs.fieldName
          </code>{" "}
          to read them.
        </p>
        <p>
          Every step writes its result to a named output slot. The next step
          references it as{" "}
          <code className="rounded bg-muted px-1 font-mono text-[11px] text-foreground">
            ref.outputs.slotName
          </code>
          . Inside{" "}
          <code className="rounded bg-muted px-1 font-mono text-[11px] text-foreground">
            FOR_EACH
          </code>
          , the loop item is the{" "}
          <code className="rounded bg-muted px-1 font-mono text-[11px] text-foreground">
            iteratorVar
          </code>{" "}
          — shown with an{" "}
          <span className="font-medium text-foreground">ITER</span> badge in the
          ref picker. The type system only shows refs compatible with the
          argument you are filling.
        </p>
      </div>
    ),
  },
  {
    title: "Publish & Test",
    description:
      "The Run panel lets you invoke any action with custom inputs. Staging uses draft steps; prod uses the published snapshot.",
    detail: (
      <div className="space-y-2">
        <p>
          Open an action and click{" "}
          <span className="font-medium text-foreground">Run</span>. Toggle
          between{" "}
          <span className="font-medium text-foreground">staging</span> (draft
          steps + staging DB schema) and{" "}
          <span className="font-medium text-foreground">prod</span> (published
          snapshot + production schema).
        </p>
        <p>
          Click <span className="font-medium text-foreground">Publish</span> to
          snapshot the current steps. MCP and the public dynamic API always use
          the published snapshot.
        </p>
      </div>
    ),
  },
  {
    title: "MCP — AI assistants call your API",
    description:
      "Every published route action is automatically exposed as an MCP tool. The action's description becomes the tool description for the AI.",
    detail: (
      <p>
        Go to{" "}
        <span className="font-medium text-foreground">Settings → API Keys</span>
        , create a key, and copy the MCP snippet for your client. For per-user
        identity, use the OAuth flow — the client discovers the auth server from{" "}
        <code className="rounded bg-muted px-1 font-mono text-[11px] text-foreground">
          /.well-known/oauth-authorization-server
        </code>{" "}
        and opens a browser on first connect.
      </p>
    ),
  },
];

const ONBOARDING_KEY = "calamo_onboarding_seen";

export function HowItWorksDialog() {
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState(0);

  useEffect(() => {
    if (!localStorage.getItem(ONBOARDING_KEY)) {
      startTransition(() => setOpen(true));
    }
  }, []);

  const current = STEPS[step];
  const isFirst = step === 0;
  const isLast = step === STEPS.length - 1;

  function handleOpenChange(next: boolean) {
    setOpen(next);
    if (!next) {
      setStep(0);
      localStorage.setItem(ONBOARDING_KEY, "1");
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <button
          type="button"
          className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[12.5px] text-muted-foreground transition-colors hover:bg-sidebar-accent"
        >
          <span className="flex h-3.5 w-3.5 shrink-0 items-center justify-center font-mono text-[10px]">
            ?
          </span>
          <span className="truncate font-mono">How it works</span>
        </button>
      </DialogTrigger>

      <DialogContent className="max-w-lg overflow-hidden p-0">
        <DialogHeader className="sr-only">
          <DialogTitle>How Calamo works</DialogTitle>
        </DialogHeader>

        {/* Image slot */}
        <div className="relative flex h-48 items-center justify-center border-b border-border bg-muted/50">
          {current.image ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={current.image}
              alt={current.title}
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex flex-col items-center gap-2 text-muted-foreground/40">
              <span className="font-mono text-5xl font-bold">{step + 1}</span>
              <span className="text-[11px]">screenshot coming soon</span>
            </div>
          )}

          <div className="absolute bottom-3 left-1/2 flex -translate-x-1/2 gap-1.5">
            {STEPS.map((_, i) => (
              <button
                key={i}
                type="button"
                onClick={() => setStep(i)}
                className={`h-1.5 rounded-full transition-all ${
                  i === step
                    ? "w-4 bg-primary"
                    : "w-1.5 bg-muted-foreground/30 hover:bg-muted-foreground/50"
                }`}
                aria-label={`Go to step ${i + 1}`}
              />
            ))}
          </div>
        </div>

        {/* Content */}
        <div className="space-y-3 p-6">
          <div className="space-y-1">
            <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
              Step {step + 1} of {STEPS.length}
            </p>
            <h2 className="text-[15px] font-semibold text-foreground">
              {current.title}
            </h2>
            <p className="text-[13px] text-muted-foreground">
              {current.description}
            </p>
          </div>

          <div className="rounded-lg bg-muted/50 p-3 text-[12px] leading-relaxed text-muted-foreground">
            {current.detail}
          </div>
        </div>

        {/* Navigation */}
        <div className="flex items-center justify-between border-t border-border px-6 py-4">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setStep((s) => s - 1)}
            disabled={isFirst}
            className="gap-1"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
            Back
          </Button>

          <span className="text-[11px] text-muted-foreground">
            {step + 1} / {STEPS.length}
          </span>

          {isLast ? (
            <Button size="sm" onClick={() => setOpen(false)}>
              Done
            </Button>
          ) : (
            <Button
              size="sm"
              onClick={() => setStep((s) => s + 1)}
              className="gap-1"
            >
              Next
              <ChevronRight className="h-3.5 w-3.5" />
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
