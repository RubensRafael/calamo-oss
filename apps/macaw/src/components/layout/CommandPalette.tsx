"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Database, Globe, Code2 } from "lucide-react";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { useProject } from "@/contexts/ProjectContext";

interface CommandPaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function CommandPalette({ open, onOpenChange }: CommandPaletteProps) {
  const router = useRouter();
  const { objects, actions } = useProject();

  const navigate = (href: string) => {
    onOpenChange(false);
    router.push(href);
  };

  return (
    <CommandDialog open={open} onOpenChange={onOpenChange}>
      <CommandInput placeholder="Search objects, actions..." />
      <CommandList>
        <CommandEmpty>No results found.</CommandEmpty>
        {objects.length > 0 && (
          <CommandGroup heading="Objects">
            {objects.map((obj) => (
              <CommandItem
                key={obj.id}
                value={`object ${obj.pluralName}`}
                onSelect={() => navigate(`/tables/${obj.id}`)}
              >
                <Database className="mr-2 h-4 w-4 text-muted-foreground" />
                <span className="font-mono text-[13px]">{obj.pluralName}</span>
              </CommandItem>
            ))}
          </CommandGroup>
        )}
        {actions.length > 0 && (
          <CommandGroup heading="Actions">
            {actions.map((action) => {
              const Icon = action.type === "route" ? Globe : Code2;
              return (
                <CommandItem
                  key={action.id}
                  value={`action ${action.name}`}
                  onSelect={() => navigate(`/actions/${action.id}`)}
                >
                  <Icon className="mr-2 h-4 w-4 text-muted-foreground" />
                  <span className="font-mono text-[13px]">{action.name}</span>
                  {action.type === "route" && action.method && action.path && (
                    <span className="ml-2 text-[11px] text-muted-foreground">
                      {action.method} {action.path}
                    </span>
                  )}
                </CommandItem>
              );
            })}
          </CommandGroup>
        )}
      </CommandList>
    </CommandDialog>
  );
}

export function useCommandPaletteHotkey(
  setOpen: (fn: (prev: boolean) => boolean) => void,
) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.key === "k" || e.key === "K") && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [setOpen]);
}

export function useCommandPaletteState() {
  const [open, setOpen] = useState(false);
  useCommandPaletteHotkey(setOpen);
  return { open, setOpen };
}
