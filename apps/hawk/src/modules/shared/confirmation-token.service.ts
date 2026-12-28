import { Injectable, UnauthorizedException } from '@nestjs/common';
import { createHmac } from 'crypto';
import { appEnv } from 'src/config/env';

export type ConfirmableOperation =
  | { kind: 'DROP_COLUMN'; fieldId: string; expiresAt: number }
  | { kind: 'ROLLBACK_MIGRATION'; migrationId: string; expiresAt: number }
  | { kind: 'REVOKE_SCOPE_GROUP'; scopeGroupId: string; expiresAt: number };

// Distributive Omit so the union members keep their specific fields.
type ConfirmableOperationInput = ConfirmableOperation extends infer Member
  ? Member extends { expiresAt: number }
    ? Omit<Member, 'expiresAt'>
    : never
  : never;

const TTL_MS = 5 * 60 * 1000;

@Injectable()
export class ConfirmationTokenService {
  sign(op: ConfirmableOperationInput): string {
    const payload: ConfirmableOperation = {
      ...op,
      expiresAt: Date.now() + TTL_MS,
    };
    const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
    const sig = createHmac('sha256', appEnv.JWT_SECRET)
      .update(encoded)
      .digest('base64url');
    return `${encoded}.${sig}`;
  }

  verify(token: string): ConfirmableOperation {
    const dot = token.lastIndexOf('.');
    if (dot === -1)
      throw new UnauthorizedException('Invalid confirmation token');
    const encoded = token.slice(0, dot);
    const sig = token.slice(dot + 1);
    const expected = createHmac('sha256', appEnv.JWT_SECRET)
      .update(encoded)
      .digest('base64url');
    if (sig !== expected)
      throw new UnauthorizedException('Invalid confirmation token');
    const op = JSON.parse(
      Buffer.from(encoded, 'base64url').toString(),
    ) as ConfirmableOperation;
    if (op.expiresAt < Date.now())
      throw new UnauthorizedException('Confirmation token expired');
    return op;
  }
}
