import type { StepDto } from '@calamo/shared';
import {
  stepsReferenceField,
  stepsReferenceObject,
} from 'src/modules/objects/objects-ddl-guard.walker';

function makeStep(args: Record<string, unknown>): StepDto {
  return { kind: 'command', ref: 'DB_LIST', args, output: 'result' };
}

function ifElse(args: {
  condition?: StepDto[];
  then?: StepDto[];
  else?: StepDto[];
}): StepDto {
  return {
    kind: 'command',
    ref: 'IF_ELSE',
    args: {
      condition: args.condition ?? [],
      then: args.then ?? [],
      else: args.else ?? [],
    },
    output: 'branch_result',
  };
}

function forEach(body: StepDto[]): StepDto {
  return {
    kind: 'command',
    ref: 'FOR_EACH',
    args: { iterable: 'ref.inputs.items', iteratorVar: 'item', body },
    output: 'loop_result',
  };
}

describe('stepsReferenceField', () => {
  describe('empty / no-match base cases', () => {
    it('returns false for empty steps', () => {
      expect(stepsReferenceField([], 'email')).toBe(false);
    });

    it('returns false when no arg references the field', () => {
      const steps = [makeStep({ object: 'customers', limit: 10 })];
      expect(stepsReferenceField(steps, 'email')).toBe(false);
    });

    it('returns false when args is empty', () => {
      expect(stepsReferenceField([makeStep({})], 'email')).toBe(false);
    });
  });

  describe('WHERE — field name is the outer key', () => {
    it('detects a field referenced as a where key', () => {
      const steps = [
        makeStep({ where: { email: { eq: 'ref.inputs.email' } } }),
      ];
      expect(stepsReferenceField(steps, 'email')).toBe(true);
    });

    it('detects one of multiple where keys', () => {
      const steps = [
        makeStep({
          where: { name: { contains: 'x' }, status: { eq: 'active' } },
        }),
      ];
      expect(stepsReferenceField(steps, 'status')).toBe(true);
    });

    it('does not match a field that only appears as an operator value, not a key', () => {
      const steps = [makeStep({ where: { name: { eq: 'email' } } })];
      expect(stepsReferenceField(steps, 'email')).toBe(false);
    });

    it('does not match a different where key', () => {
      const steps = [makeStep({ where: { name: { eq: 'foo' } } })];
      expect(stepsReferenceField(steps, 'email')).toBe(false);
    });

    it('does not match when where is an array (wrong shape)', () => {
      // Guard should not treat where-as-array as a match
      const steps = [
        makeStep({ where: [{ field: 'email', op: 'eq', value: 'x' }] }),
      ];
      expect(stepsReferenceField(steps, 'email')).toBe(false);
    });

    it('does not match when where is null', () => {
      const steps = [makeStep({ where: null })];
      expect(stepsReferenceField(steps, 'email')).toBe(false);
    });

    it('does not match when where is a string', () => {
      const steps = [makeStep({ where: 'email' })];
      expect(stepsReferenceField(steps, 'email')).toBe(false);
    });
  });

  describe('ORDER_BY — field property in each entry', () => {
    it('detects a field referenced in orderBy', () => {
      const steps = [
        makeStep({ orderBy: [{ field: 'created_at', direction: 'desc' }] }),
      ];
      expect(stepsReferenceField(steps, 'created_at')).toBe(true);
    });

    it('detects a field among multiple orderBy entries', () => {
      const steps = [
        makeStep({
          orderBy: [
            { field: 'name', direction: 'asc' },
            { field: 'created_at', direction: 'desc' },
          ],
        }),
      ];
      expect(stepsReferenceField(steps, 'created_at')).toBe(true);
    });

    it('does not match a different orderBy field', () => {
      const steps = [
        makeStep({ orderBy: [{ field: 'name', direction: 'asc' }] }),
      ];
      expect(stepsReferenceField(steps, 'email')).toBe(false);
    });

    it('does not match when orderBy is undefined', () => {
      const steps = [makeStep({ object: 'customers' })];
      expect(stepsReferenceField(steps, 'email')).toBe(false);
    });

    it('does not match when field appears only in direction value', () => {
      const steps = [
        makeStep({ orderBy: [{ field: 'name', direction: 'email' }] }),
      ];
      expect(stepsReferenceField(steps, 'email')).toBe(false);
    });
  });

  describe('INCLUDE — via property in each entry', () => {
    it('detects a field referenced as include via', () => {
      const steps = [
        makeStep({ include: [{ object: 'customers', via: 'customer_id' }] }),
      ];
      expect(stepsReferenceField(steps, 'customer_id')).toBe(true);
    });

    it('detects one of multiple include entries', () => {
      const steps = [
        makeStep({
          include: [
            { object: 'customers', via: 'customer_id' },
            { object: 'products', via: 'product_id' },
          ],
        }),
      ];
      expect(stepsReferenceField(steps, 'product_id')).toBe(true);
    });

    it('does not match field appearing as include object, not via', () => {
      const steps = [
        makeStep({ include: [{ object: 'customer_id', via: 'other_id' }] }),
      ];
      expect(stepsReferenceField(steps, 'customer_id')).toBe(false);
    });

    it('does not match a different via', () => {
      const steps = [
        makeStep({ include: [{ object: 'customers', via: 'account_id' }] }),
      ];
      expect(stepsReferenceField(steps, 'customer_id')).toBe(false);
    });
  });

  describe('IF_ELSE branches — field in args.condition / args.then / args.else', () => {
    it('detects field referenced in condition branch', () => {
      const innerStep = makeStep({ where: { email: { eq: 'x' } } });
      const steps = [ifElse({ condition: [innerStep] })];
      expect(stepsReferenceField(steps, 'email')).toBe(true);
    });

    it('detects field referenced in then branch', () => {
      const innerStep = makeStep({
        orderBy: [{ field: 'status', direction: 'asc' }],
      });
      const steps = [ifElse({ then: [innerStep] })];
      expect(stepsReferenceField(steps, 'status')).toBe(true);
    });

    it('detects field referenced in else branch', () => {
      const innerStep = makeStep({
        include: [{ object: 'orders', via: 'order_id' }],
      });
      const steps = [ifElse({ else: [innerStep] })];
      expect(stepsReferenceField(steps, 'order_id')).toBe(true);
    });

    it('does not match when field only appears in sibling branch that does not reference it', () => {
      const matching = makeStep({ where: { email: { eq: 'x' } } });
      const unrelated = makeStep({ where: { name: { eq: 'y' } } });
      const steps = [ifElse({ then: [matching], else: [unrelated] })];
      expect(stepsReferenceField(steps, 'email')).toBe(true);
      expect(stepsReferenceField(steps, 'name')).toBe(true);
      expect(stepsReferenceField(steps, 'phone')).toBe(false);
    });
  });

  describe('FOR_EACH body branch', () => {
    it('detects field referenced in for-each body', () => {
      const bodyStep = makeStep({ where: { price: { gte: 100 } } });
      const steps = [forEach([bodyStep])];
      expect(stepsReferenceField(steps, 'price')).toBe(true);
    });

    it('does not match field not referenced in body', () => {
      const bodyStep = makeStep({ where: { price: { gte: 100 } } });
      const steps = [forEach([bodyStep])];
      expect(stepsReferenceField(steps, 'quantity')).toBe(false);
    });
  });

  describe('nested branches (IF_ELSE inside FOR_EACH body)', () => {
    it('detects field in doubly nested branch', () => {
      const deepStep = makeStep({ where: { archived: { eq: false } } });
      const nested = ifElse({ then: [deepStep] });
      const steps = [forEach([nested])];
      expect(stepsReferenceField(steps, 'archived')).toBe(true);
    });

    it('does not match unrelated field in doubly nested branch', () => {
      const deepStep = makeStep({ where: { archived: { eq: false } } });
      const nested = ifElse({ then: [deepStep] });
      const steps = [forEach([nested])];
      expect(stepsReferenceField(steps, 'deleted_at')).toBe(false);
    });
  });

  describe('false-positive regression — common field names', () => {
    it('does not match "name" appearing only in step output', () => {
      const step: StepDto = {
        kind: 'command',
        ref: 'DB_LIST',
        args: { object: 'customers' },
        output: 'name',
      };
      expect(stepsReferenceField([step], 'name')).toBe(false);
    });

    it('does not match "name" appearing only as step ref', () => {
      const step: StepDto = {
        kind: 'command',
        ref: 'name',
        args: {},
        output: 'result',
      };
      expect(stepsReferenceField([step], 'name')).toBe(false);
    });

    it('does not match "object" field when args.object is a different plural', () => {
      const steps = [makeStep({ object: 'customers' })];
      expect(stepsReferenceField(steps, 'object')).toBe(false);
    });

    it('does not match "id" appearing only in include as alias (as)', () => {
      const steps = [
        makeStep({
          include: [{ object: 'customers', via: 'customer_id', as: 'id' }],
        }),
      ];
      expect(stepsReferenceField(steps, 'id')).toBe(false);
    });
  });

  describe('multi-step arrays', () => {
    it('finds a match in the second step', () => {
      const steps = [
        makeStep({ object: 'customers' }),
        makeStep({ where: { email: { eq: 'x' } } }),
      ];
      expect(stepsReferenceField(steps, 'email')).toBe(true);
    });

    it('returns false when no step matches', () => {
      const steps = [
        makeStep({ object: 'customers' }),
        makeStep({ orderBy: [{ field: 'name', direction: 'asc' }] }),
      ];
      expect(stepsReferenceField(steps, 'email')).toBe(false);
    });
  });
});

describe('stepsReferenceObject', () => {
  describe('empty / no-match base cases', () => {
    it('returns false for empty steps', () => {
      expect(stepsReferenceObject([], 'customers')).toBe(false);
    });

    it('returns false when no arg references the object', () => {
      const steps = [makeStep({ limit: 10 })];
      expect(stepsReferenceObject(steps, 'customers')).toBe(false);
    });
  });

  describe('args.object', () => {
    it('detects plural referenced as args.object', () => {
      const steps = [makeStep({ object: 'customers' })];
      expect(stepsReferenceObject(steps, 'customers')).toBe(true);
    });

    it('does not match a different args.object value', () => {
      const steps = [makeStep({ object: 'orders' })];
      expect(stepsReferenceObject(steps, 'customers')).toBe(false);
    });

    it('does not match when args.object is undefined', () => {
      const steps = [makeStep({ limit: 5 })];
      expect(stepsReferenceObject(steps, 'customers')).toBe(false);
    });

    it('does not match when plural appears only as an output name', () => {
      const step: StepDto = {
        kind: 'command',
        ref: 'DB_LIST',
        args: {},
        output: 'customers',
      };
      expect(stepsReferenceObject([step], 'customers')).toBe(false);
    });

    it('does not match when plural appears only as step ref', () => {
      const step: StepDto = {
        kind: 'command',
        ref: 'customers',
        args: {},
        output: 'result',
      };
      expect(stepsReferenceObject([step], 'customers')).toBe(false);
    });
  });

  describe('INCLUDE — object property in each entry', () => {
    it('detects plural referenced as include object', () => {
      const steps = [
        makeStep({ include: [{ object: 'customers', via: 'customer_id' }] }),
      ];
      expect(stepsReferenceObject(steps, 'customers')).toBe(true);
    });

    it('detects one of multiple include entries', () => {
      const steps = [
        makeStep({
          include: [
            { object: 'products', via: 'product_id' },
            { object: 'customers', via: 'customer_id' },
          ],
        }),
      ];
      expect(stepsReferenceObject(steps, 'customers')).toBe(true);
    });

    it('does not match plural appearing only as include via, not object', () => {
      const steps = [
        makeStep({ include: [{ object: 'orders', via: 'customers' }] }),
      ];
      expect(stepsReferenceObject(steps, 'customers')).toBe(false);
    });

    it('does not match a different include object', () => {
      const steps = [
        makeStep({ include: [{ object: 'products', via: 'product_id' }] }),
      ];
      expect(stepsReferenceObject(steps, 'customers')).toBe(false);
    });
  });

  describe('IF_ELSE branches', () => {
    it('detects plural in condition branch via args.object', () => {
      const innerStep = makeStep({ object: 'customers' });
      const steps = [ifElse({ condition: [innerStep] })];
      expect(stepsReferenceObject(steps, 'customers')).toBe(true);
    });

    it('detects plural in then branch via include', () => {
      const innerStep = makeStep({
        include: [{ object: 'customers', via: 'customer_id' }],
      });
      const steps = [ifElse({ then: [innerStep] })];
      expect(stepsReferenceObject(steps, 'customers')).toBe(true);
    });

    it('detects plural in else branch', () => {
      const innerStep = makeStep({ object: 'customers' });
      const steps = [ifElse({ else: [innerStep] })];
      expect(stepsReferenceObject(steps, 'customers')).toBe(true);
    });

    it('does not match unrelated plural in branches', () => {
      const innerStep = makeStep({ object: 'products' });
      const steps = [ifElse({ then: [innerStep] })];
      expect(stepsReferenceObject(steps, 'customers')).toBe(false);
    });
  });

  describe('FOR_EACH body branch', () => {
    it('detects plural referenced in for-each body', () => {
      const bodyStep = makeStep({ object: 'customers' });
      const steps = [forEach([bodyStep])];
      expect(stepsReferenceObject(steps, 'customers')).toBe(true);
    });

    it('does not match unrelated plural in body', () => {
      const bodyStep = makeStep({ object: 'products' });
      const steps = [forEach([bodyStep])];
      expect(stepsReferenceObject(steps, 'customers')).toBe(false);
    });
  });

  describe('nested branches (IF_ELSE inside FOR_EACH)', () => {
    it('detects plural in doubly nested branch', () => {
      const deepStep = makeStep({ object: 'customers' });
      const nested = ifElse({ else: [deepStep] });
      const steps = [forEach([nested])];
      expect(stepsReferenceObject(steps, 'customers')).toBe(true);
    });

    it('does not match unrelated plural in doubly nested branch', () => {
      const deepStep = makeStep({ object: 'orders' });
      const nested = ifElse({ then: [deepStep] });
      const steps = [forEach([nested])];
      expect(stepsReferenceObject(steps, 'customers')).toBe(false);
    });
  });

  describe('multi-step arrays', () => {
    it('finds a match in the second step', () => {
      const steps = [
        makeStep({ limit: 10 }),
        makeStep({ object: 'customers' }),
      ];
      expect(stepsReferenceObject(steps, 'customers')).toBe(true);
    });

    it('returns false when no step matches', () => {
      const steps = [
        makeStep({ object: 'orders' }),
        makeStep({ include: [{ object: 'products', via: 'product_id' }] }),
      ];
      expect(stepsReferenceObject(steps, 'customers')).toBe(false);
    });
  });
});
