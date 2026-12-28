"use client";

import { Check } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import type { PlanDefinition } from "./plan-definitions";

export interface PlanCardAction {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  variant?: "default" | "outline";
}

interface PlanCardProps {
  definition: PlanDefinition;
  /** Current active plan: green background + ring. Used for the selected plan in selector mode and for the current plan in billing view. */
  selected?: boolean;
  /** Upgrade target: ring highlight without background. Signals the recommended direction without competing with the current plan. */
  promoted?: boolean;
  /** Hides price and feature list — used for the current plan card in billing view and for downgrade targets. */
  compact?: boolean;
  /** Makes the entire card clickable — use in selector/picker contexts. */
  onSelect?: () => void;
  /** Renders a button in the card footer — use in static/billing contexts. */
  action?: PlanCardAction;
}

export function PlanCard({ definition, selected, promoted, compact, onSelect, action }: PlanCardProps) {
  return (
    <Card
      role={onSelect ? "radio" : undefined}
      aria-checked={onSelect ? selected : undefined}
      tabIndex={onSelect ? 0 : undefined}
      onClick={onSelect}
      onKeyDown={
        onSelect
          ? (e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onSelect();
              }
            }
          : undefined
      }
      className={cn(
        onSelect && "cursor-pointer select-none",
        selected && "bg-primary/10 border-primary ring-2 ring-primary",
        !selected && promoted && "border-primary/50 ring-1 ring-primary/40",
      )}
    >
      <CardHeader>
        <div className="flex items-center justify-between">
          <CardTitle>{definition.name}</CardTitle>
          {selected && <Check className="size-4 text-primary" />}
        </div>
        <CardDescription>{definition.blurb}</CardDescription>
      </CardHeader>
      {!compact && (
        <CardContent className="space-y-4">
          <p className="text-2xl font-semibold">{definition.price}</p>
          <ul className="space-y-2">
            {definition.features.map((feature) => (
              <li key={feature} className="flex items-center gap-2 text-sm">
                <Check className="size-4 text-primary" />
                {feature}
              </li>
            ))}
          </ul>
        </CardContent>
      )}
      {action && (
        <CardFooter>
          <Button
            className="w-full"
            variant={action.variant ?? "default"}
            onClick={(e) => {
              e.stopPropagation();
              action.onClick();
            }}
            disabled={action.disabled}
          >
            {action.label}
          </Button>
        </CardFooter>
      )}
    </Card>
  );
}
