import { SetMetadata } from '@nestjs/common';
import type { Role } from '@calamo/db';
import type { ResourceType } from './resource-resolvers';

export const RESOURCE_AUTH_KEY = 'resource_auth';

export interface ResourceAuthConfig {
  type: ResourceType;
  minRole: Role;
  paramName?: string;
}

export const ResourceAuth = (
  type: ResourceType,
  minRole: Role,
  paramName?: string,
) => SetMetadata(RESOURCE_AUTH_KEY, { type, minRole, paramName });
