import {
  BadRequestException,
  Injectable,
  UnprocessableEntityException,
} from '@nestjs/common';
import { createHmac, randomBytes, createHash } from 'crypto';
import { appEnv } from 'src/config/env';
import { PrismaService } from 'src/modules/shared/prisma.service';
import { EndUserTokensService } from 'src/modules/end-user-tokens/end-user-tokens.service';
import { hashToken } from 'src/modules/api-keys/api-keys.service';
import { buildProjectBaseUrl } from 'src/modules/router/extract-slug';

type AuthCodePayload =
  | {
      kind: 'end-user';
      tokenId: string;
      challenge: string;
      method: 'S256' | 'plain';
      redirectUri: string;
      exp: number;
    }
  | {
      kind: 'api-key';
      // Raw key stored in the HMAC-signed, short-lived code payload.
      // Safe: PKCE prevents code interception; code expires in 10 minutes.
      rawKey: string;
      challenge: string;
      method: 'S256' | 'plain';
      redirectUri: string;
      exp: number;
    };

const CODE_TTL_MS = 10 * 60 * 1000;
const OAUTH_SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

@Injectable()
export class ProjectAuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly endUserTokens: EndUserTokensService,
  ) {}

  async findProject(slug: string): Promise<{
    id: string;
    authConfig: {
      logoUrl: string | null;
      primaryColor: string | null;
      instructionText: string | null;
    } | null;
  } | null> {
    return this.prisma.project.findUnique({
      where: { slug },
      select: {
        id: true,
        authConfig: {
          select: { logoUrl: true, primaryColor: true, instructionText: true },
        },
      },
    });
  }

  /** Returns the canonical root URL for a project slug. */
  private getBackendHost(slug: string): string {
    return buildProjectBaseUrl(slug);
  }

  buildPrmDocument(slug: string) {
    const base = this.getBackendHost(slug);
    return {
      resource: `${base}/api`,
      authorization_servers: [base],
      scopes_supported: ['mcp:tools'],
    };
  }

  buildAuthServerMetadata(slug: string) {
    const base = this.getBackendHost(slug);
    return {
      issuer: base,
      authorization_endpoint: `${base}/authorize`,
      token_endpoint: `${base}/token`,
      registration_endpoint: `${base}/register`,
      response_types_supported: ['code'],
      grant_types_supported: ['authorization_code'],
      code_challenge_methods_supported: ['S256', 'plain'],
      // Public client: security is PKCE + the pasted token, not a client secret.
      // Omitting this defaults to 'client_secret_basic', which tells clients a
      // secret is required — declaring 'none' signals no secret is needed.
      token_endpoint_auth_methods_supported: ['none'],
      scopes_supported: ['mcp:tools'],
    };
  }

  /** DCR — stateless: any redirect_uri is accepted, we just echo back a client_id. */
  registerClient(body: {
    client_name?: string;
    redirect_uris?: string[];
    [key: string]: unknown;
  }) {
    const clientId = randomBytes(16).toString('hex');
    return {
      client_id: clientId,
      client_name: body.client_name ?? 'MCP Client',
      redirect_uris: body.redirect_uris ?? [],
    };
  }

  buildAuthorizeHtml(
    slug: string,
    params: {
      clientId: string;
      redirectUri: string;
      state: string;
      codeChallenge: string;
      codeChallengeMethod: string;
      responseType: string;
    },
    // CUSTOMIZATION SLOTS — wired to DB in EPIC-MCP-6
    custom: {
      logoUrl?: string;
      primaryColor?: string;
      instructionText?: string;
    } = {},
  ): string {
    const hidden = (name: string, value: string) =>
      `<input type="hidden" name="${name}" value="${this.escapeHtml(value)}">`;

    const primary = this.escapeHtml(custom.primaryColor ?? '#05df72');
    const primaryText = custom.primaryColor ? '#fff' : '#0a2e1a';
    const slugSafe = this.escapeHtml(slug);
    // projectBase is https://{slug}.calamo.dev in production or
    // http://{slug}.localhost:3001 in local dev. See buildProjectBaseUrl.
    const projectBase = buildProjectBaseUrl(slug);
    const formAction = `${projectBase}/authorize`;
    const instructions = this.escapeHtml(
      custom.instructionText ??
        'To continue, retrieve your personal access token from the application and paste it below. You can usually find it in your account settings or profile page.',
    );

    const logoBlock = custom.logoUrl
      ? `<img src="${this.escapeHtml(custom.logoUrl)}" alt="${slugSafe}" style="width:48px;height:48px;border-radius:12px;object-fit:cover;">`
      : `<div class="logo-default">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <circle cx="7.5" cy="15.5" r="5.5"/>
            <path d="M21 2l-9.6 9.6"/><path d="M15.5 7.5l3 3L22 7l-3-3"/>
          </svg>
        </div>`;

    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Authorize — ${slugSafe}</title>
  <!-- FAVICON SLOT: replaced with custom.faviconUrl in EPIC-MCP-6 -->
  <link rel="icon" type="image/svg+xml" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23111' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Ccircle cx='7.5' cy='15.5' r='5.5'/%3E%3Cpath d='M21 2l-9.6 9.6'/%3E%3Cpath d='M15.5 7.5l3 3L22 7l-3-3'/%3E%3C/svg%3E">
  <style>
    *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      background: linear-gradient(135deg,
        color-mix(in srgb, ${primary} 12%, #000) 0%,
        color-mix(in srgb, ${primary} 8%, #000) 50%,
        color-mix(in srgb, ${primary} 10%, #000) 100%);
      padding: 24px;
    }
    .card {
      background: #fff;
      border-radius: 16px;
      box-shadow: 0 32px 80px rgba(0,0,0,0.45);
      width: 100%;
      max-width: 420px;
      overflow: hidden;
    }
    .card-header {
      padding: 32px 32px 24px;
      text-align: center;
      border-bottom: 1px solid #f0f0f0;
    }
    .logo-wrap { margin-bottom: 16px; }
    .logo-default {
      width: 48px; height: 48px; border-radius: 12px;
      background: ${primary};
      display: inline-flex; align-items: center; justify-content: center;
    }
    h1 { font-size: 1.15rem; font-weight: 700; color: #111; margin-bottom: 4px; }
    .subtitle { font-size: 0.85rem; color: #777; margin-bottom: 10px; }
    .project-badge {
      display: inline-block;
      background: #f4f4f5; border: 1px solid #e4e4e7;
      border-radius: 6px; padding: 2px 10px;
      font-family: 'Menlo', 'Monaco', monospace;
      font-size: 0.78rem; color: #333;
    }
    .card-body { padding: 24px 32px 32px; }
    details {
      margin-bottom: 20px;
      border: 1px solid #e8e8e8;
      border-radius: 10px;
      overflow: hidden;
    }
    summary {
      padding: 11px 14px;
      cursor: pointer;
      font-size: 0.82rem; font-weight: 500; color: #555;
      display: flex; align-items: center; gap: 7px;
      list-style: none; user-select: none;
      background: #fafafa;
    }
    summary::-webkit-details-marker { display: none; }
    .chevron { margin-left: auto; color: #bbb; transition: transform 0.2s; }
    details[open] .chevron { transform: rotate(180deg); }
    .instructions-body {
      padding: 11px 14px;
      font-size: 0.81rem; color: #666; line-height: 1.65;
      border-top: 1px solid #e8e8e8;
    }
    label { display: block; font-size: 0.8rem; font-weight: 600; color: #444; margin-bottom: 6px; }
    input[type="password"] {
      width: 100%;
      font-family: 'Menlo', 'Monaco', monospace; font-size: 0.78rem;
      padding: 12px;
      border: 1.5px solid #e0e0e0; border-radius: 8px;
      color: #111; outline: none;
      transition: border-color 0.15s;
    }
    input[type="password"]:focus { border-color: ${primary}; }
    button {
      margin-top: 14px; width: 100%; padding: 12px;
      background: ${primary}; color: ${primaryText};
      border: none; border-radius: 8px;
      font-size: 0.95rem; font-weight: 500; cursor: pointer;
      transition: opacity 0.15s;
    }
    button:hover { opacity: 0.85; }
    .powered {
      margin-top: 20px; text-align: center;
      font-size: 0.73rem; color: #bbb;
    }
    .powered a { color: #999; text-decoration: none; font-weight: 500; }
    .powered a:hover { color: #555; }
  </style>
</head>
<body>
  <div class="card">
    <div class="card-header">
      <div class="logo-wrap">${logoBlock}</div>
      <h1>Connect your account</h1>
      <p class="subtitle">An AI assistant is requesting access to</p>
      <span class="project-badge">${slugSafe}</span>
    </div>
    <div class="card-body">
      <details>
        <summary>
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
            <circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/>
          </svg>
          Where do I find this?
          <svg class="chevron" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
            <polyline points="6 9 12 15 18 9"/>
          </svg>
        </summary>
        <div class="instructions-body">${instructions}</div>
      </details>

      <form method="POST" action="${formAction}">
        ${hidden('client_id', params.clientId)}
        ${hidden('redirect_uri', params.redirectUri)}
        ${hidden('state', params.state)}
        ${hidden('code_challenge', params.codeChallenge)}
        ${hidden('code_challenge_method', params.codeChallengeMethod)}
        ${hidden('response_type', params.responseType)}
        <label for="token">Access token</label>
        <input type="password" id="token" name="token" placeholder="Paste your access token here…" required autofocus spellcheck="false" autocomplete="off">
        <button type="submit">Grant Access</button>
      </form>

      <div class="powered">
        Secured by <a href="https://calamo.dev" target="_blank" rel="noopener noreferrer">Calamo</a>
      </div>
    </div>
  </div>
</body>
</html>`;
  }

  async processAuthorize(
    projectId: string,
    rawToken: string,
    params: {
      redirectUri: string;
      state: string;
      codeChallenge: string;
      codeChallengeMethod: string;
    },
  ): Promise<string> {
    const method: 'plain' | 'S256' =
      params.codeChallengeMethod === 'plain' ? 'plain' : 'S256';
    const base = {
      challenge: params.codeChallenge,
      method,
      redirectUri: params.redirectUri,
      exp: Date.now() + CODE_TTL_MS,
    } satisfies Omit<AuthCodePayload, 'kind' | 'tokenId' | 'rawKey'>;

    // Try end-user token first, then fall back to API key.
    const resolved = await this.endUserTokens.resolveToken(projectId, rawToken);
    let payload: AuthCodePayload;
    if (resolved) {
      payload = { kind: 'end-user', tokenId: resolved.tokenId, ...base };
    } else {
      const apiKey = await this.prisma.apiKey.findUnique({
        where: { keyHash: hashToken(rawToken) },
        select: { id: true, projectId: true, revokedAt: true },
      });
      if (!apiKey || apiKey.projectId !== projectId || apiKey.revokedAt) {
        throw new UnprocessableEntityException('Invalid or expired token');
      }
      payload = { kind: 'api-key', rawKey: rawToken, ...base };
    }

    const code = this.signCode(payload);

    const url = new URL(params.redirectUri);
    url.searchParams.set('code', code);
    if (params.state) url.searchParams.set('state', params.state);
    return url.toString();
  }

  async exchangeCode(
    projectId: string,
    code: string,
    codeVerifier: string,
    redirectUri: string,
  ): Promise<string> {
    let payload: AuthCodePayload;
    try {
      payload = this.verifyCode(code);
    } catch {
      throw new BadRequestException({
        error: 'invalid_grant',
        error_description: 'Invalid or tampered code',
      });
    }

    if (Date.now() > payload.exp) {
      throw new BadRequestException({
        error: 'invalid_grant',
        error_description: 'Code expired',
      });
    }

    if (payload.redirectUri !== redirectUri) {
      throw new BadRequestException({
        error: 'invalid_grant',
        error_description: 'redirect_uri mismatch',
      });
    }

    if (!this.verifyPkce(codeVerifier, payload.challenge, payload.method)) {
      throw new BadRequestException({
        error: 'invalid_grant',
        error_description: 'PKCE verification failed',
      });
    }

    if (payload.kind === 'api-key') {
      const apiKey = await this.prisma.apiKey.findUnique({
        where: { keyHash: hashToken(payload.rawKey) },
        select: { projectId: true, revokedAt: true },
      });
      if (!apiKey || apiKey.projectId !== projectId || apiKey.revokedAt) {
        throw new BadRequestException({
          error: 'invalid_grant',
          error_description: 'API key is no longer valid',
        });
      }
      return payload.rawKey;
    }

    const originalToken = await this.prisma.endUserToken.findUnique({
      where: { id: payload.tokenId },
      select: {
        projectId: true,
        revokedAt: true,
        expiresAt: true,
        scopeGroupSlugs: true,
        metadata: true,
      },
    });

    if (
      !originalToken ||
      originalToken.projectId !== projectId ||
      originalToken.revokedAt ||
      (originalToken.expiresAt && originalToken.expiresAt < new Date())
    ) {
      throw new BadRequestException({
        error: 'invalid_grant',
        error_description: 'Original token is no longer valid',
      });
    }

    const result = await this.endUserTokens.create(
      projectId,
      {
        name: 'OAuth session',
        expiresAt: new Date(Date.now() + OAUTH_SESSION_TTL_MS),
        scopeGroups: originalToken.scopeGroupSlugs,
        ...(originalToken.metadata !== null && {
          metadata: originalToken.metadata,
        }),
      },
      'oauth',
    );

    return result.token;
  }

  // ── Code signing ────────────────────────────────────────────────────────────

  private signCode(payload: AuthCodePayload): string {
    const data = JSON.stringify(payload);
    const encoded = Buffer.from(data).toString('base64url');
    const sig = createHmac('sha256', appEnv.JWT_SECRET)
      .update(encoded)
      .digest('base64url');
    return `${encoded}.${sig}`;
  }

  private verifyCode(code: string): AuthCodePayload {
    const dotIndex = code.lastIndexOf('.');
    if (dotIndex === -1) throw new Error('malformed');
    const encoded = code.slice(0, dotIndex);
    const sig = code.slice(dotIndex + 1);
    const expected = createHmac('sha256', appEnv.JWT_SECRET)
      .update(encoded)
      .digest('base64url');
    if (sig !== expected) throw new Error('invalid signature');
    return JSON.parse(
      Buffer.from(encoded, 'base64url').toString(),
    ) as AuthCodePayload;
  }

  // ── PKCE ────────────────────────────────────────────────────────────────────

  private verifyPkce(
    verifier: string,
    challenge: string,
    method: 'S256' | 'plain',
  ): boolean {
    if (method === 'plain') return verifier === challenge;
    const computed = createHash('sha256').update(verifier).digest('base64url');
    return computed === challenge;
  }

  private escapeHtml(str: string): string {
    return str
      .replace(/&/g, '&amp;')
      .replace(/"/g, '&quot;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }
}
