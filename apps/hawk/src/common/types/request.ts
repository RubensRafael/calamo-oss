import type { Request } from 'express';
import type { ResourceContext } from 'src/modules/auth/resource-resolvers';

type AuthUser = {
  id: string;
  isSuperUser: boolean;
};
export interface ReqWithAuthUser extends Request {
  user: AuthUser;
  resourceContext?: ResourceContext;
}

type AdminUser = {
  id: string;
};

export interface ReqWithAdminUser extends Request {
  adminUser: AdminUser;
}
