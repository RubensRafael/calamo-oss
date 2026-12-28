import { assertFieldValuesValid } from 'src/modules/engine/commands/validate-field-values';
import { CommandError } from 'src/modules/engine/command-error';

function run(
  data: Record<string, unknown>,
  fields: Parameters<typeof assertFieldValuesValid>[1],
) {
  assertFieldValuesValid(data, fields, 'items');
}

describe('assertFieldValuesValid', () => {
  describe('TEXT — minLength', () => {
    const fields = [
      { name: 'code', type: 'TEXT' as const, validations: { minLength: 3 } },
    ];

    it('passes when length >= minLength', () => {
      expect(() => run({ code: 'abc' }, fields)).not.toThrow();
    });

    it('throws when length < minLength', () => {
      expect(() => run({ code: 'ab' }, fields)).toThrow(CommandError);
    });
  });

  describe('TEXT — maxLength', () => {
    const fields = [
      { name: 'code', type: 'TEXT' as const, validations: { maxLength: 5 } },
    ];

    it('passes when length <= maxLength', () => {
      expect(() => run({ code: 'hello' }, fields)).not.toThrow();
    });

    it('throws when length > maxLength', () => {
      expect(() => run({ code: 'toolong' }, fields)).toThrow(CommandError);
    });
  });

  describe('TEXT — allowedValues', () => {
    const fields = [
      {
        name: 'status',
        type: 'TEXT' as const,
        validations: { allowedValues: ['active', 'inactive'] },
      },
    ];

    it('passes when value is in allowedValues', () => {
      expect(() => run({ status: 'active' }, fields)).not.toThrow();
    });

    it('throws when value is not in allowedValues', () => {
      expect(() => run({ status: 'pending' }, fields)).toThrow(CommandError);
    });
  });

  describe('NUMBER — min', () => {
    const fields = [
      { name: 'qty', type: 'NUMBER' as const, validations: { min: 1 } },
    ];

    it('passes when value >= min', () => {
      expect(() => run({ qty: 1 }, fields)).not.toThrow();
    });

    it('throws when value < min', () => {
      expect(() => run({ qty: 0 }, fields)).toThrow(CommandError);
    });
  });

  describe('NUMBER — max', () => {
    const fields = [
      { name: 'qty', type: 'NUMBER' as const, validations: { max: 100 } },
    ];

    it('passes when value <= max', () => {
      expect(() => run({ qty: 100 }, fields)).not.toThrow();
    });

    it('throws when value > max', () => {
      expect(() => run({ qty: 101 }, fields)).toThrow(CommandError);
    });
  });

  it('skips null/undefined values', () => {
    const fields = [
      { name: 'code', type: 'TEXT' as const, validations: { minLength: 3 } },
    ];
    expect(() => run({ code: null }, fields)).not.toThrow();
    expect(() => run({}, fields)).not.toThrow();
  });

  it('skips fields with no validations', () => {
    const fields = [{ name: 'name', type: 'TEXT' as const, validations: null }];
    expect(() => run({ name: 'x' }, fields)).not.toThrow();
  });

  it('collects errors across multiple fields', () => {
    const fields = [
      { name: 'code', type: 'TEXT' as const, validations: { minLength: 5 } },
      { name: 'qty', type: 'NUMBER' as const, validations: { min: 1 } },
    ];
    let err: CommandError | undefined;
    try {
      run({ code: 'ab', qty: 0 }, fields);
    } catch (error) {
      err = error as CommandError;
    }
    expect(err).toBeInstanceOf(CommandError);
    expect(err?.publicFields).toHaveProperty('code');
    expect(err?.publicFields).toHaveProperty('qty');
  });
});
