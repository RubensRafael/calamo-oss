"use client";

import { useState } from "react";
import { Check, ChevronsUpDown, Shield } from "lucide-react";
import type { ScopeGroupDto } from "@calamo/shared";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { cn } from "@/lib/utils";

interface ScopeGroupComboboxProps {
  value: string;
  onChange: (value: string) => void;
  scopeGroups: ScopeGroupDto[];
}

export function ScopeGroupCombobox({
  value,
  onChange,
  scopeGroups,
}: ScopeGroupComboboxProps) {
  const [open, setOpen] = useState(false);
  const selected = scopeGroups.find((g) => g.slug === value);
  const isInvalid = value !== "" && !selected;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className={cn(
            "flex h-9 w-full items-center justify-between rounded-md border bg-background px-3 py-2 text-sm transition-colors hover:bg-accent",
            isInvalid ? "border-destructive" : "border-input",
          )}
        >
          <span
            className={cn(
              "flex items-center gap-2 truncate font-mono text-[12.5px]",
              !value && "text-muted-foreground",
            )}
          >
            <Shield className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
            {value || "Pick a scope group"}
          </span>
          <ChevronsUpDown className="ml-2 h-3.5 w-3.5 shrink-0 opacity-50" />
        </button>
      </PopoverTrigger>
      <PopoverContent
        className="w-[--radix-popover-trigger-width] p-0"
        align="start"
      >
        <Command>
          <CommandInput placeholder="Search scope groups..." />
          <CommandList>
            <CommandEmpty>No scope groups in this project.</CommandEmpty>
            <CommandGroup>
              {scopeGroups.map((group) => (
                <CommandItem
                  key={group.id}
                  value={group.slug}
                  onSelect={() => {
                    onChange(group.slug);
                    setOpen(false);
                  }}
                >
                  <Check
                    className={cn(
                      "mr-2 h-4 w-4",
                      value === group.slug ? "opacity-100" : "opacity-0",
                    )}
                  />
                  <span className="font-mono text-[12.5px]">{group.slug}</span>
                  {group.name !== group.slug && (
                    <span className="ml-2 text-[11px] text-muted-foreground">
                      {group.name}
                    </span>
                  )}
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

interface ScopeGroupMultiSelectProps {
  value: string[];
  onChange: (value: string[]) => void;
  scopeGroups: ScopeGroupDto[];
}

export function ScopeGroupMultiSelect({
  value,
  onChange,
  scopeGroups,
}: ScopeGroupMultiSelectProps) {
  const toggle = (slug: string) => {
    onChange(
      value.includes(slug) ? value.filter((s) => s !== slug) : [...value, slug],
    );
  };

  return (
    <div className="rounded-md border border-input bg-background p-2 space-y-1">
      {scopeGroups.length === 0 && (
        <p className="text-[12px] text-muted-foreground px-1">
          No scope groups in this project.
        </p>
      )}
      {scopeGroups.map((group) => {
        const checked = value.includes(group.slug);
        const isInvalid = value.some(
          (s) => !scopeGroups.find((g) => g.slug === s),
        );
        return (
          <label
            key={group.id}
            className={cn(
              "flex items-center gap-2 rounded px-2 py-1 cursor-pointer hover:bg-accent",
              isInvalid && "text-destructive",
            )}
          >
            <input
              type="checkbox"
              checked={checked}
              onChange={() => toggle(group.slug)}
              className="h-3.5 w-3.5"
            />
            <span className="font-mono text-[12px]">{group.slug}</span>
            {group.name !== group.slug && (
              <span className="text-[11px] text-muted-foreground">
                {group.name}
              </span>
            )}
          </label>
        );
      })}
    </div>
  );
}
