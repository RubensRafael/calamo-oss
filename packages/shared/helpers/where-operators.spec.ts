import {
  OPERATORS_BY_FIELD_TYPE,
  findOperatorSpec,
} from "./where-operators";

describe("OPERATORS_BY_FIELD_TYPE", () => {
  it("includes the common operators on every queryable type", () => {
    for (const [type, ops] of Object.entries(OPERATORS_BY_FIELD_TYPE)) {
      // PASSWORD fields have no WHERE operators — hashes are not queryable.
      if (type === "PASSWORD") continue;
      const names = ops.map((o) => o.name);
      for (const common of ["eq", "neq", "in", "nin", "is_null"]) {
        expect(names).toContain(common);
      }
    }
  });

  it("PASSWORD has no WHERE operators — hashes are not queryable", () => {
    expect(OPERATORS_BY_FIELD_TYPE.PASSWORD).toHaveLength(0);
  });

  it("adds text-like operators only to TEXT", () => {
    const text = OPERATORS_BY_FIELD_TYPE.TEXT.map((o) => o.name);
    const uuid = OPERATORS_BY_FIELD_TYPE.UUID.map((o) => o.name);
    const number = OPERATORS_BY_FIELD_TYPE.NUMBER.map((o) => o.name);
    expect(text).toContain("contains");
    expect(uuid).not.toContain("contains");
    expect(number).not.toContain("contains");
  });

  it("adds range operators only to NUMBER", () => {
    const number = OPERATORS_BY_FIELD_TYPE.NUMBER.map((o) => o.name);
    const text = OPERATORS_BY_FIELD_TYPE.TEXT.map((o) => o.name);
    expect(number).toContain("gte");
    expect(number).toContain("lt");
    expect(text).not.toContain("gte");
  });

  it("has consistent valueKind: in/nin → list, is_null → boolean, rest → single", () => {
    for (const ops of Object.values(OPERATORS_BY_FIELD_TYPE)) {
      for (const op of ops) {
        if (op.name === "in" || op.name === "nin") {
          expect(op.valueKind).toBe("list");
        } else if (op.name === "is_null") {
          expect(op.valueKind).toBe("boolean");
        } else {
          expect(op.valueKind).toBe("single");
        }
      }
    }
  });
});

describe("findOperatorSpec", () => {
  it("returns the spec when valid", () => {
    expect(findOperatorSpec("TEXT", "contains")?.valueKind).toBe("single");
    expect(findOperatorSpec("NUMBER", "gte")?.valueKind).toBe("single");
    expect(findOperatorSpec("UUID", "in")?.valueKind).toBe("list");
  });

  it("returns undefined when the operator isn't allowed for the type", () => {
    expect(findOperatorSpec("TEXT", "gte")).toBeUndefined();
    expect(findOperatorSpec("NUMBER", "contains")).toBeUndefined();
    expect(findOperatorSpec("UUID", "starts_with")).toBeUndefined();
  });

  it("returns undefined for unknown operator names", () => {
    expect(findOperatorSpec("TEXT", "totally_made_up")).toBeUndefined();
  });
});
