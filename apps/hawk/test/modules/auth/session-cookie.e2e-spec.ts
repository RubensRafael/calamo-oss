import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types';
import type { TestDatabaseManager } from '../../test-setup';
import { createTestApp } from '../../test-setup';

const SESSION_COOKIE = 'calamo_session';

function sessionSetCookie(headers: Record<string, unknown>): string {
  const setCookie = (headers['set-cookie'] as string[] | undefined) ?? [];
  const entry = setCookie.find((cookie) =>
    cookie.startsWith(`${SESSION_COOKIE}=`),
  );
  if (!entry) throw new Error('session cookie not set');
  return entry;
}

function cookieValue(setCookie: string): string {
  return setCookie.split(';')[0].slice(SESSION_COOKIE.length + 1);
}

describe('Session cookie', () => {
  let app: INestApplication<App>;
  let dbManager: TestDatabaseManager;

  beforeAll(async () => {
    const ctx = await createTestApp();
    app = ctx.app;
    dbManager = ctx.dbManager;
  });

  beforeEach(async () => {
    await dbManager.cleanDatabase();
  });

  afterAll(async () => {
    await app.close();
  });

  it('login sets an HttpOnly, host-only cookie that authenticates requests', async () => {
    const { user, password } = await dbManager.createUser();

    const login = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: user.email, password })
      .expect(200);

    expect(login.body).not.toHaveProperty('access_token');
    const setCookie = sessionSetCookie(login.headers);
    expect(setCookie).toContain('HttpOnly');
    expect(setCookie).toContain('SameSite=Lax');
    expect(setCookie).toContain('Path=/');
    expect(setCookie).not.toMatch(/Domain=/i);

    const me = await request(app.getHttpServer())
      .get('/auth/me')
      .set('Cookie', `${SESSION_COOKIE}=${cookieValue(setCookie)}`)
      .expect(200);
    expect((me.body as { id: string }).id).toBe(user.id);
  });

  it('signup sets a cookie that authenticates requests', async () => {
    const signup = await request(app.getHttpServer())
      .post('/auth/signup')
      .send({
        firstName: 'Cookie',
        lastName: 'Tester',
        email: 'cookie@example.com',
        password: 'Password1',
      })
      .expect(201);

    await request(app.getHttpServer())
      .get('/auth/me')
      .set(
        'Cookie',
        `${SESSION_COOKIE}=${cookieValue(sessionSetCookie(signup.headers))}`,
      )
      .expect(200);
  });

  it('does not authenticate dashboard requests from a Bearer header', async () => {
    const { token } = await dbManager.createUser();
    await request(app.getHttpServer())
      .get('/auth/me')
      .set('Authorization', `Bearer ${token}`)
      .expect(401);
  });

  it('rejects a malformed session cookie with 401', async () => {
    await request(app.getHttpServer())
      .get('/auth/me')
      .set('Cookie', `${SESSION_COOKIE}=not-a-jwt`)
      .expect(401);
  });

  it('ignores unrelated cookies', async () => {
    await request(app.getHttpServer())
      .get('/auth/me')
      .set('Cookie', 'other=value; another=thing')
      .expect(401);
  });

  it('logout clears the cookie', async () => {
    const res = await request(app.getHttpServer())
      .post('/auth/logout')
      .expect(204);

    const setCookie = sessionSetCookie(res.headers);
    expect(cookieValue(setCookie)).toBe('');
    expect(setCookie).toMatch(/Expires=Thu, 01 Jan 1970/);
  });
});
