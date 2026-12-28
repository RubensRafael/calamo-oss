"use client";

import Link from "next/link";
import type { ActionResponseDto, ObjectResponseDto } from "@calamo/shared";
import { isObjectShapedInputType, extractObjectTypeName } from "@calamo/shared";
import { useProject } from "@/contexts/ProjectContext";
import { MethodBadge } from "@/components/MethodBadge";

interface ScaffoldsTabProps {
  object: ObjectResponseDto;
}

export function ScaffoldsTab({ object }: ScaffoldsTabProps) {
  const { actions: list } = useProject();

  const expectedNames = [
    `list_${object.pluralName}`,
    `get_${object.name}_by_id`,
    `create_${object.name}`,
    `update_${object.name}_by_id`,
    `delete_${object.name}_by_id`,
  ];
  const scaffolds = expectedNames
    .map((name) => list.find((a) => a.name === name))
    .filter((a): a is ActionResponseDto => Boolean(a));

  const customTouching = list.filter((a) => {
    if (expectedNames.includes(a.name)) return false;
    return a.inputs.some((input) => {
      if (!isObjectShapedInputType(input.type)) return false;
      return extractObjectTypeName(input.type) === object.pluralName;
    });
  });

  return (
    <div className="space-y-6">
      <section>
        <h3 className="mb-2 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
          Scaffolds
        </h3>
        <div className="space-y-1.5">
          {scaffolds.length === 0 ? (
            <div className="rounded-md border border-dashed border-border p-4 text-center text-[12.5px] text-muted-foreground">
              No scaffold actions found.
            </div>
          ) : (
            scaffolds.map((action) => (
              <ScaffoldRow key={action.id} action={action} />
            ))
          )}
        </div>
      </section>

      <section>
        <h3 className="mb-2 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
          Custom actions touching {object.pluralName}
        </h3>
        <div className="space-y-1.5">
          {customTouching.length === 0 ? (
            <div className="text-[12px] text-muted-foreground">
              None yet.
            </div>
          ) : (
            customTouching.map((action) => (
              <ScaffoldRow key={action.id} action={action} />
            ))
          )}
        </div>
      </section>
    </div>
  );
}

function ScaffoldRow({ action }: { action: ActionResponseDto }) {
  const isRoute = action.type === "route" && action.method && action.path;
  return (
    <Link
      href={`/actions/${action.id}`}
      className="flex items-center justify-between rounded-md border border-border bg-card px-3 py-2 transition-colors hover:border-primary/40 hover:bg-accent"
    >
      <div className="flex min-w-0 items-center gap-3">
        {isRoute && action.method ? (
          <MethodBadge method={action.method} />
        ) : (
          <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] uppercase text-muted-foreground">
            fn
          </span>
        )}
        {isRoute && action.path && (
          <span className="font-mono text-[11.5px] text-muted-foreground">
            {action.path}
          </span>
        )}
        <span className="truncate font-mono text-[12.5px]">{action.name}</span>
      </div>
    </Link>
  );
}
