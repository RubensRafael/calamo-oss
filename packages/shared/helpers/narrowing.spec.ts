import { applyNarrowing, mergeOptionDefaults } from "./narrowing";
import type { ReturnType } from "./return-types";
import type { CommandOptionSpec } from "../dtos/response/command.dto";

describe("applyNarrowing", () => {
  const NULLABLE_OBJECT: ReturnType = {
    type: "NULLABLE",
    inner: {
      type: "OBJECT_OF",
      parameterizedBy: "object",
      resolved: { plural: "customers" },
    },
    narrowing: [
      {
        when: { source: "option", name: "throwIfMissing", equals: true },
        becomes: "$.inner",
      },
    ],
  };

  it("returns the type unchanged when there are no rules", () => {
    const rt: ReturnType = { type: "TEXT" };
    expect(applyNarrowing(rt, { options: { throwIfMissing: true } })).toBe(rt);
  });

  it("matches an option `equals` condition and unwraps via $.inner", () => {
    const result = applyNarrowing(NULLABLE_OBJECT, {
      options: { throwIfMissing: true },
    });
    expect(result.type).toBe("OBJECT_OF");
  });

  it("falls through to base when option does not match", () => {
    const result = applyNarrowing(NULLABLE_OBJECT, {
      options: { throwIfMissing: false },
    });
    expect(result.type).toBe("NULLABLE");
  });

  it("falls through when option is absent (no defaults injected here)", () => {
    const result = applyNarrowing(NULLABLE_OBJECT, { options: {} });
    expect(result.type).toBe("NULLABLE");
  });

  it("matches `in` set", () => {
    const rt: ReturnType = {
      type: "NULLABLE",
      inner: { type: "TEXT" },
      narrowing: [
        {
          when: { source: "option", name: "mode", in: ["strict", "exact"] },
          becomes: "$.inner",
        },
      ],
    };
    expect(applyNarrowing(rt, { options: { mode: "strict" } }).type).toBe(
      "TEXT",
    );
    expect(applyNarrowing(rt, { options: { mode: "loose" } }).type).toBe(
      "NULLABLE",
    );
  });

  it("skips arg-source narrowing when the value is a ref", () => {
    const rt: ReturnType = {
      type: "NULLABLE",
      inner: { type: "TEXT" },
      narrowing: [
        {
          when: { source: "arg", name: "kind", equals: "single" },
          becomes: "$.inner",
        },
      ],
    };
    // Literal hits.
    expect(applyNarrowing(rt, { args: { kind: "single" } }).type).toBe("TEXT");
    // Ref string skips even when the literal happens to match.
    expect(
      applyNarrowing(rt, { args: { kind: "ref.inputs.k" } }).type,
    ).toBe("NULLABLE");
  });

  it("$.inner on a non-NULLABLE leaves the type unchanged (defensive)", () => {
    const rt: ReturnType = {
      type: "TEXT",
      narrowing: [
        {
          when: { source: "option", name: "x", equals: true },
          becomes: "$.inner",
        },
      ],
    };
    expect(applyNarrowing(rt, { options: { x: true } }).type).toBe("TEXT");
  });

  it("first rule wins when multiple match", () => {
    const rt: ReturnType = {
      type: "NULLABLE",
      inner: { type: "TEXT" },
      narrowing: [
        {
          when: { source: "option", name: "x", equals: true },
          becomes: { type: "NUMBER" },
        },
        {
          when: { source: "option", name: "x", equals: true },
          becomes: "$.inner",
        },
      ],
    };
    expect(applyNarrowing(rt, { options: { x: true } }).type).toBe("NUMBER");
  });
});

describe("mergeOptionDefaults", () => {
  const SPECS: CommandOptionSpec[] = [
    {
      name: "throwIfMissing",
      type: "BOOLEAN",
      required: false,
      default: true,
    },
    { name: "limit", type: "NUMBER", required: false, default: 100 },
    { name: "label", type: "TEXT", required: false },
  ];

  it("fills missing keys from spec defaults", () => {
    expect(mergeOptionDefaults(undefined, SPECS)).toEqual({
      throwIfMissing: true,
      limit: 100,
    });
  });

  it("keeps explicit values over defaults", () => {
    expect(
      mergeOptionDefaults({ throwIfMissing: false, limit: 50 }, SPECS),
    ).toEqual({ throwIfMissing: false, limit: 50 });
  });

  it("returns step options as-is when specs are empty", () => {
    expect(mergeOptionDefaults({ x: 1 }, undefined)).toEqual({ x: 1 });
  });
});
