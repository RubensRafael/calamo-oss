import type { KnexService } from 'src/modules/shared/knex.service';
import type { PrismaService } from 'src/modules/shared/prisma.service';
import type { TenantContextService } from 'src/modules/shared/tenant-context.service';
import type { CommandHandler } from '../command.types';
import { boolAnd, boolNot, boolOr, isNotNull, isNull } from './bool.handler';
import { makeDbCountHandler } from './db-count.handler';
import { makeDbDeleteHandler } from './db-delete.handler';
import { makeDbFindFirstHandler } from './db-find-first.handler';
import { makeDbFindOneHandler } from './db-find-one.handler';
import { makeDbGetOneByIdHandler } from './db-get-one-by-id.handler';
import { makeDbInsertHandler } from './db-insert.handler';
import { makeDbListHandler } from './db-list.handler';
import { makeDbUpdateHandler } from './db-update.handler';
import { forEach } from './for-each.handler';
import { ifElse } from './if-else.handler';
import {
  numAdd,
  numAbs,
  numCeil,
  numDiv,
  numFloor,
  numMax,
  numMin,
  numMod,
  numMul,
  numRound,
  numSub,
  numToStr,
} from './num-arithmetic.handler';
import {
  numEq,
  numGt,
  numGte,
  numLt,
  numLte,
  numNeq,
} from './num-compare.handler';
import {
  strContains,
  strEndsWith,
  strEq,
  strNeq,
  strStartsWith,
} from './str-compare.handler';
import { strConcat } from './str-concat.handler';
import { strLower, strLength, strSlice, strTrim } from './str-util.handler';
import { strUpper } from './str-upper.handler';
import { throwError } from './throw-error.handler';
import { makeDbVerifyPasswordHandler } from './db-verify-password.handler';
import type { EndUserTokensService } from 'src/modules/end-user-tokens/end-user-tokens.service';
import { makeIssueTokenHandler } from './issue-token.handler';

// Single source of truth for runtime commands. Populated at EngineModule init
// by `registerCoreCommands`. Tests may mutate this map directly in
// beforeAll/afterAll to register fixtures — that's the only sanctioned mutation
// outside of bootstrap.
export const coreCommands: Record<string, CommandHandler> = {};

export function registerCoreCommands(deps: {
  knex: KnexService;
  prisma: PrismaService;
  tenantContext: TenantContextService;
  endUserTokens: EndUserTokensService;
}): void {
  const handlers: CommandHandler[] = [
    // String manipulation
    strConcat,
    strUpper,
    strLower,
    strTrim,
    strLength,
    strSlice,
    // Boolean composition
    boolAnd,
    boolOr,
    boolNot,
    // Existential checks
    isNull,
    isNotNull,
    // Numeric arithmetic
    numAdd,
    numSub,
    numMul,
    numDiv,
    numMod,
    numAbs,
    numRound,
    numFloor,
    numCeil,
    numMin,
    numMax,
    numToStr,
    // Numeric comparison
    numEq,
    numNeq,
    numGt,
    numGte,
    numLt,
    numLte,
    // String comparison
    strEq,
    strNeq,
    strContains,
    strStartsWith,
    strEndsWith,
    // Flow control
    ifElse,
    forEach,
    throwError,
    // Auth commands
    makeDbVerifyPasswordHandler(deps),
    makeIssueTokenHandler(deps),
    makeDbGetOneByIdHandler(deps),
    makeDbFindFirstHandler(deps),
    makeDbFindOneHandler(deps),
    makeDbListHandler(deps),
    makeDbCountHandler(deps),
    makeDbInsertHandler(deps),
    makeDbUpdateHandler(deps),
    makeDbDeleteHandler(deps),
  ];
  for (const handler of handlers) {
    coreCommands[handler.name] = handler;
  }
}
