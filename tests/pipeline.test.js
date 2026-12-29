import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  defaultPipeline,
  applyStep,
  runPipeline,
  textStats,
  detectEol,
} from "../src/pipeline.js";

describe("textStats", () => {
  it("counts lines and unicode characters", () => {
    assert.deepEqual(textStats(""), { lines: 0, chars: 0 });
    assert.deepEqual(textStats("a\nb"), { lines: 2, chars: 3 });
    assert.equal(textStats("文本").chars, 2);
  });
});

describe("pipeline steps", () => {
  it("deduplicates while preserving order", () => {
    const out = applyStep("b\na\nb\nc\na", { type: "dedupe", params: { caseSensitive: true } });
    assert.equal(out, "b\na\nc");
  });

  it("can dedupe case-insensitively", () => {
    const out = applyStep("Apple\napple\nBanana", { type: "dedupe", params: { caseSensitive: false } });
    assert.equal(out, "Apple\nBanana");
  });

  it("removes empty and whitespace-only lines", () => {
    const out = applyStep("a\n\n  \nb\n", { type: "removeEmpty", params: {} });
    assert.equal(out, "a\nb\n");
  });

  it("trims each line", () => {
    const out = applyStep("  a \n\tb\t", { type: "trim", params: {} });
    assert.equal(out, "a\nb");
  });

  it("sorts A-Z, Z-A, and by length", () => {
    assert.equal(applyStep("b\na\nc", { type: "sort", params: { mode: "az" } }), "a\nb\nc");
    assert.equal(applyStep("b\na\nc", { type: "sort", params: { mode: "za" } }), "c\nb\na");
    assert.equal(applyStep("aa\nb\nccc", { type: "sort", params: { mode: "length-asc" } }), "b\naa\nccc");
    assert.equal(applyStep("aa\nb\nccc", { type: "sort", params: { mode: "length-desc" } }), "ccc\naa\nb");
  });

  it("normalizes line endings", () => {
    assert.equal(applyStep("a\r\nb\rc", { type: "normalizeEol", params: { eol: "lf" } }), "a\nb\nc");
    assert.equal(applyStep("a\nb", { type: "normalizeEol", params: { eol: "crlf" } }), "a\r\nb");
    assert.equal(detectEol("a\r\nb\r\n"), "\r\n");
  });

  it("runs regex replace with flags", () => {
    const out = applyStep("Foo foo FOO", {
      type: "regexReplace",
      params: { pattern: "foo", replacement: "bar", flags: "gi" },
    });
    assert.equal(out, "bar bar bar");
  });

  it("extracts matching lines and groups", () => {
    const lines = applyStep("id=1\nname=x\nid=2", {
      type: "regexExtract",
      params: { pattern: "^id=", flags: "", mode: "lines" },
    });
    assert.equal(lines, "id=1\nid=2");

    const groups = applyStep("id=1\nname=x\nid=2", {
      type: "regexExtract",
      params: { pattern: "id=(\\d+)", flags: "", mode: "groups" },
    });
    assert.equal(groups, "1\n2");
  });

  it("adds prefix, suffix, and line numbers", () => {
    const out = applyStep("a\nb", {
      type: "affix",
      params: { prefix: "[", suffix: "]", lineNumbers: true, numberFormat: "{n}. " },
    });
    assert.equal(out, "[1. a]\n[2. b]");
  });

  it("throws on invalid regex", () => {
    assert.throws(
      () => applyStep("x", { type: "regexReplace", params: { pattern: "(", replacement: "", flags: "g" } }),
      /INVALID_REGEX/,
    );
  });
});

describe("runPipeline", () => {
  it("skips disabled steps and reports stats", () => {
    const steps = defaultPipeline();
    const input = "  banana\napple\nbanana\n\n  cherry\napple\n";
    const result = runPipeline(input, steps);
    assert.equal(result.ok, true);
    assert.equal(result.output, "banana\napple\ncherry\n");
    assert.ok(result.before.lines > result.after.lines);
  });

  it("returns error info without throwing", () => {
    const steps = [
      { id: "1", type: "regexReplace", enabled: true, params: { pattern: "(", replacement: "", flags: "g" } },
    ];
    const result = runPipeline("abc", steps);
    assert.equal(result.ok, false);
    assert.equal(result.error.code, "INVALID_REGEX");
  });
});
