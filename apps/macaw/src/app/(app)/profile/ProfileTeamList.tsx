"use client";
import { useTeam } from "@/contexts/TeamContext";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { DoorOpen } from "lucide-react";
import { useMutation } from "@/hooks/use-mutation";
import { Spinner } from "@/components/ui/spinner";
import { leaveTeam } from "@/data/services/members.api";
import { displayArrayToastErrors } from "@/lib/utils";
import { ConfirmationModal } from "@/components/modals/ConfirmationModal";
import { TextSmall } from "@/components/ui/typography";

export function ProfileTeamList() {
  const { mutate, isLoading } = useMutation(leaveTeam);
  const { userTeams, refreshAfterLeave } = useTeam();

  const handleLeaveTeam = async (teamId: string) => {
    const result = await mutate(teamId);
    if (result.errors) {
      displayArrayToastErrors(result.errors);
      return;
    }
    refreshAfterLeave(teamId);
  };
  return (
    <div className="space-y-4">
      {userTeams.length === 0 && (
        <TextSmall>You are not a member of any teams.</TextSmall>
      )}
      {userTeams.map((team) => (
        <Card className="py-4 flex-row " key={team.id}>
          <CardContent>
            <CardTitle>{team.name}</CardTitle>
            <CardDescription>@{team.slug}</CardDescription>
          </CardContent>
          <CardFooter className="ml-auto">
            <ConfirmationModal
              onConfirm={() => handleLeaveTeam(team.id)}
              title="Leave Team"
              description={`Are you sure you want to leave the team "${team.name}"? You will lose access to any resources associated with this team.`}
              trigger={
                <Button disabled={isLoading} variant="destructive">
                  {isLoading ? <Spinner /> : <DoorOpen />}
                  Leave Team
                </Button>
              }
            />
          </CardFooter>
        </Card>
      ))}
    </div>
  );
}
