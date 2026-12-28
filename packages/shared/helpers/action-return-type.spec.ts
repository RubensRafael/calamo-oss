import { getActionReturnType } from "./action-return-type";
import type { CommandCatalogItemDto } from "../dtos/response/command.dto";
import type { ReturnType } from "./return-types";

const DB_LIST: CommandCatalogItemDto = {
  name: "DB_LIST",
  args: [
    { name: "object", type: "OBJECT_TYPE", required: true },
    { name: "limit", type: "NUMBER", required: false },
  ],
  returns: { type: "LIST_OF", parameterizedBy: "object" },
};

const DB_GET: CommandCatalogItemDto = {
  name: "DB_GET_ONE_BY_ID",
  args: [
    { name: "object", type: "OBJECT_TYPE", required: true },
    { name: "id", type: "UUID", required: true },
  ],
  returns: {
    type: "NULLABLE",
    inner: { type: "OBJECT_OF", parameterizedBy: "object" },
  },
};

const STR_UPPER: CommandCatalogItemDto = {
  name: "STR_UPPER",
  args: [{ name: "value", type: "TEXT", required: true }],
  returns: { type: "TEXT" },
};

describe("getActionReturnType", () => {
  it("returns UNKNOWN for an empty action", () => {
    expect(
      getActionReturnType(
        { name: "x", steps: [] },
        { commandsCatalog: [DB_LIST, STR_UPPER] },
      ),
    ).toEqual({ type: "UNKNOWN" });
  });

  it("returns UNKNOWN for an unknown command ref", () => {
    expect(
      getActionReturnType(
        {
          name: "x",
          steps: [{ kind: "command", ref: "BOGUS", args: {}, output: "out" }],
        },
        { commandsCatalog: [DB_LIST] },
      ),
    ).toEqual({ type: "UNKNOWN" });
  });

  it("returns the primitive type for a primitive last step", () => {
    expect(
      getActionReturnType(
        {
          name: "x",
          steps: [
            {
              kind: "command",
              ref: "STR_UPPER",
              args: { value: "hi" },
              output: "out",
            },
          ],
        },
        { commandsCatalog: [STR_UPPER] },
      ),
    ).toEqual({ type: "TEXT" });
  });

  it("pins resolved.plural when parameterizing arg is a literal string", () => {
    const rt = getActionReturnType(
      {
        name: "x",
        steps: [
          {
            kind: "command",
            ref: "DB_LIST",
            args: { object: "customers" },
            output: "list",
          },
        ],
      },
      { commandsCatalog: [DB_LIST] },
    );
    expect(rt).toEqual({
      type: "LIST_OF",
      parameterizedBy: "object",
      resolved: { plural: "customers" },
    });
  });

  it("returns UNRESOLVED when parameterizing arg is a ref", () => {
    const rt = getActionReturnType(
      {
        name: "x",
        steps: [
          {
            kind: "command",
            ref: "DB_LIST",
            args: { object: "ref.inputs.plural" },
            output: "list",
          },
        ],
      },
      { commandsCatalog: [DB_LIST] },
    );
    expect(rt).toEqual({ type: "UNRESOLVED" });
  });

  it("walks NULLABLE wrapper and substitutes inner OBJECT_OF", () => {
    const rt = getActionReturnType(
      {
        name: "x",
        steps: [
          {
            kind: "command",
            ref: "DB_GET_ONE_BY_ID",
            args: { object: "customers", id: "abc" },
            output: "row",
          },
        ],
      },
      { commandsCatalog: [DB_GET] },
    );
    expect(rt).toEqual({
      type: "NULLABLE",
      inner: {
        type: "OBJECT_OF",
        parameterizedBy: "object",
        resolved: { plural: "customers" },
      },
    });
  });

  it("looks up sibling-action return when last step is kind=action", () => {
    const expected: ReturnType = { type: "TEXT" };
    const rt = getActionReturnType(
      {
        name: "outer",
        steps: [
          { kind: "action", ref: "inner", args: {}, output: "out" },
        ],
      },
      {
        commandsCatalog: [],
        siblingActionReturns: new Map([["inner", expected]]),
      },
    );
    expect(rt).toBe(expected);
  });
});
