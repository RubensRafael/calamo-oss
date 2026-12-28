"use client";

import { Bell, Check, ChevronDown, HelpCircle, PanelLeftClose, PanelLeftOpen, Search } from "lucide-react";
import { useTeam } from "@/contexts/TeamContext";
import { useProject } from "@/contexts/ProjectContext";
import { useIsMac } from "@/hooks/use-is-mac";
import { useSidebar } from "@/components/ui/sidebar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

interface TopbarProps {
  onOpenCommandPalette: () => void;
}

export function Topbar({ onOpenCommandPalette }: TopbarProps) {
  const { currentTeam } = useTeam();
  const { projects, currentProject, selectProject } = useProject();
  const isMac = useIsMac();
  const { toggleSidebar, open, openMobile, isMobile } = useSidebar();
  const isOpen = isMobile ? openMobile : open;

  return (
    <header className="flex h-12 shrink-0 items-center gap-2 border-b border-border bg-background px-3">
      <button
        type="button"
        onClick={toggleSidebar}
        className="flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
        title={isOpen ? "Collapse sidebar" : "Expand sidebar"}
      >
        {isOpen ? (
          <PanelLeftClose className="h-4 w-4" />
        ) : (
          <PanelLeftOpen className="h-4 w-4" />
        )}
      </button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild disabled={projects.length <= 1}>
          <div className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-[13px] hover:bg-accent">
            <div className="flex h-5 w-5 items-center justify-center rounded bg-primary text-[10px] font-bold text-primary-foreground">
              {(currentProject?.slug ?? currentTeam?.name ?? "?")
                .charAt(0)
                .toUpperCase()}
            </div>
            <span className="font-medium text-foreground">
              {currentProject?.slug ?? "no project"}
            </span>
            {currentTeam && (
              <>
                <span className="text-muted-foreground">/</span>
                <span className="text-muted-foreground">{currentTeam.name}</span>
              </>
            )}
            {projects.length > 1 && (
              <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
            )}
          </div>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-48">
          {projects.map((project) => (
            <DropdownMenuItem
              key={project.id}
              onSelect={() => selectProject(project.id)}
              className="flex items-center justify-between"
            >
              <span>{project.slug}</span>
              {project.id === currentProject?.id && (
                <Check className="h-3.5 w-3.5 text-primary" />
              )}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>

      <div className="flex-1" />

      <button
        onClick={onOpenCommandPalette}
        className="flex items-center gap-2 rounded-md border border-input bg-background px-2.5 py-1.5 text-[12.5px] text-muted-foreground transition-colors hover:bg-accent"
      >
        <Search className="h-3.5 w-3.5" />
        <span className="hidden sm:inline">Search</span>
        <kbd className="ml-6 hidden sm:inline-flex items-center gap-0.5 rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
          <span>{isMac ? "⌘" : "Ctrl"}</span>
          <span>K</span>
        </kbd>
      </button>

      <button className="flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground">
        <HelpCircle className="h-4 w-4" />
      </button>
      <button className="flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground">
        <Bell className="h-4 w-4" />
      </button>
    </header>
  );
}
