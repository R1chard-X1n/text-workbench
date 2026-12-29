import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  parseJsonSafe,
  formatJson,
  minifyJson,
  sortKeysDeep,
  validateJson,
  parseCsv,
  stringifyCsv,
  jsonToCsv,
  csvToJson,
  csvToMarkdown,
  markdownToCsv,
  jsonToMarkdown,
  markdownToJson,
} from "../src/converters.js";

describe("JSON helpers", () => {
  it("pretty-prints and minifies", () => {
    const pretty = formatJson('{"b":1,"a":2}');
    assert.equal(pretty.ok, true);
    assert.match(pretty.output, /\n/);
    const mini = minifyJson(pretty.output);
    assert.equal(mini.output, '{"b":1,"a":2}');
  });

  it("sorts keys deeply", () => {
    const sorted = sortKeysDeep({ b: 1, a: { d: 2, c: 3 } });
    assert.deepEqual(Object.keys(sorted), ["a", "b"]);
    assert.deepEqual(Object.keys(sorted.a), ["c", "d"]);
    const formatted = formatJson('{"b":1,"a":{"d":2,"c":3}}', { sortKeys: true });
    assert.equal(formatted.output.indexOf('"a"') < formatted.output.indexOf('"b"'), true);
  });

  it("validates and reports line/column on error", () => {
    const ok = validateJson('{"ok":true}');
    assert.equal(ok.ok, true);
    assert.equal(ok.type, "object");
    const bad = parseJsonSafe('{\n  "a": }\n');
    assert.equal(bad.ok, false);
    assert.equal(bad.error.line, 2);
    assert.ok(bad.error.column >= 1);
  });

  it("reports the correct line for multiline syntax errors", () => {
    const bad = parseJsonSafe('{\n  "a": 1,\n  "b": oops\n}');
    assert.equal(bad.ok, false);
    assert.equal(bad.error.line, 3);
  });

  it("preserves large integer literals when pretty-printing", () => {
    const pretty = formatJson('{"big":12345678901234567890}');
    assert.equal(pretty.ok, true);
    assert.match(pretty.output, /12345678901234567890/);
    const mini = minifyJson(pretty.output);
    assert.equal(mini.output, '{"big":12345678901234567890}');
  });
});

describe("CSV", () => {
  it("parses quoted fields, commas, and escaped quotes", () => {
    const rows = parseCsv('name,role\n"Chen, Wei",editor\n"A ""quoted"" note",author\n');
    assert.deepEqual(rows, [
      ["name", "role"],
      ["Chen, Wei", "editor"],
      ['A "quoted" note', "author"],
    ]);
  });

  it("parses newlines inside quoted fields", () => {
    const rows = parseCsv('a,b\n"line1\nline2",x\n');
    assert.equal(rows[1][0], "line1\nline2");
    assert.equal(rows[1][1], "x");
  });

  it("round-trips through stringify", () => {
    const rows = [
      ["name", "note"],
      ["Chen, Wei", 'say "hi"'],
    ];
    const csv = stringifyCsv(rows);
    assert.deepEqual(parseCsv(csv), rows);
  });

  it("rejects unclosed quotes", () => {
    assert.throws(() => parseCsv('a,"b'), /UNCLOSED_QUOTE/);
  });
});

describe("tabular conversion", () => {
  const csv = 'name,role,city\n"Chen, Wei",editor,Shanghai\nLin Hao,reviewer,Hangzhou\n';

  it("converts CSV to JSON objects", () => {
    const result = csvToJson(csv);
    assert.equal(result.ok, true);
    const value = JSON.parse(result.output);
    assert.equal(value[0].name, "Chen, Wei");
    assert.equal(value[1].city, "Hangzhou");
  });

  it("converts JSON arrays of objects to CSV", () => {
    const json = JSON.stringify([
      { name: "Chen, Wei", role: "editor" },
      { name: "Lin Hao", role: "reviewer" },
    ]);
    const result = jsonToCsv(json);
    assert.equal(result.ok, true);
    const rows = parseCsv(result.output);
    assert.deepEqual(rows[0], ["name", "role"]);
    assert.equal(rows[1][0], "Chen, Wei");
  });

  it("converts CSV to Markdown and back", () => {
    const md = csvToMarkdown(csv);
    assert.equal(md.ok, true);
    assert.match(md.output, /^\| name \| role \| city \|/m);
    const back = markdownToCsv(md.output);
    assert.equal(back.ok, true);
    const rows = parseCsv(back.output);
    assert.equal(rows[1][0], "Chen, Wei");
  });

  it("escapes pipes in Markdown cells", () => {
    const md = csvToMarkdown("a,b\n1,2|3\n");
    assert.match(md.output, /2\\\|3/);
    const back = markdownToCsv(md.output);
    assert.equal(parseCsv(back.output)[1][1], "2|3");
  });

  it("converts JSON to Markdown and Markdown to JSON", () => {
    const json = '[{"name":"Ada","role":"author"}]';
    const md = jsonToMarkdown(json);
    assert.equal(md.ok, true);
    const back = markdownToJson(md.output);
    assert.equal(JSON.parse(back.output)[0].name, "Ada");
  });
});
