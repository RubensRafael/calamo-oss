"use client";

import { Button } from "@/components/ui/button";
import { TextH2, TextMuted } from "@/components/ui/typography";
import { Users } from "lucide-react";
import { CreateTeamModal } from "./CreateTeamModal";
import { useUser } from "@/contexts/UserContext";
import { useTeam } from "@/contexts/TeamContext";

interface HomePageNoTeamsProps {
  onTeamCreated?: () => void;
}

export function HomePageNoTeams({ onTeamCreated }: HomePageNoTeamsProps) {
  const { refreshUser } = useUser();
  const { setCurrentTeam } = useTeam();

  const handleSuccess = (teamID: string) => {
    refreshUser().finally(() => {
      onTeamCreated?.();
    });
    setCurrentTeam(teamID);
  };

  return (
    <div className="flex items-center justify-center min-h-[60vh]">
      <div className="text-center max-w-md">
        <div className="mb-6">
          <Users className="mx-auto h-16 w-16 text-gray-400" />
        </div>
        <TextH2 className="mb-2">No teams yet</TextH2>
        <TextMuted className="mb-6">
          You&apos;re not a member of any teams yet. Create your first team or
          ask to be invited to an existing one.
        </TextMuted>

        <CreateTeamModal
          onSuccess={handleSuccess}
          trigger={
            <Button className="w-full" size="lg">
              Create New Team
            </Button>
          }
        />
      </div>
    </div>
  );
}
