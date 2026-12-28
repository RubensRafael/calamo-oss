import { responseHandler } from "../helpers/responseHandler";
import { deleteCookie, getCookie, setCookie } from "./cookies.api";
import type { PlanTier } from "@calamo/db";
import type { TeamResponseDto } from "@calamo/shared";

interface CreateTeamCredentials {
  name: string;
  slug: string;
  plan: PlanTier;
}

export async function getCurrentTeamId(): Promise<string | undefined> {
  return getCookie("current_team_id");
}

export async function setCurrentTeamId(teamId: string) {
  await setCookie("current_team_id", teamId);
}

export async function clearCurrentTeamId() {
  await deleteCookie("current_team_id");
}

export async function createTeam(credentials: CreateTeamCredentials) {
  return responseHandler<TeamResponseDto>("/teams", {
    method: "POST",
    body: credentials,
  });
}

export async function getTeam(teamId: string) {
  return responseHandler<TeamResponseDto>(`/teams/${teamId}`, {
    method: "GET",
  });
}

export async function deleteTeam(teamId: string) {
  return responseHandler<TeamResponseDto>(`/teams/${teamId}`, {
    method: "DELETE",
  });
}
