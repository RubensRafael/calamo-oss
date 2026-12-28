import {
  isPrimitiveReturnType,
  unwrapNullable,
  type ReturnType,
} from "./return-types";

describe("return-types — guards", () => {
  it("isPrimitiveReturnType matches scalar variants only", () => {
    const cases: Array<[ReturnType, boolean]> = [
      [{ type: "TEXT" }, true],
      [{ type: "NUMBER" }, true],
      [{ type: "UUID" }, true],
      [{ type: "BOOLEAN" }, true],
      [{ type: "OBJECT_OF", parameterizedBy: "object" }, false],
      [{ type: "LIST_OF", parameterizedBy: "object" }, false],
      [{ type: "NULLABLE", inner: { type: "TEXT" } }, false],
      [{ type: "UNKNOWN" }, false],
      [{ type: "UNRESOLVED" }, false],
    ];
    for (const [rt, expected] of cases) {
      expect(isPrimitiveReturnType(rt)).toBe(expected);
    }
  });
});

describe("return-types — unwrapNullable", () => {
  it("returns inner when wrapped", () => {
    expect(
      unwrapNullable({ type: "NULLABLE", inner: { type: "TEXT" } }),
    ).toEqual({ type: "TEXT" });
  });

  it("returns the input as-is otherwise", () => {
    expect(unwrapNullable({ type: "TEXT" })).toEqual({ type: "TEXT" });
    expect(unwrapNullable({ type: "UNKNOWN" })).toEqual({ type: "UNKNOWN" });
  });

  it("only strips one layer (no recursive unwrap)", () => {
    expect(
      unwrapNullable({
        type: "NULLABLE",
        inner: { type: "NULLABLE", inner: { type: "TEXT" } },
      }),
    ).toEqual({ type: "NULLABLE", inner: { type: "TEXT" } });
  });
});
