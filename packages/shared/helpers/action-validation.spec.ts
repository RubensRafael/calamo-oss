import {
  validateActionShape,
  type SiblingActionRef,
  type ValidatableAction,
  type ValidationContext,
  type ValidationError,
} from "./action-validation";
import type { CommandCatalogItemDto } from "../dtos/response/command.dto";
import type { ObjectFieldRef } from "./object-field-ref";

const DB_LIST: CommandCatalogItemDto = {
  name: "DB_LIST",
  args: [
    { name: "object", type: "OBJECT_TYPE", required: true },
    { name: "limit", type: "NUMBER", required: false },
  ],
  returns: { type: "LIST_OF", parameterizedBy: "object" },
};

const STR_UPPER: CommandCatalogItemDto = {
  name: "STR_UPPER",
  args: [{ name: "value", type: "TEXT", required: true }],
  returns: { type: "TEXT" },
};

const DB_INSERT: CommandCatalogItemDto = {
  name: "DB_INSERT",
  args: [
    { name: "object", type: "OBJECT_TYPE", required: true },
    {
      name: "data",
      type: "OBJECT_OF",
      required: true,
      objectShape: { parameterizedBy: "object", mode: "strict" },
    },
  ],
  returns: { type: "OBJECT_OF", parameterizedBy: "object" },
};

const DB_UPDATE: CommandCatalogItemDto = {
  name: "DB_UPDATE",
  args: [
    { name: "object", type: "OBJECT_TYPE", required: true },
    { name: "id", type: "UUID", required: true },
    {
      name: "data",
      type: "OBJECT_OF",
      required: true,
      objectShape: { parameterizedBy: "object", mode: "partial" },
    },
  ],
  returns: { type: "OBJECT_OF", parameterizedBy: "object" },
};

const IF_ELSE: CommandCatalogItemDto = {
  name: "IF_ELSE",
  args: [
    { name: "condition", type: "STEP_SEQUENCE", required: true },
    { name: "then", type: "STEP_SEQUENCE", required: false },
    { name: "else", type: "STEP_SEQUENCE", required: false },
  ],
  returns: { type: "UNKNOWN" },
};

const BOOL_AND: CommandCatalogItemDto = {
  name: "BOOL_AND",
  args: [{ name: "values", type: "LIST_OF_ANY", required: true }],
  returns: { type: "BOOLEAN" },
};

const IS_NULL: CommandCatalogItemDto = {
  name: "IS_NULL",
  args: [{ name: "value", type: "ANY", required: true }],
  returns: { type: "BOOLEAN" },
};

const customerFields: ObjectFieldRef[] = [
  {
    name: "id",
    type: "UUID",
    isCreatable: true,
    isUpdatable: false,
    isRequired: true,
    isNullable: false,
    isUnique: false,
    relatesTo: null,
    enumValues: [],
  },
  {
    name: "email",
    type: "TEXT",
    isCreatable: true,
    isUpdatable: true,
    isRequired: true,
    isNullable: false,
    isUnique: true,
    relatesTo: null,
    enumValues: [],
  },
  {
    name: "balance",
    type: "NUMBER",
    isCreatable: true,
    isUpdatable: true,
    isRequired: false,
    isNullable: true,
    isUnique: false,
    relatesTo: null,
    enumValues: [],
  },
  {
    name: "internal_note",
    type: "TEXT",
    isCreatable: false,
    isUpdatable: false,
    isRequired: false,
    isNullable: true,
    isUnique: false,
    relatesTo: null,
    enumValues: [],
  },
];

function makeCtx(overrides: Partial<ValidationContext> = {}): ValidationContext {
  return {
    siblingActions: [],
    commandsCatalog: [DB_LIST, STR_UPPER, DB_INSERT, DB_UPDATE],
    knownPlurals: new Set(["customers", "orders"]),
    objectFields: new Map(),
    selfName: "self_action",
    ...overrides,
  };
}

function makeSibling(
  overrides: Partial<SiblingActionRef> = {},
): SiblingActionRef {
  return {
    name: "x",
    type: "function",
    inputs: [],
    steps: [],
    ...overrides,
  };
}

function makeCtxWithFields(
  overrides: Partial<ValidationContext> = {},
): ValidationContext {
  return makeCtx({
    objectFields: new Map([["customers", customerFields]]),
    ...overrides,
  });
}

function makeAction(overrides: Partial<ValidatableAction> = {}): ValidatableAction {
  return {
    name: "self_action",
    type: "function",
    method: null,
    path: null,
    inputs: [],
    steps: [],
    ...overrides,
  };
}

function fields(errors: ValidationError[]): string[] {
  return errors.map((e) => e.field);
}

describe("validateActionShape — name", () => {
  it("requires a name", () => {
    const errors = validateActionShape(makeAction({ name: "" }), makeCtx());
    expect(fields(errors)).toContain("name");
  });

  it("rejects non snake_case", () => {
    const errors = validateActionShape(makeAction({ name: "BadName" }), makeCtx());
    expect(fields(errors)).toContain("name");
  });

  it("accepts snake_case", () => {
    const errors = validateActionShape(makeAction({ name: "good_name" }), makeCtx());
    expect(fields(errors).filter((f) => f === "name")).toHaveLength(0);
  });
});

describe("validateActionShape — route coherence", () => {
  it("requires method when type=route", () => {
    const errors = validateActionShape(
      makeAction({ type: "route", path: "/widgets" }),
      makeCtx(),
    );
    expect(fields(errors)).toContain("method");
  });

  it("requires path when type=route", () => {
    const errors = validateActionShape(
      makeAction({ type: "route", method: "GET" }),
      makeCtx(),
    );
    expect(fields(errors)).toContain("path");
  });

  it("rejects malformed path", () => {
    const errors = validateActionShape(
      makeAction({ type: "route", method: "GET", path: "Widgets" }),
      makeCtx(),
    );
    expect(fields(errors)).toContain("path");
  });

  it("rejects body-object on GET", () => {
    const errors = validateActionShape(
      makeAction({
        type: "route",
        method: "GET",
        path: "/widgets",
        inputs: [{ name: "body", type: "object:customers" }],
      }),
      makeCtx(),
    );
    expect(fields(errors)).toContain("method");
  });

  it("accepts route with unused path params", () => {
    const errors = validateActionShape(
      makeAction({ type: "route", method: "GET", path: "/widgets/:id" }),
      makeCtx(),
    );
    expect(errors).toHaveLength(0);
  });

  it("rejects url input with target not in path", () => {
    const errors = validateActionShape(
      makeAction({
        type: "route",
        method: "GET",
        path: "/widgets",
        inputs: [
          {
            name: "id",
            type: "UUID",
            primitiveSourceConfig: { source: "url", target: "id" },
          },
        ],
      }),
      makeCtx(),
    );
    expect(fields(errors)).toContain(
      "inputs.0.primitiveSourceConfig.target",
    );
  });
});

describe("validateActionShape — inputs", () => {
  it("rejects duplicate input names", () => {
    const errors = validateActionShape(
      makeAction({
        inputs: [
          { name: "x", type: "TEXT" },
          { name: "x", type: "NUMBER" },
        ],
      }),
      makeCtx(),
    );
    expect(fields(errors)).toContain("inputs.1.name");
  });

  it("rejects unknown plural in object input type", () => {
    const errors = validateActionShape(
      makeAction({ inputs: [{ name: "body", type: "object:widgets" }] }),
      makeCtx(),
    );
    expect(fields(errors)).toContain("inputs.0.type");
  });

  it("accepts known plural in object input type", () => {
    const errors = validateActionShape(
      makeAction({ inputs: [{ name: "body", type: "object:customers" }] }),
      makeCtx(),
    );
    expect(errors).toHaveLength(0);
  });

  it("requires primitiveSourceConfig on route + primitive", () => {
    const errors = validateActionShape(
      makeAction({
        type: "route",
        method: "POST",
        path: "/widgets",
        inputs: [{ name: "id", type: "UUID" }],
      }),
      makeCtx(),
    );
    expect(fields(errors)).toContain("inputs.0.primitiveSourceConfig");
  });
});

describe("validateActionShape — steps", () => {
  it("rejects unknown command", () => {
    const errors = validateActionShape(
      makeAction({
        steps: [{ kind: "command", ref: "BOGUS", args: {}, output: "out" }],
      }),
      makeCtx(),
    );
    expect(fields(errors)).toContain("steps.0.ref");
  });

  it("rejects DB_* with unknown plural literal", () => {
    const errors = validateActionShape(
      makeAction({
        steps: [
          {
            kind: "command",
            ref: "DB_LIST",
            args: { object: "widgets" },
            output: "list",
          },
        ],
      }),
      makeCtx(),
    );
    expect(fields(errors)).toContain("steps.0.args.object");
  });

  it("accepts DB_* with known plural literal", () => {
    const errors = validateActionShape(
      makeAction({
        steps: [
          {
            kind: "command",
            ref: "DB_LIST",
            args: { object: "customers" },
            output: "list",
          },
        ],
      }),
      makeCtx(),
    );
    expect(errors).toHaveLength(0);
  });

  it("skips DB_* plural check when arg is a ref", () => {
    const errors = validateActionShape(
      makeAction({
        inputs: [{ name: "plural", type: "TEXT" }],
        steps: [
          {
            kind: "command",
            ref: "DB_LIST",
            args: { object: "ref.inputs.plural" },
            output: "list",
          },
        ],
      }),
      makeCtx(),
    );
    expect(errors).toHaveLength(0);
  });

  it("rejects duplicate step outputs", () => {
    const errors = validateActionShape(
      makeAction({
        steps: [
          { kind: "command", ref: "STR_UPPER", args: {}, output: "out" },
          { kind: "command", ref: "STR_UPPER", args: {}, output: "out" },
        ],
      }),
      makeCtx(),
    );
    expect(fields(errors)).toContain("steps.1.output");
  });

  it("rejects self-invocation", () => {
    const errors = validateActionShape(
      makeAction({
        steps: [
          { kind: "action", ref: "self_action", args: {}, output: "out" },
        ],
      }),
      makeCtx(),
    );
    expect(fields(errors)).toContain("steps.0.ref");
  });

  it("rejects route action used as a step", () => {
    const errors = validateActionShape(
      makeAction({
        steps: [{ kind: "action", ref: "publish", args: {}, output: "out" }],
      }),
      makeCtx({
        siblingActions: [makeSibling({ name: "publish", type: "route" })],
      }),
    );
    expect(fields(errors)).toContain("steps.0.ref");
  });

  it("accepts function action used as a step", () => {
    const errors = validateActionShape(
      makeAction({
        steps: [{ kind: "action", ref: "notify", args: {}, output: "out" }],
      }),
      makeCtx({
        siblingActions: [makeSibling({ name: "notify", type: "function" })],
      }),
    );
    expect(errors).toHaveLength(0);
  });
});

describe("validateActionShape — primitive type checks", () => {
  it("rejects a string literal for a NUMBER arg", () => {
    const errors = validateActionShape(
      makeAction({
        steps: [
          {
            kind: "command",
            ref: "DB_LIST",
            args: { object: "customers", limit: "10" },
            output: "list",
          },
        ],
      }),
      makeCtx(),
    );
    expect(fields(errors)).toContain("steps.0.args.limit");
  });

  it("accepts a numeric literal for a NUMBER arg", () => {
    const errors = validateActionShape(
      makeAction({
        steps: [
          {
            kind: "command",
            ref: "DB_LIST",
            args: { object: "customers", limit: 10 },
            output: "list",
          },
        ],
      }),
      makeCtx(),
    );
    expect(errors).toHaveLength(0);
  });

  it("rejects a NUMBER ref wired into a TEXT arg", () => {
    const errors = validateActionShape(
      makeAction({
        inputs: [{ name: "n", type: "NUMBER" }],
        steps: [
          {
            kind: "command",
            ref: "STR_UPPER",
            args: { value: "ref.inputs.n" },
            output: "out",
          },
        ],
      }),
      makeCtx(),
    );
    expect(fields(errors)).toContain("steps.0.args.value");
  });

  it("accepts a UUID ref wired into a TEXT arg (interchangeable)", () => {
    const errors = validateActionShape(
      makeAction({
        inputs: [{ name: "id", type: "UUID" }],
        steps: [
          {
            kind: "command",
            ref: "STR_UPPER",
            args: { value: "ref.inputs.id" },
            output: "out",
          },
        ],
      }),
      makeCtx(),
    );
    expect(errors).toHaveLength(0);
  });
});

describe("validateActionShape — multi-hop cycles", () => {
  it("rejects an action chain that loops back through siblings", () => {
    const errors = validateActionShape(
      makeAction({
        steps: [{ kind: "action", ref: "b", args: {}, output: "via_b" }],
      }),
      makeCtx({
        siblingActions: [
          {
            name: "b",
            type: "function",
            inputs: [],
            steps: [
              { kind: "action", ref: "self_action", args: {}, output: "back" },
            ],
          },
        ],
      }),
    );
    expect(fields(errors)).toContain("steps.0.ref");
  });

  it("does not flag a diamond as a cycle (A→B, A→C, B→D, C→D)", () => {
    const errors = validateActionShape(
      makeAction({
        steps: [
          { kind: "action", ref: "b", args: {}, output: "v_b" },
          { kind: "action", ref: "c", args: {}, output: "v_c" },
        ],
      }),
      makeCtx({
        siblingActions: [
          {
            name: "b",
            type: "function",
            inputs: [],
            steps: [{ kind: "action", ref: "d", args: {}, output: "vbd" }],
          },
          {
            name: "c",
            type: "function",
            inputs: [],
            steps: [{ kind: "action", ref: "d", args: {}, output: "vcd" }],
          },
          { name: "d", type: "function", inputs: [], steps: [] },
        ],
      }),
    );
    expect(errors).toHaveLength(0);
  });

  it("detects a cycle when the back-edge is inside a sibling's STEP_SEQUENCE branch", () => {
    // self → helper (top-level step)
    // helper has an IF_ELSE whose 'then' branch calls self_action → cycle
    // reachesBack must descend into the sibling's STEP_SEQUENCE args
    const errors = validateActionShape(
      makeAction({
        steps: [{ kind: "action", ref: "helper", args: {}, output: "r" }],
      }),
      makeCtx({
        commandsCatalog: [DB_LIST, STR_UPPER, IF_ELSE, BOOL_AND, IS_NULL],
        siblingActions: [
          {
            name: "helper",
            type: "function",
            inputs: [],
            steps: [
              {
                kind: "command",
                ref: "IF_ELSE",
                args: {
                  condition: [],
                  then: [
                    // the back-edge is inside a branch of a sibling
                    { kind: "action", ref: "self_action", args: {}, output: "back" },
                  ],
                  else: [],
                },
                output: "branch_result",
              },
            ],
          },
        ],
      }),
    );
    expect(fields(errors)).toContain("steps.0.ref");
  });
});

describe("validateActionShape — objectShape ref check", () => {
  it("accepts a ref of correct plural", () => {
    const errors = validateActionShape(
      makeAction({
        inputs: [{ name: "body", type: "object:customers" }],
        steps: [
          {
            kind: "command",
            ref: "DB_INSERT",
            args: { object: "customers", data: "ref.inputs.body" },
            output: "row",
          },
        ],
      }),
      makeCtxWithFields(),
    );
    expect(errors).toHaveLength(0);
  });

  it("rejects a ref that resolves to a non-OBJECT_OF type", () => {
    const errors = validateActionShape(
      makeAction({
        inputs: [{ name: "body", type: "TEXT" }],
        steps: [
          {
            kind: "command",
            ref: "DB_INSERT",
            args: { object: "customers", data: "ref.inputs.body" },
            output: "row",
          },
        ],
      }),
      makeCtxWithFields(),
    );
    expect(fields(errors)).toContain("steps.0.args.data");
  });

  it("accepts a literal object with valid field names", () => {
    const errors = validateActionShape(
      makeAction({
        inputs: [{ name: "new_email", type: "TEXT" }],
        steps: [
          {
            kind: "command",
            ref: "DB_UPDATE",
            args: {
              object: "customers",
              id: "ref.inputs.new_email",
              data: { email: "ref.inputs.new_email" },
            },
            output: "row",
          },
        ],
      }),
      makeCtxWithFields(),
    );
    expect(errors).toHaveLength(0);
  });

  it("rejects a literal object with a ref value of the wrong type", () => {
    const errors = validateActionShape(
      makeAction({
        inputs: [{ name: "amount", type: "NUMBER" }],
        steps: [
          {
            kind: "command",
            ref: "DB_UPDATE",
            args: {
              object: "customers",
              id: "some-id",
              data: { email: "ref.inputs.amount" },
            },
            output: "row",
          },
        ],
      }),
      makeCtxWithFields(),
    );
    expect(fields(errors)).toContain("steps.0.args.data.email");
  });

  it("rejects a literal value of the wrong JS type for the field", () => {
    const errors = validateActionShape(
      makeAction({
        steps: [
          {
            kind: "command",
            ref: "DB_UPDATE",
            args: {
              object: "customers",
              id: "some-id",
              data: { balance: "not-a-number" },
            },
            output: "row",
          },
        ],
      }),
      makeCtxWithFields(),
    );
    expect(fields(errors)).toContain("steps.0.args.data.balance");
  });

  it("accepts null for a nullable field without error", () => {
    const errors = validateActionShape(
      makeAction({
        steps: [
          {
            kind: "command",
            ref: "DB_UPDATE",
            args: {
              object: "customers",
              id: "some-id",
              data: { balance: null },
            },
            output: "row",
          },
        ],
      }),
      makeCtxWithFields(),
    );
    expect(errors).toHaveLength(0);
  });

  it("accepts a literal object mixing a ref and a literal value", () => {
    const errors = validateActionShape(
      makeAction({
        inputs: [{ name: "new_email", type: "TEXT" }],
        steps: [
          {
            kind: "command",
            ref: "DB_UPDATE",
            args: {
              object: "customers",
              id: "some-id",
              data: { email: "ref.inputs.new_email", balance: 100 },
            },
            output: "row",
          },
        ],
      }),
      makeCtxWithFields(),
    );
    expect(errors).toHaveLength(0);
  });
});

describe("validateActionShape — kind=action arg compat (PR3)", () => {
  it("rejects an unknown input name", () => {
    const errors = validateActionShape(
      makeAction({
        steps: [
          {
            kind: "action",
            ref: "notify",
            args: { wrong: "x" },
            output: "out",
          },
        ],
      }),
      makeCtx({
        siblingActions: [
          {
            name: "notify",
            type: "function",
            inputs: [{ name: "to", type: "TEXT" }],
            steps: [],
          },
        ],
      }),
    );
    expect(fields(errors)).toContain("steps.0.args.wrong");
  });

  it("rejects a missing required input", () => {
    const errors = validateActionShape(
      makeAction({
        steps: [
          { kind: "action", ref: "notify", args: {}, output: "out" },
        ],
      }),
      makeCtx({
        siblingActions: [
          {
            name: "notify",
            type: "function",
            inputs: [{ name: "to", type: "TEXT" }],
            steps: [],
          },
        ],
      }),
    );
    expect(fields(errors)).toContain("steps.0.args");
  });

  it("accepts a step.kind=action call that satisfies all inputs", () => {
    const errors = validateActionShape(
      makeAction({
        steps: [
          {
            kind: "action",
            ref: "notify",
            args: { to: "x" },
            output: "out",
          },
        ],
      }),
      makeCtx({
        siblingActions: [
          {
            name: "notify",
            type: "function",
            inputs: [{ name: "to", type: "TEXT" }],
            steps: [],
          },
        ],
      }),
    );
    expect(errors).toHaveLength(0);
  });
});

describe("validateActionShape — refs in args", () => {
  it("rejects ref.inputs.<X> with no matching input", () => {
    const errors = validateActionShape(
      makeAction({
        steps: [
          {
            kind: "command",
            ref: "STR_UPPER",
            args: { value: "ref.inputs.missing" },
            output: "out",
          },
        ],
      }),
      makeCtx(),
    );
    expect(fields(errors)).toContain("steps.0.args");
  });

  it("accepts ref.inputs.<X> when input exists", () => {
    const errors = validateActionShape(
      makeAction({
        inputs: [{ name: "name", type: "TEXT" }],
        steps: [
          {
            kind: "command",
            ref: "STR_UPPER",
            args: { value: "ref.inputs.name" },
            output: "out",
          },
        ],
      }),
      makeCtx(),
    );
    expect(errors).toHaveLength(0);
  });

  it("rejects ref.outputs.<X> when no earlier step produces X", () => {
    const errors = validateActionShape(
      makeAction({
        steps: [
          {
            kind: "command",
            ref: "STR_UPPER",
            args: { value: "ref.outputs.later" },
            output: "first",
          },
          {
            kind: "command",
            ref: "STR_UPPER",
            args: {},
            output: "later",
          },
        ],
      }),
      makeCtx(),
    );
    expect(fields(errors)).toContain("steps.0.args");
  });

  it("accepts ref.outputs.<X> when an earlier step produces X", () => {
    const errors = validateActionShape(
      makeAction({
        steps: [
          { kind: "command", ref: "STR_UPPER", args: {}, output: "first" },
          {
            kind: "command",
            ref: "STR_UPPER",
            args: { value: "ref.outputs.first" },
            output: "second",
          },
        ],
      }),
      makeCtx(),
    );
    expect(errors).toHaveLength(0);
  });

  it("walks nested refs inside args (object, array)", () => {
    const errors = validateActionShape(
      makeAction({
        steps: [
          {
            kind: "command",
            ref: "DB_LIST",
            args: {
              object: "customers",
              where: { id: "ref.inputs.missing", tags: ["ref.inputs.also_missing"] },
            },
            output: "list",
          },
        ],
      }),
      makeCtx(),
    );
    const argErrors = fields(errors).filter((f) => f === "steps.0.args");
    expect(argErrors.length).toBeGreaterThanOrEqual(2);
  });
});

describe("validateActionShape — where (operators)", () => {
  const DB_LIST_WITH_WHERE: CommandCatalogItemDto = {
    name: "DB_LIST",
    args: [
      { name: "object", type: "OBJECT_TYPE", required: true },
      { name: "where", type: "WHERE", required: false },
    ],
    returns: { type: "LIST_OF", parameterizedBy: "object" },
  };

  function ctx() {
    return makeCtxWithFields({ commandsCatalog: [DB_LIST_WITH_WHERE] });
  }

  it("accepts a valid operator on a TEXT field", () => {
    const errors = validateActionShape(
      makeAction({
        steps: [
          {
            kind: "command",
            ref: "DB_LIST",
            args: {
              object: "customers",
              where: { email: { eq: "x@y.com" } },
            },
            output: "rows",
          },
        ],
      }),
      ctx(),
    );
    expect(errors).toEqual([]);
  });

  it("rejects shorthand (literal value without operator object)", () => {
    const errors = validateActionShape(
      makeAction({
        steps: [
          {
            kind: "command",
            ref: "DB_LIST",
            args: {
              object: "customers",
              where: { email: "x@y.com" },
            },
            output: "rows",
          },
        ],
      }),
      ctx(),
    );
    const fieldPaths = fields(errors);
    expect(fieldPaths).toContain("steps.0.args.where.email");
  });

  it("rejects unknown field name", () => {
    const errors = validateActionShape(
      makeAction({
        steps: [
          {
            kind: "command",
            ref: "DB_LIST",
            args: {
              object: "customers",
              where: { phone: { eq: "x" } },
            },
            output: "rows",
          },
        ],
      }),
      ctx(),
    );
    expect(fields(errors)).toContain("steps.0.args.where.phone");
  });

  it("rejects an operator that is not allowed for the field type", () => {
    const errors = validateActionShape(
      makeAction({
        steps: [
          {
            kind: "command",
            ref: "DB_LIST",
            args: {
              object: "customers",
              where: { email: { gte: "x" } }, // gte not on TEXT
            },
            output: "rows",
          },
        ],
      }),
      ctx(),
    );
    expect(fields(errors)).toContain("steps.0.args.where.email.gte");
  });

  it("accepts NUMBER range on a NUMBER field", () => {
    const errors = validateActionShape(
      makeAction({
        steps: [
          {
            kind: "command",
            ref: "DB_LIST",
            args: {
              object: "customers",
              where: { balance: { gte: 100, lt: 1000 } },
            },
            output: "rows",
          },
        ],
      }),
      ctx(),
    );
    expect(errors).toEqual([]);
  });

  it("rejects literal type mismatch (string on a NUMBER field)", () => {
    const errors = validateActionShape(
      makeAction({
        steps: [
          {
            kind: "command",
            ref: "DB_LIST",
            args: {
              object: "customers",
              where: { balance: { gte: "100" } },
            },
            output: "rows",
          },
        ],
      }),
      ctx(),
    );
    expect(fields(errors)).toContain("steps.0.args.where.balance.gte");
  });

  it("accepts is_null with boolean", () => {
    const errors = validateActionShape(
      makeAction({
        steps: [
          {
            kind: "command",
            ref: "DB_LIST",
            args: {
              object: "customers",
              where: { internal_note: { is_null: true } },
            },
            output: "rows",
          },
        ],
      }),
      ctx(),
    );
    expect(errors).toEqual([]);
  });

  it("rejects is_null with non-boolean", () => {
    const errors = validateActionShape(
      makeAction({
        steps: [
          {
            kind: "command",
            ref: "DB_LIST",
            args: {
              object: "customers",
              where: { internal_note: { is_null: "yes" } },
            },
            output: "rows",
          },
        ],
      }),
      ctx(),
    );
    expect(fields(errors)).toContain(
      "steps.0.args.where.internal_note.is_null",
    );
  });

  it("validates `in` as a list of the field's type", () => {
    const ok = validateActionShape(
      makeAction({
        steps: [
          {
            kind: "command",
            ref: "DB_LIST",
            args: {
              object: "customers",
              where: { email: { in: ["a@x.com", "b@x.com"] } },
            },
            output: "rows",
          },
        ],
      }),
      ctx(),
    );
    expect(ok).toEqual([]);

    const bad = validateActionShape(
      makeAction({
        steps: [
          {
            kind: "command",
            ref: "DB_LIST",
            args: {
              object: "customers",
              where: { balance: { in: ["100", "200"] } }, // strings on NUMBER
            },
            output: "rows",
          },
        ],
      }),
      ctx(),
    );
    const badFields = fields(bad);
    expect(badFields.some((f) => f.startsWith("steps.0.args.where.balance.in")))
      .toBe(true);
  });

  it("pins ref types inside operator values", () => {
    const action: ValidatableAction = makeAction({
      inputs: [{ name: "min", type: "NUMBER" }],
      steps: [
        {
          kind: "command",
          ref: "DB_LIST",
          args: {
            object: "customers",
            where: { balance: { gte: "ref.inputs.min" } },
          },
          output: "rows",
        },
      ],
    });
    expect(validateActionShape(action, ctx())).toEqual([]);

    const bad = validateActionShape(
      makeAction({
        inputs: [{ name: "min", type: "TEXT" }],
        steps: [
          {
            kind: "command",
            ref: "DB_LIST",
            args: {
              object: "customers",
              where: { balance: { gte: "ref.inputs.min" } },
            },
            output: "rows",
          },
        ],
      }),
      ctx(),
    );
    expect(fields(bad)).toContain("steps.0.args.where.balance.gte");
  });
});

describe("validateActionShape — orderBy", () => {
  const DB_LIST_WITH_ORDER: CommandCatalogItemDto = {
    name: "DB_LIST",
    args: [
      { name: "object", type: "OBJECT_TYPE", required: true },
      { name: "orderBy", type: "ORDER_BY", required: false },
    ],
    returns: { type: "LIST_OF", parameterizedBy: "object" },
  };

  function ctx() {
    return makeCtxWithFields({ commandsCatalog: [DB_LIST_WITH_ORDER] });
  }

  it("accepts a known field with valid direction", () => {
    const errors = validateActionShape(
      makeAction({
        steps: [
          {
            kind: "command",
            ref: "DB_LIST",
            args: {
              object: "customers",
              orderBy: [{ field: "email", direction: "asc" }],
            },
            output: "rows",
          },
        ],
      }),
      ctx(),
    );
    expect(errors).toEqual([]);
  });

  it("rejects unknown field", () => {
    const errors = validateActionShape(
      makeAction({
        steps: [
          {
            kind: "command",
            ref: "DB_LIST",
            args: {
              object: "customers",
              orderBy: [{ field: "phone", direction: "asc" }],
            },
            output: "rows",
          },
        ],
      }),
      ctx(),
    );
    expect(fields(errors)).toContain("steps.0.args.orderBy.0.field");
  });

  it("rejects invalid direction", () => {
    const errors = validateActionShape(
      makeAction({
        steps: [
          {
            kind: "command",
            ref: "DB_LIST",
            args: {
              object: "customers",
              orderBy: [{ field: "email", direction: "sideways" }],
            },
            output: "rows",
          },
        ],
      }),
      ctx(),
    );
    expect(fields(errors)).toContain("steps.0.args.orderBy.0.direction");
  });

  it("rejects non-array value", () => {
    const errors = validateActionShape(
      makeAction({
        steps: [
          {
            kind: "command",
            ref: "DB_LIST",
            args: {
              object: "customers",
              orderBy: { field: "email" },
            },
            output: "rows",
          },
        ],
      }),
      ctx(),
    );
    expect(fields(errors)).toContain("steps.0.args.orderBy");
  });
});

// ─── IF_ELSE / STEP_SEQUENCE branch validation ───────────────────────────────

function ctxWithIfElse(
  overrides: Partial<ValidationContext> = {},
): ValidationContext {
  return makeCtx({
    commandsCatalog: [STR_UPPER, IF_ELSE, BOOL_AND, IS_NULL],
    ...overrides,
  });
}

describe("validateActionShape — IF_ELSE branch validation", () => {
  it("accepts a ref to a parent-scope output inside condition", () => {
    // parent step produces 'name', condition branch can read it
    const errors = validateActionShape(
      makeAction({
        steps: [
          {
            kind: "command",
            ref: "STR_UPPER",
            args: { value: "hello" },
            output: "name",
          },
          {
            kind: "command",
            ref: "IF_ELSE",
            args: {
              condition: [
                {
                  kind: "command",
                  ref: "STR_UPPER",
                  args: { value: "ref.outputs.name" },
                  output: "cond_out",
                },
              ],
              then: [],
              else: [],
            },
            output: "result",
          },
        ],
      }),
      ctxWithIfElse(),
    );
    expect(errors).toHaveLength(0);
  });

  it("rejects a ref to an output that does not exist in the parent scope", () => {
    const errors = validateActionShape(
      makeAction({
        steps: [
          {
            kind: "command",
            ref: "IF_ELSE",
            args: {
              condition: [
                {
                  kind: "command",
                  ref: "STR_UPPER",
                  args: { value: "ref.outputs.ghost" }, // 'ghost' never defined
                  output: "cond_out",
                },
              ],
              then: [],
              else: [],
            },
            output: "result",
          },
        ],
      }),
      ctxWithIfElse(),
    );
    expect(fields(errors)).toContain("steps.0.args.condition.0.args");
  });

  it("does NOT flag a ref inside 'then' that points to an output from 'condition'", () => {
    // condition and then are sibling branches — outputs from condition are
    // NOT in scope inside then. But the ref checker must not produce a
    // false-positive for refs inside then to parent-scope outputs.
    const errors = validateActionShape(
      makeAction({
        steps: [
          {
            kind: "command",
            ref: "STR_UPPER",
            args: { value: "hello" },
            output: "parent_out",
          },
          {
            kind: "command",
            ref: "IF_ELSE",
            args: {
              condition: [
                {
                  kind: "command",
                  ref: "STR_UPPER",
                  args: { value: "ref.outputs.parent_out" },
                  output: "cond_inner",
                },
              ],
              // then reads parent_out (valid) but NOT cond_inner (not in scope)
              then: [
                {
                  kind: "command",
                  ref: "STR_UPPER",
                  args: { value: "ref.outputs.parent_out" },
                  output: "then_out",
                },
              ],
              else: [],
            },
            output: "result",
          },
        ],
      }),
      ctxWithIfElse(),
    );
    expect(errors).toHaveLength(0);
  });

  it("rejects a ref inside 'then' that points to an output produced inside 'condition'", () => {
    // cond_inner is scoped to the condition branch — not visible in then
    const errors = validateActionShape(
      makeAction({
        steps: [
          {
            kind: "command",
            ref: "IF_ELSE",
            args: {
              condition: [
                {
                  kind: "command",
                  ref: "STR_UPPER",
                  args: { value: "hello" },
                  output: "cond_inner",
                },
              ],
              then: [
                {
                  kind: "command",
                  ref: "STR_UPPER",
                  args: { value: "ref.outputs.cond_inner" }, // not in scope
                  output: "then_out",
                },
              ],
              else: [],
            },
            output: "result",
          },
        ],
      }),
      ctxWithIfElse(),
    );
    expect(fields(errors)).toContain("steps.0.args.then.0.args");
  });

  it("rejects an unknown command inside a branch", () => {
    const errors = validateActionShape(
      makeAction({
        steps: [
          {
            kind: "command",
            ref: "IF_ELSE",
            args: {
              condition: [
                {
                  kind: "command",
                  ref: "DOES_NOT_EXIST",
                  args: {},
                  output: "x",
                },
              ],
              then: [],
              else: [],
            },
            output: "result",
          },
        ],
      }),
      ctxWithIfElse(),
    );
    expect(fields(errors)).toContain("steps.0.args.condition.0.ref");
  });

  it("accepts a ref to an output produced within the same branch (intra-branch ref)", () => {
    // This is the exact scenario that buildArgsWithoutSequences fixes:
    // before the fix, collectRefs on the parent IF_ELSE step would descend
    // into the condition array, find 'ref.outputs.cond_a', and flag it as
    // unresolvable because cond_a is not in the parent stepOutputs.
    const errors = validateActionShape(
      makeAction({
        steps: [
          {
            kind: "command",
            ref: "IF_ELSE",
            args: {
              condition: [
                {
                  kind: "command",
                  ref: "STR_UPPER",
                  args: { value: "hello" },
                  output: "cond_a",
                },
                {
                  kind: "command",
                  ref: "STR_UPPER",
                  args: { value: "ref.outputs.cond_a" }, // valid: cond_a is in scope here
                  output: "cond_b",
                },
              ],
              then: [],
              else: [],
            },
            output: "result",
          },
        ],
      }),
      ctxWithIfElse(),
    );
    expect(errors).toHaveLength(0);
  });

  it("rejects duplicate output names within a branch", () => {
    const errors = validateActionShape(
      makeAction({
        steps: [
          {
            kind: "command",
            ref: "IF_ELSE",
            args: {
              condition: [],
              then: [
                {
                  kind: "command",
                  ref: "STR_UPPER",
                  args: { value: "a" },
                  output: "dup",
                },
                {
                  kind: "command",
                  ref: "STR_UPPER",
                  args: { value: "b" },
                  output: "dup", // duplicate within the branch
                },
              ],
              else: [],
            },
            output: "result",
          },
        ],
      }),
      ctxWithIfElse(),
    );
    expect(fields(errors)).toContain("steps.0.args.then.1.output");
  });

  it("detects a cycle to an action invoked inside a branch", () => {
    // sibling 'helper' calls back to 'self_action' — placing it inside a branch
    // should still be caught by findCyclicTargets
    const cyclic = makeSibling({
      name: "helper",
      type: "function",
      steps: [
        {
          kind: "action",
          ref: "self_action", // loops back
          args: {},
          output: "r",
        },
      ],
    });
    const errors = validateActionShape(
      makeAction({
        steps: [
          {
            kind: "command",
            ref: "IF_ELSE",
            args: {
              condition: [],
              then: [
                {
                  kind: "action",
                  ref: "helper", // inside a branch
                  args: {},
                  output: "branch_out",
                },
              ],
              else: [],
            },
            output: "result",
          },
        ],
      }),
      ctxWithIfElse({ siblingActions: [cyclic] }),
    );
    expect(fields(errors)).toContain("steps.0.args.then.0.ref");
  });
});

describe("validateActionShape — DB_FIND_ONE unique enforcement", () => {
  const DB_FIND_ONE_CATALOG: CommandCatalogItemDto = {
    name: "DB_FIND_ONE",
    args: [
      { name: "object", type: "OBJECT_TYPE", required: true },
      { name: "where", type: "WHERE", required: true },
    ],
    returns: {
      type: "NULLABLE",
      inner: { type: "OBJECT_OF", parameterizedBy: "object" },
    },
  };

  function ctx() {
    return makeCtxWithFields({ commandsCatalog: [DB_FIND_ONE_CATALOG] });
  }

  it("accepts where on a unique field", () => {
    const errors = validateActionShape(
      makeAction({
        steps: [
          {
            kind: "command",
            ref: "DB_FIND_ONE",
            args: {
              object: "customers",
              where: { email: { eq: "alice@example.com" } },
            },
            output: "customer",
          },
        ],
      }),
      ctx(),
    );
    expect(errors).toEqual([]);
  });

  it("rejects where on a non-unique field", () => {
    const errors = validateActionShape(
      makeAction({
        steps: [
          {
            kind: "command",
            ref: "DB_FIND_ONE",
            args: {
              object: "customers",
              where: { balance: { eq: 100 } },
            },
            output: "customer",
          },
        ],
      }),
      ctx(),
    );
    expect(fields(errors)).toContain("steps.0.args.where.balance");
  });

  it("does not enforce uniqueness for DB_FIND_FIRST", () => {
    const DB_FIND_FIRST_CATALOG: CommandCatalogItemDto = {
      name: "DB_FIND_FIRST",
      args: [
        { name: "object", type: "OBJECT_TYPE", required: true },
        { name: "where", type: "WHERE", required: false },
      ],
      returns: {
        type: "NULLABLE",
        inner: { type: "OBJECT_OF", parameterizedBy: "object" },
      },
    };
    const errors = validateActionShape(
      makeAction({
        steps: [
          {
            kind: "command",
            ref: "DB_FIND_FIRST",
            args: {
              object: "customers",
              where: { balance: { eq: 100 } },
            },
            output: "customer",
          },
        ],
      }),
      makeCtxWithFields({ commandsCatalog: [DB_FIND_FIRST_CATALOG] }),
    );
    expect(errors).toEqual([]);
  });
});
