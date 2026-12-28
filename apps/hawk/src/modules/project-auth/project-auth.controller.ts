import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Header,
  Headers,
  HttpCode,
  HttpStatus,
  Logger,
  Post,
  Query,
  Redirect,
  Req,
  Res,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { Public } from 'src/app.decorators';
import { ProjectAuthService } from './project-auth.service';
import { resolveSlugFromRequest } from 'src/modules/router/extract-slug';

// Registers at the root for subdomain-based routing. The slug is resolved
// from the subdomain hostname or the PROJECT_SLUG_HEADER.
@Controller()
@Public()
export class ProjectAuthController {
  private readonly logger = new Logger('OAuth');

  constructor(private readonly projectAuth: ProjectAuthService) {}

  /** Resolves the project slug from the subdomain hostname or x-project-slug header. */
  private resolveSlug(req: Request): string {
    const slug = resolveSlugFromRequest(req.hostname, req.headers);
    if (!slug) {
      throw new BadRequestException(
        'Unable to determine project slug from request',
      );
    }
    return slug;
  }

  // ── .well-known ─────────────────────────────────────────────────────────────

  @Get('.well-known/oauth-protected-resource')
  getPrm(@Req() req: Request, @Headers('user-agent') userAgent = '') {
    const slug = this.resolveSlug(req);
    this.logger.log(`PRM slug=${slug} ua="${userAgent}"`);
    return this.projectAuth.buildPrmDocument(slug);
  }

  @Get('.well-known/oauth-authorization-server')
  getAuthServerMetadata(
    @Req() req: Request,
    @Headers('user-agent') userAgent = '',
  ) {
    const slug = this.resolveSlug(req);
    this.logger.log(`AS metadata slug=${slug} ua="${userAgent}"`);
    return this.projectAuth.buildAuthServerMetadata(slug);
  }

  // ── Dynamic Client Registration ─────────────────────────────────────────────

  @Post('register')
  @HttpCode(HttpStatus.CREATED)
  register(
    @Body() body: Record<string, unknown>,
    @Headers('user-agent') userAgent = '',
  ) {
    this.logger.log(`DCR register ua="${userAgent}"`);
    return this.projectAuth.registerClient(body);
  }

  // ── Authorization endpoint ──────────────────────────────────────────────────

  @Get('authorize')
  @Header('Content-Type', 'text/html')
  async getAuthorize(
    @Req() req: Request,
    @Query('client_id') clientId = '',
    @Query('redirect_uri') redirectUri = '',
    @Query('state') state = '',
    @Query('code_challenge') codeChallenge = '',
    @Query('code_challenge_method') codeChallengeMethod = 'S256',
    @Query('response_type') responseType = 'code',
  ): Promise<string> {
    const slug = this.resolveSlug(req);
    this.logger.log(
      `GET /authorize slug=${slug} client_id=${clientId} redirect_uri=${redirectUri}`,
    );
    const project = await this.projectAuth.findProject(slug);
    return this.projectAuth.buildAuthorizeHtml(
      slug,
      {
        clientId,
        redirectUri,
        state,
        codeChallenge,
        codeChallengeMethod,
        responseType,
      },
      {
        logoUrl: project?.authConfig?.logoUrl ?? undefined,
        primaryColor: project?.authConfig?.primaryColor ?? undefined,
        instructionText: project?.authConfig?.instructionText ?? undefined,
      },
    );
  }

  @Post('authorize')
  @Redirect()
  async postAuthorize(
    @Req() req: Request,
    @Body('token') rawToken: string,
    @Body('redirect_uri') redirectUri: string,
    @Body('state') state = '',
    @Body('code_challenge') codeChallenge: string,
    @Body('code_challenge_method') codeChallengeMethod = 'S256',
    @Body('response_type') _responseType = 'code',
    @Res({ passthrough: true }) res: Response,
  ) {
    const slug = this.resolveSlug(req);
    this.logger.log(`POST /authorize slug=${slug}`);
    const project = await this.resolveProject(slug, res);
    if (!project) return;

    const redirectUrl = await this.projectAuth.processAuthorize(
      project.id,
      rawToken,
      { redirectUri, state, codeChallenge, codeChallengeMethod },
    );
    return { url: redirectUrl };
  }

  // ── Token endpoint ──────────────────────────────────────────────────────────

  @Post('token')
  @HttpCode(HttpStatus.OK)
  async token(
    @Req() req: Request,
    @Body('code') code: string,
    @Body('code_verifier') codeVerifier: string,
    @Body('redirect_uri') redirectUri: string,
    @Body('grant_type') grantType: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    const slug = this.resolveSlug(req);
    this.logger.log(`POST /token slug=${slug} grant_type=${grantType}`);
    if (grantType !== 'authorization_code') {
      res.status(HttpStatus.BAD_REQUEST).json({
        error: 'unsupported_grant_type',
      });
      return;
    }

    const project = await this.resolveProject(slug, res);
    if (!project) return;

    try {
      const accessToken = await this.projectAuth.exchangeCode(
        project.id,
        code,
        codeVerifier,
        redirectUri,
      );
      return { access_token: accessToken, token_type: 'Bearer' };
    } catch (err) {
      if (err instanceof BadRequestException) {
        res.status(HttpStatus.BAD_REQUEST).json(err.getResponse());
        return;
      }
      throw err;
    }
  }

  // ── Helpers ─────────────────────────────────────────────────────────────────

  private async resolveProject(
    slug: string,
    res: Response,
  ): Promise<{ id: string } | null> {
    const project = await this.projectAuth.findProject(slug);
    if (!project) {
      res.status(HttpStatus.NOT_FOUND).json({ error: 'project_not_found' });
      return null;
    }
    return project;
  }
}
