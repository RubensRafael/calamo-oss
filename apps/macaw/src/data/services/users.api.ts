import { responseHandler } from "../helpers/responseHandler";
import { User } from "@calamo/db";

type UpdateMeData = {
  firstName?: string;
  lastName?: string;
  email?: string;
};

export async function updateMe(data: UpdateMeData) {
  return responseHandler<User>("/users/me", {
    method: "PATCH",
    body: data,
  });
}
