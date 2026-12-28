export enum UserRoleEnum {
  OWNER = "OWNER",
  ADMIN = "ADMIN",
  MEMBER = "MEMBER",
}

export type UserRole = (typeof UserRoleEnum)[keyof typeof UserRoleEnum];
