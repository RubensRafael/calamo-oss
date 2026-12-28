"use client";

import {
  createContext,
  useContext,
  ReactNode,
} from "react";
import { UserRole, UserRoleEnum, type TeamResponseDto } from "@calamo/shared";
import {
  deleteTeam as api_deleteTeam,
  clearCurrentTeamId,
  getCurrentTeamId,
  getTeam,
  setCurrentTeamId,
} from "@/data/services/teams.api";
import { useUser } from "./UserContext";
import { displayArrayToastErrors } from "@/lib/utils";
import { toast } from "sonner";
import { useQuery } from "@/hooks/use-query";

interface TeamContextType {
  currentTeam: TeamResponseDto | null;
  userTeams: { id: string; name: string; slug: string; createdAt: Date }[];
  isLoading: boolean;
  setCurrentTeam: (teamId: string) => Promise<void>;
  refreshCurrentTeam: () => Promise<void>;
  userHasPermission: (role: UserRole) => boolean;
  deleteTeam: (teamId: string) => Promise<void>;
  refreshAfterLeave: (targetTeamId: string) => Promise<void>;
}

const TeamContext = createContext<TeamContextType | undefined>(undefined);

export function TeamProvider({ children }: { children: ReactNode }) {
  const { user, isAuthenticated, refreshUser } = useUser();

  const userTeams =
    user?.memberships?.map((membership) => membership.team) ?? [];

  const {
    data: currentTeamData,
    isLoading,
    refetch,
    setData: setCurrentTeamState,
  } = useQuery<TeamResponseDto | null>(async () => {
    if (!isAuthenticated || userTeams.length === 0) {
      return null;
    }
    let targetId = await getCurrentTeamId();
    const userHasCurrent = userTeams.some((team) => team.id === targetId);
    if (!targetId || !userHasCurrent) {
      targetId = userTeams[0].id;
    }
    const result = await getTeam(targetId);
    return result.data ?? null;
  }, [isAuthenticated, userTeams.map((t) => t.id).join(",")]);

  const currentTeam = isAuthenticated ? currentTeamData : null;

  const userRole =
    user?.memberships?.find(
      (membership) => membership.team.id === currentTeam?.id
    )?.role || UserRoleEnum.MEMBER;

  const userHasPermission = (requiredRole: UserRole): boolean => {
    const rolePriority: Record<UserRole, number> = {
      MEMBER: 1,
      ADMIN: 2,
      OWNER: 3,
    };
    return rolePriority[userRole] >= rolePriority[requiredRole];
  };

  const setCurrentTeam = async (teamId: string) => {
    const teamResponse = await getTeam(teamId);
    if (teamResponse.data) {
      setCurrentTeamState(teamResponse.data);
      await setCurrentTeamId(teamId);
    }
  };

  const refreshCurrentTeam = async () => {
    await refetch();
  };

  const deleteTeam = async (teamId: string) => {
    const result = await api_deleteTeam(teamId);
    if (!result.data) {
      displayArrayToastErrors(result.errors);
      return;
    }
    if (currentTeam?.id === teamId) {
      setCurrentTeamState(null);
      await clearCurrentTeamId();
      await refreshUser();
      const remaining = userTeams.filter((t) => t.id !== teamId);
      if (remaining.length > 0) {
        await setCurrentTeam(remaining[0].id);
      }
    } else {
      await refreshUser();
    }
    toast.success("Team deleted");
  };

  const refreshAfterLeave = async (targetTeamId: string) => {
    await refreshUser();
    setCurrentTeamState(null);
    await clearCurrentTeamId();
    const remaining = userTeams.filter((t) => t.id !== targetTeamId);
    if (remaining.length > 0) {
      await setCurrentTeam(remaining[0].id);
    }
  };

  const value: TeamContextType = {
    userHasPermission,
    currentTeam,
    userTeams,
    isLoading,
    setCurrentTeam,
    refreshCurrentTeam,
    deleteTeam,
    refreshAfterLeave,
  };

  return <TeamContext.Provider value={value}>{children}</TeamContext.Provider>;
}

export function useTeam() {
  const context = useContext(TeamContext);
  if (context === undefined) {
    throw new Error("useTeam must be used within a TeamProvider");
  }
  return context;
}
