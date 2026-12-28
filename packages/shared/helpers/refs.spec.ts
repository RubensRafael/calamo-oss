import { collectRefs, parseRefString } from "./refs";

describe("parseRefString", () => {
  it("parses input refs", () => {
    expect(parseRefString("ref.inputs.foo")).toEqual({
      kind: "input",
      name: "foo",
      path: [],
    });
  });

  it("parses output refs and surfaces the tail in `path`", () => {
    expect(parseRefString("ref.outputs.list.0.email")).toEqual({
      kind: "output",
      name: "list",
      path: ["0", "email"],
    });
  });

  it("parses token refs", () => {
    expect(parseRefString("ref.token.metadata")).toEqual({
      kind: "token",
      name: "metadata",
      path: [],
    });
  });

  it("parses token refs with nested path", () => {
    expect(parseRefString("ref.token.metadata.userId")).toEqual({
      kind: "token",
      name: "metadata",
      path: ["userId"],
    });
  });

  it("parses deeply nested token refs", () => {
    expect(parseRefString("ref.token.metadata.address.city")).toEqual({
      kind: "token",
      name: "metadata",
      path: ["address", "city"],
    });
  });

  it("returns null for non-ref strings and non-strings", () => {
    expect(parseRefString("hello")).toBeNull();
    expect(parseRefString(42)).toBeNull();
    expect(parseRefString(null)).toBeNull();
  });

  it("returns null for ref.token. with no name", () => {
    expect(parseRefString("ref.token.")).toBeNull();
  });
});

describe("collectRefs — path tracking", () => {
  it("returns root path for a direct ref string", () => {
    expect(collectRefs("ref.inputs.x")).toEqual([
      { ref: { kind: "input", name: "x", path: [] }, path: [] },
    ]);
  });

  it("tracks object key paths", () => {
    expect(collectRefs({ a: { b: "ref.inputs.x" } })).toEqual([
      { ref: { kind: "input", name: "x", path: [] }, path: ["a", "b"] },
    ]);
  });

  it("tracks array index paths", () => {
    expect(collectRefs({ tags: ["ref.inputs.first", "ref.inputs.second"] })).toEqual(
      [
        { ref: { kind: "input", name: "first", path: [] }, path: ["tags", "0"] },
        { ref: { kind: "input", name: "second", path: [] }, path: ["tags", "1"] },
      ],
    );
  });

  it("returns empty array when no refs are present", () => {
    expect(collectRefs({ a: 1, b: "literal" })).toEqual([]);
  });
});
