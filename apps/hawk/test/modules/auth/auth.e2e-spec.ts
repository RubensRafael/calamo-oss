import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types';
import type { AuthSessionResponseDto } from '@calamo/shared';
import type { TestContext, TestDatabaseManager } from '../../test-setup';
import { createTestApp, sessionTokenFrom, authAs } from '../../test-setup';
import type { PrismaService } from '../../../src/modules/shared/prisma.service';

describe('Auth E2E', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let dbManager: TestDatabaseManager;

  beforeAll(async () => {
    const ctx: TestContext = await createTestApp();
    app = ctx.app;
    prisma = ctx.prisma;
    dbManager = ctx.dbManager;
  });

  beforeEach(async () => {
    await dbManager.cleanDatabase();
  });

  afterAll(async () => {
    await app.close();
  });

  describe('POST /auth/signup', () => {
    it('creates a user and starts a session', async () => {
      const res = await request(app.getHttpServer())
        .post('/auth/signup')
        .send({
          firstName: 'John',
          lastName: 'Doe',
          email: 'john@example.com',
          password: 'Password1',
        })
        .expect(201);

      expect(sessionTokenFrom(res.headers).length).toBeGreaterThan(0);

      const dbUser = await prisma.user.findUnique({
        where: { email: 'john@example.com' },
      });
      expect(dbUser).toBeTruthy();
      expect((res.body as AuthSessionResponseDto).userId).toBe(dbUser?.id);
      expect(dbUser?.password).not.toBe('Password1'); // hashed
    });

    it('rejects invalid email format', async () => {
      await request(app.getHttpServer())
        .post('/auth/signup')
        .send({
          firstName: 'John',
          lastName: 'Doe',
          email: 'not-an-email',
          password: 'Password1',
        })
        .expect(400);
    });

    it('rejects weak password', async () => {
      await request(app.getHttpServer())
        .post('/auth/signup')
        .send({
          firstName: 'John',
          lastName: 'Doe',
          email: 'john@example.com',
          password: 'weak',
        })
        .expect(400);
    });

    it('rejects duplicate email', async () => {
      const payload = {
        firstName: 'John',
        lastName: 'Doe',
        email: 'dup@example.com',
        password: 'Password1',
      };
      await request(app.getHttpServer())
        .post('/auth/signup')
        .send(payload)
        .expect(201);
      await request(app.getHttpServer())
        .post('/auth/signup')
        .send(payload)
        .expect(400);
    });
  });

  describe('POST /auth/login', () => {
    it('starts a session for valid credentials', async () => {
      const { user, password } = await dbManager.createUser({
        email: 'login@example.com',
      });
      const res = await request(app.getHttpServer())
        .post('/auth/login')
        .send({ email: 'login@example.com', password })
        .expect(200);
      expect(sessionTokenFrom(res.headers).length).toBeGreaterThan(0);
      expect((res.body as AuthSessionResponseDto).userId).toBe(user.id);
    });

    it('rejects wrong password', async () => {
      await dbManager.createUser({ email: 'wrongpass@example.com' });
      await request(app.getHttpServer())
        .post('/auth/login')
        .send({ email: 'wrongpass@example.com', password: 'Wrong1234' })
        .expect(400);
    });

    it('rejects unknown email', async () => {
      await request(app.getHttpServer())
        .post('/auth/login')
        .send({ email: 'ghost@example.com', password: 'Password1' })
        .expect(400);
    });
  });

  describe('GET /auth/me', () => {
    it('returns the authenticated user with memberships', async () => {
      const { user, token } = await dbManager.createUser({
        email: 'me@example.com',
      });
      const res = await request(app.getHttpServer())
        .get('/auth/me')
        .set(authAs(token))
        .expect(200);
      const body = res.body as {
        id: string;
        email: string;
        memberships: unknown[];
      };
      expect(body.id).toBe(user.id);
      expect(body.email).toBe('me@example.com');
      expect(Array.isArray(body.memberships)).toBe(true);
    });

    it('returns 401 without token', async () => {
      await request(app.getHttpServer()).get('/auth/me').expect(401);
    });

    it('returns 401 when user no longer exists', async () => {
      const { user, token } = await dbManager.createUser();
      await prisma.user.delete({ where: { id: user.id } });
      await request(app.getHttpServer())
        .get('/auth/me')
        .set(authAs(token))
        .expect(401);
    });

    it('returns 401 with malformed token', async () => {
      await request(app.getHttpServer())
        .get('/auth/me')
        .set(authAs('not-a-jwt'))
        .expect(401);
    });
  });
});
