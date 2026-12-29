/**
 * JSON / CSV / Markdown table converters.
 * Pure functions — no DOM, no I/O.
 */

class JsonParseError extends Error {
  constructor(message, position, line, column) {
    super(message);
    this.position = position;
    this.line = line;
    this.column = column;
  }
}

function posInfo(source, index) {
  const before = source.slice(0, Math.max(0, index));
  const parts = before.split(/\n/);
  return { position: index, line: parts.length, column: parts[parts.length - 1].length + 1 };
}

function fail(source, index, message) {
  const info = posInfo(source, index);
  throw new JsonParseError(message, info.position, info.line, info.column);
}

/**
 * Parse JSON into an AST that preserves number literals exactly.
 * @param {string} source
 */
export function parseJsonAst(source) {
  const text = String(source ?? "");
  let i = 0;

  const peek = () => text[i];
  const eof = () => i >= text.length;

  const skipWs = () => {
    while (i < text.length && (text[i] === " " || text[i] === "\t" || text[i] === "\n" || text[i] === "\r")) i += 1;
  };

  const parseString = () => {
    const start = i;
    if (text[i] !== '"') fail(text, i, "Expected string");
    i += 1;
    let out = "";
    while (!eof()) {
      const c = text[i];
      if (c === '"') {
        i += 1;
        return out;
      }
      if (c === "\\") {
        i += 1;
        if (eof()) fail(text, i, "Unterminated escape");
        const e = text[i];
        const map = { '"': '"', "\\": "\\", "/": "/", b: "\b", f: "\f", n: "\n", r: "\r", t: "\t" };
        if (map[e] != null) {
          out += map[e];
          i += 1;
          continue;
        }
        if (e === "u") {
          const hex = text.slice(i + 1, i + 5);
          if (!/^[0-9a-fA-F]{4}$/.test(hex)) fail(text, i, "Invalid unicode escape");
          out += String.fromCharCode(parseInt(hex, 16));
          i += 5;
          continue;
        }
        fail(text, i, "Invalid escape");
      }
      if (c.charCodeAt(0) < 0x20) fail(text, i, "Unescaped control character");
      out += c;
      i += 1;
    }
    fail(text, start, "Unterminated string");
  };

  const parseNumber = () => {
    const start = i;
    if (text[i] === "-") i += 1;
    if (eof()) fail(text, start, "Invalid number");
    if (text[i] === "0") {
      i += 1;
    } else if (text[i] >= "1" && text[i] <= "9") {
      while (text[i] >= "0" && text[i] <= "9") i += 1;
    } else {
      fail(text, start, "Invalid number");
    }
    if (text[i] === ".") {
      i += 1;
      if (!(text[i] >= "0" && text[i] <= "9")) fail(text, i, "Invalid number");
      while (text[i] >= "0" && text[i] <= "9") i += 1;
    }
    if (text[i] === "e" || text[i] === "E") {
      i += 1;
      if (text[i] === "+" || text[i] === "-") i += 1;
      if (!(text[i] >= "0" && text[i] <= "9")) fail(text, i, "Invalid number");
      while (text[i] >= "0" && text[i] <= "9") i += 1;
    }
    return { type: "number", raw: text.slice(start, i) };
  };

  const parseValue = () => {
    skipWs();
    if (eof()) fail(text, i, "Unexpected end of JSON input");
    const c = peek();
    if (c === "{") return parseObject();
    if (c === "[") return parseArray();
    if (c === '"') return { type: "string", value: parseString() };
    if (c === "-" || (c >= "0" && c <= "9")) return parseNumber();
    if (text.startsWith("true", i)) {
      i += 4;
      return { type: "literal", value: true };
    }
    if (text.startsWith("false", i)) {
      i += 5;
      return { type: "literal", value: false };
    }
    if (text.startsWith("null", i)) {
      i += 4;
      return { type: "literal", value: null };
    }
    fail(text, i, `Unexpected token '${c}'`);
  };

  const parseArray = () => {
    i += 1;
    const items = [];
    skipWs();
    if (peek() === "]") {
      i += 1;
      return { type: "array", items };
    }
    while (true) {
      items.push(parseValue());
      skipWs();
      if (peek() === ",") {
        i += 1;
        skipWs();
        if (peek() === "]") fail(text, i, "Trailing comma");
        continue;
      }
      if (peek() === "]") {
        i += 1;
        return { type: "array", items };
      }
      fail(text, i, "Expected ',' or ']'");
    }
  };

  const parseObject = () => {
    i += 1;
    const entries = [];
    skipWs();
    if (peek() === "}") {
      i += 1;
      return { type: "object", entries };
    }
    while (true) {
      skipWs();
      if (peek() !== '"') fail(text, i, "Expected object key");
      const key = parseString();
      skipWs();
      if (peek() !== ":") fail(text, i, "Expected ':'");
      i += 1;
      const value = parseValue();
      entries.push({ key, value });
      skipWs();
      if (peek() === ",") {
        i += 1;
        skipWs();
        if (peek() === "}") fail(text, i, "Trailing comma");
        continue;
      }
      if (peek() === "}") {
        i += 1;
        return { type: "object", entries };
      }
      fail(text, i, "Expected ',' or '}'");
    }
  };

  skipWs();
  if (eof()) fail(text, 0, "Unexpected end of JSON input");
  const ast = parseValue();
  skipWs();
  if (!eof()) fail(text, i, "Unexpected trailing content");
  return ast;
}

function astToJs(node) {
  if (node.type === "object") {
    const out = {};
    for (const entry of node.entries) out[entry.key] = astToJs(entry.value);
    return out;
  }
  if (node.type === "array") return node.items.map(astToJs);
  if (node.type === "string") return node.value;
  if (node.type === "number") {
    const n = Number(node.raw);
    return Number.isFinite(n) && String(n) === node.raw ? n : node.raw;
  }
  return node.value;
}

function astType(node) {
  if (node.type === "literal" && node.value === null) return "null";
  if (node.type === "array") return "array";
  if (node.type === "object") return "object";
  if (node.type === "number") return "number";
  if (node.type === "string") return "string";
  return typeof node.value;
}

function sortAst(node) {
  if (node.type === "array") return { type: "array", items: node.items.map(sortAst) };
  if (node.type === "object") {
    const entries = node.entries
      .map((entry) => ({ key: entry.key, value: sortAst(entry.value) }))
      .sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
    return { type: "object", entries };
  }
  return node;
}

function escapeJsonString(value) {
  return JSON.stringify(value);
}

function stringifyAst(node, indent, level = 0) {
  const pad = indent == null ? "" : "\n" + " ".repeat(indent * level);
  const padInner = indent == null ? "" : "\n" + " ".repeat(indent * (level + 1));
  const space = indent == null ? "" : " ";

  if (node.type === "number") return node.raw;
  if (node.type === "string") return escapeJsonString(node.value);
  if (node.type === "literal") return String(node.value);

  if (node.type === "array") {
    if (!node.items.length) return "[]";
    if (indent == null) return `[${node.items.map((item) => stringifyAst(item, null)).join(",")}]`;
    const body = node.items.map((item) => padInner + stringifyAst(item, indent, level + 1)).join(",");
    return `[${body}${pad}]`;
  }

  if (!node.entries.length) return "{}";
  if (indent == null) {
    return `{${node.entries.map((e) => `${escapeJsonString(e.key)}:${stringifyAst(e.value, null)}`).join(",")}}`;
  }
  const body = node.entries
    .map((e) => `${padInner}${escapeJsonString(e.key)}:${space}${stringifyAst(e.value, indent, level + 1)}`)
    .join(",");
  return `{${body}${pad}}`;
}

function jsonErrorResult(err) {
  if (err instanceof JsonParseError) {
    return {
      ok: false,
      value: null,
      ast: null,
      error: { message: err.message, position: err.position, line: err.line, column: err.column },
    };
  }
  return {
    ok: false,
    value: null,
    ast: null,
    error: { message: err.message || String(err), position: null, line: null, column: null },
  };
}

/**
 * Parse JSON and return structured success/error with line/column.
 * Number literals that cannot round-trip through IEEE doubles are kept as strings
 * in `value` only when needed; `ast` always preserves the original raw digits.
 * @param {string} text
 */
export function parseJsonSafe(text) {
  try {
    const ast = parseJsonAst(text);
    return { ok: true, value: astToJs(ast), ast, error: null };
  } catch (err) {
    return jsonErrorResult(err);
  }
}

/**
 * Recursively sort object keys. Arrays keep order; nested objects are sorted.
 * @param {any} value
 * @returns {any}
 */
export function sortKeysDeep(value) {
  if (Array.isArray(value)) return value.map(sortKeysDeep);
  if (value && typeof value === "object") {
    const out = {};
    for (const key of Object.keys(value).sort()) {
      out[key] = sortKeysDeep(value[key]);
    }
    return out;
  }
  return value;
}

/**
 * @param {string} text
 * @param {{ indent?: number, sortKeys?: boolean }} [options]
 */
export function formatJson(text, options = {}) {
  const parsed = parseJsonSafe(text);
  if (!parsed.ok) return parsed;
  const indent = options.indent ?? 2;
  const ast = options.sortKeys ? sortAst(parsed.ast) : parsed.ast;
  return { ok: true, output: stringifyAst(ast, indent), error: null, value: parsed.value, ast };
}

/**
 * @param {string} text
 * @param {{ sortKeys?: boolean }} [options]
 */
export function minifyJson(text, options = {}) {
  const parsed = parseJsonSafe(text);
  if (!parsed.ok) return parsed;
  const ast = options.sortKeys ? sortAst(parsed.ast) : parsed.ast;
  return { ok: true, output: stringifyAst(ast, null), error: null, value: parsed.value, ast };
}

export function validateJson(text) {
  const parsed = parseJsonSafe(text);
  if (!parsed.ok) return parsed;
  const type = astType(parsed.ast);
  return { ok: true, output: type, error: null, value: parsed.value, type, ast: parsed.ast };
}

/**
 * RFC 4180-style CSV parser. Handles quoted fields, commas, escaped quotes,
 * and newlines inside quotes. Also accepts CRLF/LF/CR.
 * @param {string} text
 * @param {string} [delimiter]
 * @returns {string[][]}
 */
export function parseCsv(text, delimiter = ",") {
  const source = String(text ?? "").replace(/^\uFEFF/, "");
  const rows = [];
  let row = [];
  let field = "";
  let i = 0;
  let inQuotes = false;
  let sawAny = false;

  const pushField = () => {
    row.push(field);
    field = "";
  };
  const pushRow = () => {
    rows.push(row);
    row = [];
  };

  while (i < source.length) {
    const c = source[i];
    sawAny = true;
    if (inQuotes) {
      if (c === '"') {
        if (source[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        inQuotes = false;
        i += 1;
        continue;
      }
      field += c;
      i += 1;
      continue;
    }
    if (c === '"') {
      inQuotes = true;
      i += 1;
      continue;
    }
    if (c === delimiter) {
      pushField();
      i += 1;
      continue;
    }
    if (c === "\r") {
      pushField();
      pushRow();
      i += source[i + 1] === "\n" ? 2 : 1;
      continue;
    }
    if (c === "\n") {
      pushField();
      pushRow();
      i += 1;
      continue;
    }
    field += c;
    i += 1;
  }

  if (inQuotes) {
    const error = new Error("UNCLOSED_QUOTE");
    throw error;
  }

  if (sawAny || field !== "" || row.length) {
    // If the file ended with a newline, the last pushRow already happened and
    // field/row are empty — do not emit an extra empty row.
    if (!(field === "" && row.length === 0 && source.length > 0 && /[\r\n]$/.test(source))) {
      pushField();
      pushRow();
    }
  }

  return rows;
}

function csvEscape(value, delimiter = ",") {
  const str = value == null ? "" : String(value);
  if (/["\r\n]/.test(str) || str.includes(delimiter)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Serialize rows to CSV.
 * @param {string[][]} rows
 * @param {string} [delimiter]
 */
export function stringifyCsv(rows, delimiter = ",") {
  return rows.map((row) => row.map((cell) => csvEscape(cell, delimiter)).join(delimiter)).join("\n");
}

function cellToString(value) {
  if (value == null) return "";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

/**
 * Convert JSON text to CSV. Accepts an array of objects, array of arrays,
 * a single object (as one row), or an array of primitives (single column).
 * @param {string} jsonText
 */
export function jsonToCsv(jsonText) {
  const parsed = parseJsonSafe(jsonText);
  if (!parsed.ok) return parsed;
  const value = parsed.value;

  /** @type {string[][]} */
  let rows;

  if (Array.isArray(value)) {
    if (value.length === 0) {
      rows = [];
    } else if (value.every((item) => Array.isArray(item))) {
      rows = value.map((item) => item.map(cellToString));
    } else if (value.every((item) => item && typeof item === "object" && !Array.isArray(item))) {
      const headers = [];
      const seen = new Set();
      for (const item of value) {
        for (const key of Object.keys(item)) {
          if (!seen.has(key)) {
            seen.add(key);
            headers.push(key);
          }
        }
      }
      rows = [headers, ...value.map((item) => headers.map((h) => cellToString(item[h])))];
    } else {
      rows = [["value"], ...value.map((item) => [cellToString(item)])];
    }
  } else if (value && typeof value === "object") {
    const headers = Object.keys(value);
    rows = [headers, headers.map((h) => cellToString(value[h]))];
  } else {
    rows = [["value"], [cellToString(value)]];
  }

  return { ok: true, output: stringifyCsv(rows), error: null, rows };
}

/**
 * Convert CSV text to pretty JSON (array of objects using the header row).
 * If the first row looks non-unique or the user requests arrays, still uses headers.
 * @param {string} csvText
 * @param {{ header?: boolean }} [options]
 */
export function csvToJson(csvText, options = {}) {
  let rows;
  try {
    rows = parseCsv(csvText);
  } catch (err) {
    return { ok: false, output: "", error: { message: err.message, line: null, column: null } };
  }
  const header = options.header !== false;
  if (!rows.length) return { ok: true, output: "[]", error: null, value: [] };

  if (!header) {
    return { ok: true, output: JSON.stringify(rows, null, 2), error: null, value: rows };
  }

  const headers = rows[0].map((h, i) => (h === "" ? `column_${i + 1}` : h));
  const objects = rows.slice(1).map((row) => {
    const obj = {};
    headers.forEach((key, i) => {
      obj[key] = row[i] ?? "";
    });
    return obj;
  });
  return { ok: true, output: JSON.stringify(objects, null, 2), error: null, value: objects };
}

function escapeMarkdownCell(value) {
  return String(value ?? "")
    .replace(/\\/g, "\\\\")
    .replace(/\|/g, "\\|")
    .replace(/\r\n/g, "<br>")
    .replace(/\n/g, "<br>")
    .replace(/\r/g, "<br>");
}

function unescapeMarkdownCell(value) {
  return String(value ?? "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/\\\|/g, "|")
    .replace(/\\\\/g, "\\")
    .trim();
}

/**
 * Convert CSV to a GitHub-flavored Markdown table.
 * @param {string} csvText
 */
export function csvToMarkdown(csvText) {
  let rows;
  try {
    rows = parseCsv(csvText);
  } catch (err) {
    return { ok: false, output: "", error: { message: err.message } };
  }
  if (!rows.length) return { ok: true, output: "", error: null };
  const width = Math.max(...rows.map((r) => r.length), 1);
  const padded = rows.map((r) => {
    const copy = r.slice();
    while (copy.length < width) copy.push("");
    return copy;
  });
  const header = padded[0];
  const body = padded.slice(1);
  const lines = [
    `| ${header.map(escapeMarkdownCell).join(" | ")} |`,
    `| ${header.map(() => "---").join(" | ")} |`,
    ...body.map((r) => `| ${r.map(escapeMarkdownCell).join(" | ")} |`),
  ];
  return { ok: true, output: lines.join("\n"), error: null };
}

function splitMarkdownRow(line) {
  let s = line.trim();
  if (s.startsWith("|")) s = s.slice(1);
  if (s.endsWith("|") && !s.endsWith("\\|")) s = s.slice(0, -1);
  const cells = [];
  let current = "";
  let escaped = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (escaped) {
      current += c;
      escaped = false;
      continue;
    }
    if (c === "\\") {
      escaped = true;
      current += c;
      continue;
    }
    if (c === "|") {
      cells.push(unescapeMarkdownCell(current));
      current = "";
      continue;
    }
    current += c;
  }
  cells.push(unescapeMarkdownCell(current));
  return cells;
}

function isSeparatorRow(cells) {
  return cells.length > 0 && cells.every((cell) => /^:?-{3,}:?$/.test(cell.replace(/\s/g, "")));
}

/**
 * Parse a Markdown table into rows (including header).
 * @param {string} markdown
 * @returns {string[][]}
 */
export function parseMarkdownTable(markdown) {
  const lines = String(markdown ?? "")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.includes("|"));
  const rows = [];
  for (const line of lines) {
    const cells = splitMarkdownRow(line);
    if (isSeparatorRow(cells)) continue;
    rows.push(cells);
  }
  return rows;
}

/**
 * Convert a Markdown table to CSV.
 * @param {string} markdown
 */
export function markdownToCsv(markdown) {
  const rows = parseMarkdownTable(markdown);
  if (!rows.length) {
    return { ok: false, output: "", error: { message: "NO_TABLE" } };
  }
  return { ok: true, output: stringifyCsv(rows), error: null, rows };
}

/**
 * Convert JSON to a Markdown table (via CSV rules).
 * @param {string} jsonText
 */
export function jsonToMarkdown(jsonText) {
  const csv = jsonToCsv(jsonText);
  if (!csv.ok) return csv;
  return csvToMarkdown(csv.output);
}

/**
 * Convert a Markdown table to pretty JSON objects.
 * @param {string} markdown
 */
export function markdownToJson(markdown) {
  const csv = markdownToCsv(markdown);
  if (!csv.ok) return csv;
  return csvToJson(csv.output);
}
