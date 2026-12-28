import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  splitLines,
  normalizeLine,
  myersDiff,
  diffChars,
  diffTexts,
  toInlineRows,
} from "../src/diff.js";

describe("splitLines", () => {
  it("returns empty array for empty input", () => {
    assert.deepEqual(splitLines(""), []);
    assert.deepEqual(splitLines(null), []);
  });

  it("splits LF, CRLF, and CR", () => {
    assert.deepEqual(splitLines("a\nb\nc"), ["a", "b", "c"]);
    assert.deepEqual(splitLines("a\r\nb\r\nc"), ["a", "b", "c"]);
    assert.deepEqual(splitLines("a\rb\rc"), ["a", "b", "c"]);
  });

  it("does not keep a trailing empty line for a final newline", () => {
    assert.deepEqual(splitLines("a\nb\n"), ["a", "b"]);
  });
});

describe("normalizeLine", () => {
  it("trims trailing spaces", () => {
    assert.equal(normalizeLine("hello  ", { trimTrailing: true }), "hello");
  });

  it("ignores whitespace", () => {
    assert.equal(normalizeLine("a b  c", { ignoreWhitespace: true }), "abc");
  });

  it("ignores case", () => {
    assert.equal(normalizeLine("AbC", { ignoreCase: true }), "abc");
  });
});

describe("myersDiff", () => {
  it("handles identical arrays", () => {
    const edits = myersDiff(["a", "b"], ["a", "b"]);
    assert.deepEqual(
      edits.map((e) => e.type),
      ["equal", "equal"],
    );
  });

  it("detects insertion and deletion", () => {
    const edits = myersDiff(["a", "c"], ["a", "b", "c"]);
    assert.deepEqual(
      edits.map((e) => e.type),
      ["equal", "insert", "equal"],
    );
    const edits2 = myersDiff(["a", "b", "c"], ["a", "c"]);
    assert.deepEqual(
      edits2.map((e) => e.type),
      ["equal", "delete", "equal"],
    );
  });

  it("handles empty sides", () => {
    assert.equal(myersDiff([], ["x"]).every((e) => e.type === "insert"), true);
    assert.equal(myersDiff(["x"], []).every((e) => e.type === "delete"), true);
    assert.deepEqual(myersDiff([], []), []);
  });
});

describe("diffChars", () => {
  it("highlights intra-line changes", () => {
    const { left, right } = diffChars("kitten", "sitting");
    assert.equal(left.map((s) => s.text).join(""), "kitten");
    assert.equal(right.map((s) => s.text).join(""), "sitting");
    assert.ok(left.some((s) => s.type === "delete"));
    assert.ok(right.some((s) => s.type === "insert"));
  });

  it("is unicode-safe", () => {
    const { left, right } = diffChars("文本对比", "文本清洗");
    assert.equal(left.map((s) => s.text).join(""), "文本对比");
    assert.equal(right.map((s) => s.text).join(""), "文本清洗");
  });
});

describe("diffTexts", () => {
  it("reports added, removed, modified, and unchanged stats", () => {
    const left = "alpha\nbeta\ngamma\n";
    const right = "alpha\nbeta changed\ndelta\n";
    const { stats, rows } = diffTexts(left, right);
    assert.equal(stats.unchanged, 1);
    assert.equal(stats.modified, 2);
    assert.equal(stats.removed, 0);
    assert.equal(stats.added, 0);
    assert.equal(rows[1].type, "modify");
    assert.ok(rows[1].left.spans);
    assert.ok(rows[1].right.spans);
  });

  it("counts leftover inserts and deletes when block lengths differ", () => {
    const { stats } = diffTexts("keep\nold-a\nold-b\n", "keep\nnew-a\n");
    assert.equal(stats.unchanged, 1);
    assert.equal(stats.modified, 1);
    assert.equal(stats.removed, 1);
    assert.equal(stats.added, 0);
  });

  it("honors ignoreCase and ignoreWhitespace", () => {
    const left = "Hello World";
    const right = "helloworld";
    const strict = diffTexts(left, right);
    assert.equal(strict.stats.modified, 1);
    const loose = diffTexts(left, right, { ignoreCase: true, ignoreWhitespace: true });
    assert.equal(loose.stats.unchanged, 1);
    assert.equal(loose.stats.modified, 0);
  });

  it("honors trimTrailing", () => {
    const result = diffTexts("hello  \n", "hello\n", { trimTrailing: true });
    assert.equal(result.stats.unchanged, 1);
  });

  it("builds inline rows from modifications", () => {
    const { rows } = diffTexts("one\ntwo", "one\ntoo");
    const inline = toInlineRows(rows);
    assert.equal(inline[0].type, "equal");
    assert.equal(inline[1].type, "delete");
    assert.equal(inline[2].type, "insert");
    assert.equal(inline[1].modified, true);
  });
});
