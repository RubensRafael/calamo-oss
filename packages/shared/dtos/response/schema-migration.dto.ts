export type MigrationOperation =
  | 'createTable'
  | 'dropTable'
  | 'addColumns'
  | 'dropColumns'
  | 'alterNullability';

const REVERSIBLE_OPERATIONS: ReadonlySet<MigrationOperation> = new Set([
  'addColumns',
  'dropColumns',
  'alterNullability',
]);

export class SchemaMigrationResponseDto {
  id: string;
  seq: number;
  description: string;
  sql: string;
  operation: MigrationOperation;
  appliedAt: string;
  rolledBackAt: string | null;
  reversible: boolean;

  constructor(data: {
    id: string;
    seq: number;
    description: string;
    sql: string;
    operation: string;
    appliedAt: Date;
    rolledBackAt: Date | null;
  }) {
    this.id = data.id;
    this.seq = data.seq;
    this.description = data.description;
    this.sql = data.sql;
    this.operation = data.operation as MigrationOperation;
    this.appliedAt = data.appliedAt.toISOString();
    this.rolledBackAt = data.rolledBackAt?.toISOString() ?? null;
    this.reversible = REVERSIBLE_OPERATIONS.has(
      data.operation as MigrationOperation,
    );
  }
}
