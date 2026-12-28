import { z } from 'zod';
import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Req,
  UseFilters,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import type { HttpMethodDto } from '@calamo/shared';
import {
  DYNAMIC_API_DOCS_SEGMENT,
  DYNAMIC_API_OPENAPI_SEGMENT,
  DYNAMIC_API_TOKENS_SEGMENT,
} from '@calamo/shared';
import { CreateEndUserTokenSchema } from '@calamo/shared';
import { ZodValidationPipe } from 'src/errors/zod-validation.pipe';
import { Public } from 'src/app.decorators';
import { DynamicApiExceptionFilter } from './dynamic-api.exception-filter';
import { DynamicApiAuthGuard } from './dynamic-api-auth.guard';
import { RateLimitGuard } from './rate-limit.guard';
import type { ReqWithDynamicAuth } from './dynamic-api-auth.guard';
import { DynamicApiResponseInterceptor } from './dynamic-api-response.interceptor';
import { RouterService } from './router.service';
import { OpenApiService } from './openapi.service';
import type { OpenApiDocument } from './openapi.service';
import { EndUserTokensService } from 'src/modules/end-user-tokens/end-user-tokens.service';
import { resolveSlugFromRequest } from './extract-slug';

function swaggerUiHtml(req: ReqWithDynamicAuth): string {
  const specUrl = `/api/openapi.json`;
  const docTitle = req.hostname;
  return `<!DOCTYPE html>
<html>
  <head>
    <title>${docTitle} API Docs</title>
    <meta charset="utf-8"/>
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <link rel="stylesheet" href="/swagger-ui-assets/swagger-ui.css">
  </head>
  <body>
    <div id="swagger-ui"></div>
    <script src="/swagger-ui-assets/swagger-ui-bundle.js"></script>
    <script src="/swagger-ui-assets/swagger-ui-standalone-preset.js"></script>
    <script>
      window.onload = function () {
        SwaggerUIBundle({
          url: '${specUrl}',
          dom_id: '#swagger-ui',
          presets: [SwaggerUIBundle.presets.apis, SwaggerUIStandalonePreset],
          layout: 'StandaloneLayout',
        });
      };
    </script>
  </body>
</html>`;
}

// Registers under `api` (subdomain-based routing). The auth guard resolves the
// slug from the hostname or x-project-slug header.
@Controller('api')
@Public()
@UseGuards(DynamicApiAuthGuard, RateLimitGuard)
@UseFilters(DynamicApiExceptionFilter)
export class RouterController {
  constructor(
    private readonly router: RouterService,
    private readonly openApi: OpenApiService,
    private readonly endUserTokens: EndUserTokensService,
  ) {}

  @Get(DYNAMIC_API_OPENAPI_SEGMENT)
  getOpenApiSpec(@Req() req: ReqWithDynamicAuth): Promise<OpenApiDocument> {
    const slug = resolveSlugFromRequest(req.hostname, req.headers);
    return this.openApi.buildSpec(String(slug));
  }

  @Get(DYNAMIC_API_DOCS_SEGMENT)
  @Header('Content-Type', 'text/html')
  getDocs(@Req() req: ReqWithDynamicAuth): string {
    return swaggerUiHtml(req);
  }

  // ── _tokens endpoints (admin auth only, handled before wildcard) ──────────

  @Post(DYNAMIC_API_TOKENS_SEGMENT)
  @HttpCode(HttpStatus.CREATED)
  createToken(
    @Req() req: ReqWithDynamicAuth,
    @Body(new ZodValidationPipe(CreateEndUserTokenSchema))
    body: z.infer<typeof CreateEndUserTokenSchema>,
  ) {
    return this.endUserTokens.create(req.projectId, body, 'api');
  }

  @Get(DYNAMIC_API_TOKENS_SEGMENT)
  listTokens(@Req() req: ReqWithDynamicAuth) {
    return this.endUserTokens.list(req.projectId);
  }

  @Delete(`${DYNAMIC_API_TOKENS_SEGMENT}/:tokenId`)
  revokeToken(
    @Req() req: ReqWithDynamicAuth,
    @Param('tokenId') tokenId: string,
  ) {
    return this.endUserTokens.revoke(req.projectId, tokenId);
  }

  // ── wildcard dynamic route dispatch ──────────────────────────────────────
  // Responses are wrapped in { data: <value> } and always sent as JSON.

  @Get('*path')
  @UseInterceptors(DynamicApiResponseInterceptor)
  @Header('Content-Type', 'application/json')
  get(
    @Param('path') urlPath: string | string[],
    @Req() req: ReqWithDynamicAuth,
  ): Promise<unknown> {
    return this.handle(urlPath, req);
  }

  @Post('*path')
  @UseInterceptors(DynamicApiResponseInterceptor)
  @Header('Content-Type', 'application/json')
  post(
    @Param('path') urlPath: string | string[],
    @Req() req: ReqWithDynamicAuth,
  ): Promise<unknown> {
    return this.handle(urlPath, req);
  }

  @Patch('*path')
  @UseInterceptors(DynamicApiResponseInterceptor)
  @Header('Content-Type', 'application/json')
  patch(
    @Param('path') urlPath: string | string[],
    @Req() req: ReqWithDynamicAuth,
  ): Promise<unknown> {
    return this.handle(urlPath, req);
  }

  @Delete('*path')
  @UseInterceptors(DynamicApiResponseInterceptor)
  @Header('Content-Type', 'application/json')
  delete(
    @Param('path') urlPath: string | string[],
    @Req() req: ReqWithDynamicAuth,
  ): Promise<unknown> {
    return this.handle(urlPath, req);
  }

  private handle(
    urlPath: string | string[],
    req: ReqWithDynamicAuth,
  ): Promise<unknown> {
    const pathStr = Array.isArray(urlPath) ? urlPath.join('/') : urlPath;
    return this.router.dispatch({
      projectId: req.projectId,
      env: req.env,
      authType: req.authType,
      method: req.method as HttpMethodDto,
      urlPath: '/' + pathStr,
      query: req.query as Record<string, string | string[] | undefined>,
      headers: req.headers,
      body: req.body,
      scopeGroupActionIds: req.scopeGroupActionIds,
      tokenMetadata: req.tokenMetadata,
    });
  }
}
