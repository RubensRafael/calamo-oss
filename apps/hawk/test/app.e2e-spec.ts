import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types';
import type { TestContext } from './test-setup';
import { createTestApp } from './test-setup';

describe('App (smoke)', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    const ctx: TestContext = await createTestApp();
    app = ctx.app;
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET / returns Hello World!', async () => {
    const res = await request(app.getHttpServer()).get('/').expect(200);
    expect(res.text).toBe('Hello World!');
  });
});
