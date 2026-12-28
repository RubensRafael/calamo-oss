import { responseHandler } from "../helpers/responseHandler";

export async function leaveTeam(teamId: string) {
  return responseHandler<{ success: true }>(`/teams/${teamId}/members/leave`, {
    method: "POST",
  });
}
