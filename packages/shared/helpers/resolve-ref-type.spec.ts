import {
  isReturnTypeCompatible,
  resolveRefType,
} from "./resolve-ref-type";
import type { CommandCatalogItemDto } from "../dtos/response/command.dto";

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

const ctx = {
  commandsCatalog: [DB_LIST, DB_GET, STR_UPPER],
  siblingActions: new Map(),
  objectFields: new Map(),
};

describe("resolveRefType — input refs", () => {
  it("resolves primitive input types directly", () => {
    const action = {
      name: "x",
      inputs: [
        { name: "limit", type: "NUMBER" as const },
        { name: "id", type: "UUID" as const },
        { name: "name", type: "TEXT" as const },
        { name: "active", type: "BOOLEAN" as const },
      ],
      steps: [],
    };
    expect(resolveRefType("ref.inputs.limit", action, ctx).type).toBe("NUMBER");
    expect(resolveRefType("ref.inputs.id", action, ctx).type).toBe("UUID");
    expect(resolveRefType("ref.inputs.name", action, ctx).type).toBe("TEXT");
    expect(resolveRefType("ref.inputs.active", action, ctx).type).toBe(
      "BOOLEAN",
    );
  });

  it("resolves object-shaped inputs to OBJECT_OF with the plural pinned", () => {
    const action = {
      name: "x",
      inputs: [{ name: "body", type: "object:customers" as const }],
      steps: [],
    };
    const rt = resolveRefType("ref.inputs.body", action, ctx);
    expect(rt).toEqual({
      type: "OBJECT_OF",
      parameterizedBy: "",
      resolved: { plural: "customers" },
    });
  });

  it("returns UNKNOWN for an unknown input", () => {
    expect(
      resolveRefType("ref.inputs.bogus", { name: "x", inputs: [], steps: [] }, ctx)
        .type,
    ).toBe("UNKNOWN");
  });
});

describe("resolveRefType — output refs", () => {
  it("resolves a primitive command-step output", () => {
    const action = {
      name: "x",
      inputs: [],
      steps: [
        {
          kind: "command" as const,
          ref: "STR_UPPER",
          args: { value: "hi" },
          output: "shout",
        },
      ],
    };
    expect(resolveRefType("ref.outputs.shout", action, ctx).type).toBe("TEXT");
  });

  it("pins the plural for parameterized command output (literal arg)", () => {
    const action = {
      name: "x",
      inputs: [],
      steps: [
        {
          kind: "command" as const,
          ref: "DB_LIST",
          args: { object: "customers" },
          output: "list",
        },
      ],
    };
    expect(resolveRefType("ref.outputs.list", action, ctx)).toEqual({
      type: "LIST_OF",
      parameterizedBy: "object",
      resolved: { plural: "customers" },
    });
  });

  it("returns UNRESOLVED when the parameterizing arg is itself a ref", () => {
    const action = {
      name: "x",
      inputs: [{ name: "plural", type: "TEXT" as const }],
      steps: [
        {
          kind: "command" as const,
          ref: "DB_LIST",
          args: { object: "ref.inputs.plural" },
          output: "list",
        },
      ],
    };
    expect(resolveRefType("ref.outputs.list", action, ctx).type).toBe(
      "UNRESOLVED",
    );
  });
});

describe("resolveRefType — path tail navigation", () => {
  it("indexes LIST_OF resolved into the OBJECT_OF element", () => {
    const action = {
      name: "x",
      inputs: [],
      steps: [
        {
          kind: "command" as const,
          ref: "DB_LIST",
          args: { object: "customers" },
          output: "list",
        },
      ],
    };
    expect(resolveRefType("ref.outputs.list.0", action, ctx)).toEqual({
      type: "OBJECT_OF",
      parameterizedBy: "object",
      resolved: { plural: "customers" },
    });
  });

  it("collapses to UNRESOLVED on OBJECT_OF without an objectFields map", () => {
    const action = {
      name: "x",
      inputs: [],
      steps: [
        {
          kind: "command" as const,
          ref: "DB_GET_ONE_BY_ID",
          args: { object: "customers", id: "abc" },
          output: "row",
        },
      ],
    };
    expect(resolveRefType("ref.outputs.row.email", action, ctx).type).toBe(
      "UNRESOLVED",
    );
  });

  it("resolves a field on OBJECT_OF when objectFields are provided", () => {
    const action = {
      name: "x",
      inputs: [],
      steps: [
        {
          kind: "command" as const,
          ref: "DB_GET_ONE_BY_ID",
          args: { object: "customers", id: "abc" },
          output: "row",
        },
      ],
    };
    const rt = resolveRefType("ref.outputs.row.email", action, {
      ...ctx,
      objectFields: new Map([
        [
          "customers",
          [
            {
              name: "email",
              type: "TEXT" as const,
              isCreatable: true,
              isUpdatable: true,
              isRequired: true,
              isNullable: false,
              isUnique: false,
              relatesTo: null,
              enumValues: [],
            },
          ],
        ],
      ]),
    });
    expect(rt.type).toBe("TEXT");
  });
});

describe("resolveRefType — sibling-action recursion and cycles", () => {
  it("recurses into a sibling action's last-step return type", () => {
    const sibling = {
      name: "wrap",
      inputs: [],
      steps: [
        {
          kind: "command" as const,
          ref: "STR_UPPER",
          args: { value: "hi" },
          output: "out",
        },
      ],
    };
    const action = {
      name: "outer",
      inputs: [],
      steps: [
        {
          kind: "action" as const,
          ref: "wrap",
          args: {},
          output: "wrapped",
        },
      ],
    };
    const rt = resolveRefType("ref.outputs.wrapped", action, {
      ...ctx,
      siblingActions: new Map([["wrap", sibling]]),
    });
    expect(rt.type).toBe("TEXT");
  });

  it("returns UNRESOLVED on a cyclic action chain instead of recursing forever", () => {
    const a = {
      name: "a",
      inputs: [],
      steps: [
        {
          kind: "action" as const,
          ref: "b",
          args: {},
          output: "via_b",
        },
      ],
    };
    const b = {
      name: "b",
      inputs: [],
      steps: [
        {
          kind: "action" as const,
          ref: "a",
          args: {},
          output: "via_a",
        },
      ],
    };
    const rt = resolveRefType("ref.outputs.via_b", a, {
      ...ctx,
      siblingActions: new Map([["b", b]]),
    });
    expect(rt.type).toBe("UNRESOLVED");
  });
});

describe("isReturnTypeCompatible", () => {
  it("treats UUID and TEXT as interchangeable", () => {
    expect(isReturnTypeCompatible("TEXT", { type: "UUID" })).toBe(true);
    expect(isReturnTypeCompatible("UUID", { type: "TEXT" })).toBe(true);
  });

  it("rejects NUMBER vs TEXT mismatches", () => {
    expect(isReturnTypeCompatible("NUMBER", { type: "TEXT" })).toBe(false);
    expect(isReturnTypeCompatible("TEXT", { type: "NUMBER" })).toBe(false);
  });

  it("rejects BOOLEAN vs primitives", () => {
    expect(isReturnTypeCompatible("BOOLEAN", { type: "TEXT" })).toBe(false);
    expect(isReturnTypeCompatible("BOOLEAN", { type: "NUMBER" })).toBe(false);
  });

  it("treats UNKNOWN and UNRESOLVED as universally compatible", () => {
    expect(isReturnTypeCompatible("NUMBER", { type: "UNKNOWN" })).toBe(true);
    expect(isReturnTypeCompatible("BOOLEAN", { type: "UNRESOLVED" })).toBe(
      true,
    );
  });

  it("looks through NULLABLE to compare inner type", () => {
    expect(
      isReturnTypeCompatible("TEXT", {
        type: "NULLABLE",
        inner: { type: "TEXT" },
      }),
    ).toBe(true);
    expect(
      isReturnTypeCompatible("NUMBER", {
        type: "NULLABLE",
        inner: { type: "TEXT" },
      }),
    ).toBe(false);
  });

  it("OBJECT_OF accepts OBJECT_OF, rejects LIST_OF and primitives", () => {
    expect(
      isReturnTypeCompatible("OBJECT_OF", {
        type: "OBJECT_OF",
        parameterizedBy: "x",
      }),
    ).toBe(true);
    expect(
      isReturnTypeCompatible("OBJECT_OF", {
        type: "LIST_OF",
        parameterizedBy: "x",
      }),
    ).toBe(false);
    expect(isReturnTypeCompatible("OBJECT_OF", { type: "TEXT" })).toBe(false);
  });

  it("ANY is compatible with every return type", () => {
    expect(isReturnTypeCompatible("ANY", { type: "TEXT" })).toBe(true);
    expect(isReturnTypeCompatible("ANY", { type: "NUMBER" })).toBe(true);
    expect(isReturnTypeCompatible("ANY", { type: "BOOLEAN" })).toBe(true);
    expect(
      isReturnTypeCompatible("ANY", { type: "LIST_OF", parameterizedBy: "x" }),
    ).toBe(true);
    expect(
      isReturnTypeCompatible("ANY", { type: "OBJECT_OF", parameterizedBy: "x" }),
    ).toBe(true);
  });

  it("LIST_OF_ANY accepts LIST_OF but rejects primitives and OBJECT_OF", () => {
    expect(
      isReturnTypeCompatible("LIST_OF_ANY", {
        type: "LIST_OF",
        parameterizedBy: "x",
      }),
    ).toBe(true);
    expect(isReturnTypeCompatible("LIST_OF_ANY", { type: "TEXT" })).toBe(false);
    expect(isReturnTypeCompatible("LIST_OF_ANY", { type: "BOOLEAN" })).toBe(
      false,
    );
    expect(
      isReturnTypeCompatible("LIST_OF_ANY", {
        type: "OBJECT_OF",
        parameterizedBy: "x",
      }),
    ).toBe(false);
  });

  it("STEP_SEQUENCE is compatible with every return type", () => {
    expect(isReturnTypeCompatible("STEP_SEQUENCE", { type: "TEXT" })).toBe(true);
    expect(isReturnTypeCompatible("STEP_SEQUENCE", { type: "BOOLEAN" })).toBe(
      true,
    );
    expect(
      isReturnTypeCompatible("STEP_SEQUENCE", {
        type: "LIST_OF",
        parameterizedBy: "x",
      }),
    ).toBe(true);
  });
});
