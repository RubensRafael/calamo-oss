"use client";

import { Hash } from "lucide-react";
import type { ActionInputDto } from "@calamo/shared";
import { isObjectShapedInputType } from "@calamo/shared";

interface InputsNodeProps {
  inputs: ActionInputDto[];
}

/** Standalone Inputs card, anchors the top of the vertical action flow. */
export function InputsNode({ inputs }: InputsNodeProps) {
  return (
    <div className="w-80 rounded-lg border border-dashed border-border bg-card text-card-foreground shadow-sm">
      <div className="border-b border-border px-3 py-2">
        <span className="font-mono text-[11px] uppercase tracking-wide text-muted-foreground">
          # inputs
        </span>
      </div>
      <div className="space-y-1 px-3 py-2">
        {inputs.length === 0 ? (
          <div className="font-mono text-[11px] text-muted-foreground">
            no inputs
          </div>
        ) : (
          inputs.map((input) => {
            const isObjectShaped = isObjectShapedInputType(input.type);
            return (
              <div
                key={input.name}
                className="flex items-center justify-between gap-2 font-mono text-[11px]"
              >
                <span className="flex items-center gap-1 truncate">
                  <Hash className="h-3 w-3 shrink-0 text-muted-foreground" />
                  <span className="truncate text-foreground">{input.name}</span>
                </span>
                <span
                  className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] ${
                    isObjectShaped
                      ? "border border-primary/40 text-foreground"
                      : "bg-muted text-muted-foreground"
                  }`}
                >
                  {input.type}
                </span>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
