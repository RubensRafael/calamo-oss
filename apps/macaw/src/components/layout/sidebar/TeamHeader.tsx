"use client";

import { Boxes, Plus } from "lucide-react";
import { useTeam } from "@/contexts/TeamContext";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { CreateTeamModal } from "@/app/(app)/home/components/CreateTeamModal";
import { useUser } from "@/contexts/UserContext";

export function TeamHeader() {
  const { currentTeam, userTeams, setCurrentTeam } = useTeam();
  const { refreshUser } = useUser();

  if (!currentTeam) {
    return (
      <div className="px-3 pt-3">
        <CreateTeamModal
          onSuccess={(teamId) => {
            setCurrentTeam(teamId);
            refreshUser();
          }}
          trigger={
            <button className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13px] text-muted-foreground transition-colors hover:bg-sidebar-accent">
              <Plus className="h-3.5 w-3.5 shrink-0" />
              <span className="font-mono text-[12.5px]">Create team</span>
            </button>
          }
        />
      </div>
    );
  }

  return (
    <div className="px-3 pt-3">
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left transition-colors hover:bg-sidebar-accent">
            <div className="flex h-6 w-6 items-center justify-center rounded-md bg-foreground text-[11px] font-semibold text-background">
              {currentTeam.name.charAt(0).toUpperCase()}
            </div>
            <div className="min-w-0 flex-1">
              <div className="truncate text-[13px] font-semibold text-sidebar-foreground">
                {currentTeam.name}
              </div>
            </div>
            <Boxes className="h-3.5 w-3.5 text-muted-foreground" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          side="bottom"
          align="start"
          className="min-w-56 rounded-lg"
        >
          {userTeams.map((team) => (
            <DropdownMenuItem
              key={team.id}
              className="cursor-pointer"
              onClick={() => setCurrentTeam(team.id)}
            >
              <div className="mr-2 flex h-5 w-5 items-center justify-center rounded bg-foreground text-[10px] font-bold text-background">
                {team.name.charAt(0).toUpperCase()}
              </div>
              <span className="text-[13px]">{team.name}</span>
              {currentTeam.id === team.id && (
                <span className="ml-auto h-1.5 w-1.5 rounded-full bg-primary" />
              )}
            </DropdownMenuItem>
          ))}
          <DropdownMenuSeparator />
          <CreateTeamModal
            onSuccess={(teamId) => {
              setCurrentTeam(teamId);
              refreshUser();
            }}
            trigger={
              <DropdownMenuItem
                className="cursor-pointer"
                onSelect={(e) => e.preventDefault()}
              >
                <span className="text-[13px]">+ Create team</span>
              </DropdownMenuItem>
            }
          />
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
