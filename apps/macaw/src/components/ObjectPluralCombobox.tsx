"use client";

import { useState } from "react";
import { Check, ChevronsUpDown, Database } from "lucide-react";
import type { ObjectResponseDto } from "@calamo/shared";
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

interface ObjectPluralComboboxProps {
  value: string;
  onChange: (value: string) => void;
  objects: ObjectResponseDto[];
}

export function ObjectPluralCombobox({
  value,
  onChange,
  objects,
}: ObjectPluralComboboxProps) {
  const [open, setOpen] = useState(false);
  const selected = objects.find((o) => o.pluralName === value);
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
            <Database className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
            {value || "Pick an object"}
          </span>
          <ChevronsUpDown className="ml-2 h-3.5 w-3.5 shrink-0 opacity-50" />
        </button>
      </PopoverTrigger>
      <PopoverContent
        className="w-[--radix-popover-trigger-width] p-0"
        align="start"
      >
        <Command>
          <CommandInput placeholder="Search objects..." />
          <CommandList>
            <CommandEmpty>No objects in this project.</CommandEmpty>
            <CommandGroup>
              {objects.map((obj) => (
                <CommandItem
                  key={obj.id}
                  value={obj.pluralName}
                  onSelect={() => {
                    onChange(obj.pluralName);
                    setOpen(false);
                  }}
                >
                  <Check
                    className={cn(
                      "mr-2 h-4 w-4",
                      value === obj.pluralName ? "opacity-100" : "opacity-0",
                    )}
                  />
                  <span className="font-mono text-[12.5px]">
                    {obj.pluralName}
                  </span>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
