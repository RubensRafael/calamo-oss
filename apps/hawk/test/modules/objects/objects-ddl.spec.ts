jest.mock('src/config/env', () => ({ appEnv: {} }));

import knex from 'knex';
import {
  ObjectsDdlService,
  type FieldDdlSpec,
} from 'src/modules/objects/objects-ddl.service';
import type { KnexService } from 'src/modules/shared/knex.service';

function makeService(): ObjectsDdlService {
  const knexInstance = knex({ client: 'pg' });
  const knexService = { knex: knexInstance } as unknown as KnexService;
  return new ObjectsDdlService(knexService);
}

const SCHEMA = 'myschema';
const TABLE = 'orders';

describe('ObjectsDdlService.toSqlAddColumns — ENUM CHECK constraint', () => {
  describe('ENUM field with values', () => {
    it('appends a CHECK constraint after the ALTER TABLE statement', () => {
      const svc = makeService();
      const fields: FieldDdlSpec[] = [
        {
          name: 'status',
          type: 'ENUM',
          isNullable: false,
          enumValues: ['active', 'inactive'],
        },
      ];

      const sql = svc.toSqlAddColumns(SCHEMA, TABLE, fields);
      const parts = sql.split(';\n');

      expect(parts).toHaveLength(2);
      expect(parts[0]).toContain('add column "status" text not null');
      expect(parts[1]).toBe(
        `ALTER TABLE "${SCHEMA}"."${TABLE}" ADD CONSTRAINT "${TABLE}_status_enum_check" CHECK ("status" IN ('active', 'inactive'))`,
      );
    });

    it('uses the correct constraint name pattern: {table}_{field}_enum_check', () => {
      const svc = makeService();
      const sql = svc.toSqlAddColumns(SCHEMA, TABLE, [
        {
          name: 'priority',
          type: 'ENUM',
          isNullable: false,
          enumValues: ['low', 'high'],
        },
      ]);

      expect(sql).toContain(`"${TABLE}_priority_enum_check"`);
    });

    it('escapes single quotes inside enum values', () => {
      const svc = makeService();
      const sql = svc.toSqlAddColumns(SCHEMA, TABLE, [
        {
          name: 'label',
          type: 'ENUM',
          isNullable: false,
          enumValues: ["it's fine", 'ok'],
        },
      ]);

      expect(sql).toContain(`'it''s fine'`);
      expect(sql).not.toContain(`'it's fine'`);
    });

    it('includes all provided enum values in the IN list', () => {
      const svc = makeService();
      const sql = svc.toSqlAddColumns(SCHEMA, TABLE, [
        {
          name: 'tier',
          type: 'ENUM',
          isNullable: false,
          enumValues: ['bronze', 'silver', 'gold', 'platinum'],
        },
      ]);

      expect(sql).toContain(`'bronze', 'silver', 'gold', 'platinum'`);
    });

    it('produces a CHECK for each ENUM field when multiple are added', () => {
      const svc = makeService();
      const fields: FieldDdlSpec[] = [
        {
          name: 'status',
          type: 'ENUM',
          isNullable: false,
          enumValues: ['open', 'closed'],
        },
        {
          name: 'priority',
          type: 'ENUM',
          isNullable: false,
          enumValues: ['low', 'high'],
        },
      ];

      const sql = svc.toSqlAddColumns(SCHEMA, TABLE, fields);
      const parts = sql.split(';\n');

      expect(parts).toHaveLength(3);
      expect(parts[1]).toContain(`"${TABLE}_status_enum_check"`);
      expect(parts[2]).toContain(`"${TABLE}_priority_enum_check"`);
    });
  });

  describe('ENUM field without values', () => {
    it('does not append a CHECK constraint when enumValues is empty', () => {
      const svc = makeService();
      const sql = svc.toSqlAddColumns(SCHEMA, TABLE, [
        { name: 'status', type: 'ENUM', isNullable: false, enumValues: [] },
      ]);

      expect(sql).not.toContain('CHECK');
      expect(sql).not.toContain('enum_check');
    });

    it('does not append a CHECK constraint when enumValues is absent', () => {
      const svc = makeService();
      const sql = svc.toSqlAddColumns(SCHEMA, TABLE, [
        { name: 'status', type: 'ENUM', isNullable: false },
      ]);

      expect(sql).not.toContain('CHECK');
    });
  });

  describe('non-ENUM fields', () => {
    it('does not produce a CHECK constraint for TEXT', () => {
      const svc = makeService();
      const sql = svc.toSqlAddColumns(SCHEMA, TABLE, [
        { name: 'name', type: 'TEXT', isNullable: false },
      ]);

      expect(sql).not.toContain('CHECK');
    });

    it('does not produce a CHECK constraint for NUMBER', () => {
      const svc = makeService();
      const sql = svc.toSqlAddColumns(SCHEMA, TABLE, [
        { name: 'amount', type: 'NUMBER', isNullable: true },
      ]);

      expect(sql).not.toContain('CHECK');
    });

    it('mixed: only the ENUM field gets a CHECK, others do not', () => {
      const svc = makeService();
      const fields: FieldDdlSpec[] = [
        { name: 'title', type: 'TEXT', isNullable: false },
        {
          name: 'status',
          type: 'ENUM',
          isNullable: false,
          enumValues: ['draft', 'published'],
        },
        { name: 'amount', type: 'NUMBER', isNullable: true },
      ];

      const sql = svc.toSqlAddColumns(SCHEMA, TABLE, fields);
      const parts = sql.split(';\n');

      expect(parts).toHaveLength(2);
      expect(parts[1]).toContain(`"${TABLE}_status_enum_check"`);
      expect(parts[1]).not.toContain('title');
      expect(parts[1]).not.toContain('amount');
    });
  });
});
