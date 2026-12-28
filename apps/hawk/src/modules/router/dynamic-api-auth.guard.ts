import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { JwtService, TokenExpiredError } from '@nestjs/jwt';
import type { Request, Response } from 'express';
import {
  DYNAMIC_API_ADMIN_SEGMENTS,
  DYNAMIC_API_RESERVED_SEGMENTS,
} from '@calamo/shared';
import { appEnv } from 'src/config/env';
import { JwtPayload } from 'src/common/types/jwt-payload';
import { RUN_TOKEN_PURPOSE } from 'src/modules/auth/run-token';
import { PrismaService } from 'src/modules/shared/prisma.service';
import { hashToken } from 'src/modules/api-keys/api-keys.service';
import { EndUserTokensService } from 'src/modules/end-user-tokens/end-user-tokens.service';
import { RouterError } from './router-error';
import { buildProjectBaseUrl, resolveSlugFromRequest } from './extract-slug';

export type DynamicApiAuthType = 'dashboard' | 'api' | 'end-user';
export type DynamicApiEnv = 'staging' | 'prod';

export interface ReqWithDynamicAuth extends Request {
  authType: DynamicApiAuthType;
  projectId: string;
  env: DynamicApiEnv;
  /** Set when authType === 'end-user' and the token has a scope group. Null means full access. */
  scopeGroupActionIds: string[] | null | undefined;
  /** Set when authType === 'end-user'. Available as ref.token.metadata.* in actions. */
  tokenMetadata: unknown;
}

@Injectable()
export class DynamicApiAuthGuard implements CanActivate {
  constructor(
    private readonly jwtService: JwtService,
    private readonly prisma: PrismaService,
    private readonly endUserTokens: EndUserTokensService,
  ) {}

  private wwwAuthenticate(
    _request: Request,
    response: Response,
    slug: string,
  ): void {
    const base = buildProjectBaseUrl(slug);
    response.setHeader(
      'WWW-Authenticate',
      `Bearer realm="mcp", resource_metadata="${base}/.well-known/oauth-protected-resource"`,
    );
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<ReqWithDynamicAuth>();
    const response = context.switchToHttp().getResponse<Response>();

    // Public meta-endpoints (openapi.json, __docs) — no auth needed.
    const isPublicReserved = DYNAMIC_API_RESERVED_SEGMENTS.filter(
      (seg) => !DYNAMIC_API_ADMIN_SEGMENTS.includes(seg as never),
    ).some((seg) => request.path.endsWith(`/api/${seg}`));
    if (isPublicReserved) return true;

    // Resolve slug from subdomain hostname or x-project-slug header.
    const projectSlug = resolveSlugFromRequest(
      request.hostname,
      request.headers,
    );
    if (!projectSlug)
      throw new RouterError('Missing project', 'ROUTE_NOT_FOUND');

    // Reject requests with no credentials before touching the database —
    // the cheapest possible rejection for unauthenticated request floods,
    // and it makes "missing token" respond identically whether or not the
    // slug resolves to a real project (no enumeration oracle via 401 vs 404).
    const token = this.extractBearer(request);
    if (!token) {
      this.wwwAuthenticate(request, response, projectSlug);
      throw new RouterError('Missing credentials', 'UNAUTHORIZED');
    }

    const project = await this.prisma.project.findUnique({
      where: { slug: projectSlug },
      select: { id: true, teamId: true },
    });
    if (!project) throw new RouterError('Project not found', 'ROUTE_NOT_FOUND');

    const requestedEnv: DynamicApiEnv =
      request.query['env'] === 'staging' ? 'staging' : 'prod';

    // Try dashboard JWT.
    let jwtPayload: JwtPayload | null = null;
    try {
      jwtPayload = await this.jwtService.verifyAsync<JwtPayload>(token, {
        secret: appEnv.JWT_SECRET,
      });
    } catch (err) {
      if (err instanceof TokenExpiredError) {
        this.wwwAuthenticate(request, response, projectSlug);
        throw new RouterError('Token expired', 'UNAUTHORIZED');
      }
    }
    if (jwtPayload) {
      if (jwtPayload.purpose !== undefined) {
        const isProjectRunToken =
          jwtPayload.purpose === RUN_TOKEN_PURPOSE &&
          jwtPayload.projectId === project.id;
        if (!isProjectRunToken || this.isAdminSegment(request)) {
          throw new RouterError(
            'Access denied: Token not valid for this request',
            'FORBIDDEN',
          );
        }
      }
      const membership = await this.prisma.teamMember.findFirst({
        where: { userId: jwtPayload.id, teamId: project.teamId },
        select: { id: true },
      });
      if (!membership) {
        throw new RouterError(
          'Access denied: Not a member of the project team',
          'FORBIDDEN',
        );
      }
      request.authType = 'dashboard';
      request.projectId = project.id;
      request.env = requestedEnv;
      request.scopeGroupActionIds = undefined;
      return true;
    }

    if (requestedEnv === 'staging') {
      throw new RouterError(
        'Staging environment requires JWT authentication',
        'UNAUTHORIZED',
      );
    }

    // Try API key.
    const keyHash = hashToken(token);
    const apiKey = await this.prisma.apiKey.findUnique({
      where: { keyHash },
      select: { id: true, revokedAt: true, projectId: true },
    });
    if (apiKey && !apiKey.revokedAt && apiKey.projectId === project.id) {
      request.authType = 'api';
      request.projectId = project.id;
      request.env = 'prod';
      request.scopeGroupActionIds = undefined;
      return true;
    }

    // Admin-only segments reject end-user tokens.
    if (this.isAdminSegment(request)) {
      throw new RouterError(
        'This endpoint requires an API key or dashboard token',
        'FORBIDDEN',
      );
    }

    // Try end-user token.
    const endUserAuth = await this.endUserTokens.resolveToken(
      project.id,
      token,
    );
    if (!endUserAuth) {
      this.wwwAuthenticate(request, response, projectSlug);
      throw new RouterError('Invalid or revoked token', 'UNAUTHORIZED');
    }

    request.authType = 'end-user';
    request.projectId = project.id;
    request.env = 'prod';
    request.scopeGroupActionIds = endUserAuth.scopeGroupActionIds;
    request.tokenMetadata = endUserAuth.metadata;
    return true;
  }

  private isAdminSegment(request: Request): boolean {
    return DYNAMIC_API_ADMIN_SEGMENTS.some((seg) =>
      request.path.includes(`/api/${seg}`),
    );
  }

  private extractBearer(request: Request): string | undefined {
    const [type, token] = request.headers.authorization?.split(' ') ?? [];
    return type === 'Bearer' ? token : undefined;
  }
}
