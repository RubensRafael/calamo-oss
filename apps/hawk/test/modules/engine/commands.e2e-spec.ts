import type { TestContext, TestDatabaseManager } from '../../test-setup';
import { createTestApp, authAs } from '../../test-setup';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types';
import type { CommandHandler } from '../../../src/modules/engine/command.types';
import { coreCommands } from '../../../src/modules/engine/commands';
import type { CommandCatalogItemDto } from '@calamo/shared';

const CATALOG_ONLY = 'CATALOG_ONLY';

const catalogOnly: CommandHandler = {
  name: CATALOG_ONLY,
  catalog: {
    description: 'A command with a catalog entry.',
    args: [
      { name: 'value', type: 'TEXT', required: true },
      { name: 'count', type: 'NUMBER', required: false },
    ],
    returns: { type: 'TEXT' },
  },
  execute: (args) => Promise.resolve(args.value),
};

describe('Commands catalog E2E', () => {
  let app: INestApplication<App>;
  let dbManager: TestDatabaseManager;

  beforeAll(async () => {
    const ctx: TestContext = await createTestApp();
    app = ctx.app;
    dbManager = ctx.dbManager;
    coreCommands[CATALOG_ONLY] = catalogOnly;
  });

  beforeEach(async () => {
    await dbManager.cleanDatabase();
  });

  afterAll(async () => {
    delete coreCommands[CATALOG_ONLY];
    await app.close();
  });

  describe('GET /commands', () => {
    it('requires authentication', async () => {
      await request(app.getHttpServer()).get('/commands').expect(401);
    });

    it('returns registered commands with their catalog entry', async () => {
      const { token } = await dbManager.createUser();

      const res = await request(app.getHttpServer())
        .get('/commands')
        .set(authAs(token))
        .expect(200);

      const body = res.body as CommandCatalogItemDto[];
      const catalogEntry = body.find((entry) => entry.name === CATALOG_ONLY);
      expect(catalogEntry).toBeDefined();
      expect(catalogEntry?.description).toBe('A command with a catalog entry.');
      expect(catalogEntry?.args).toEqual([
        { name: 'value', type: 'TEXT', required: true },
        { name: 'count', type: 'NUMBER', required: false },
      ]);
    });
  });
});
