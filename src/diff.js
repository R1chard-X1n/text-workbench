/**
 * Line-level and intra-line text diff engine (Myers O(ND) algorithm).
 * Pure functions — no DOM, no I/O.
 */

/**
 * Split text into lines, normalizing CR/LF/CRLF. A trailing newline does not
 * produce an extra empty line, matching typical editor line counts.
 * @param {string} text
 * @returns {string[]}
 */
export function splitLines(text) {
  if (text == null || text === "") return [];
  const normalized = String(text).replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const lines = normalized.split("\n");
  if (normalized.endsWith("\n")) lines.pop();
  return lines;
}

/**
 * @typedef {object} DiffOptions
 * @property {boolean} [ignoreWhitespace]
 * @property {boolean} [ignoreCase]
 * @property {boolean} [trimTrailing]
 */

/**
 * Normalize a line for equality comparison according to options.
 * Original line text is preserved in the output.
 * @param {string} line
 * @param {DiffOptions} options
 * @returns {string}
 */
export function normalizeLine(line, options = {}) {
  let value = line;
  if (options.trimTrailing) value = value.replace(/[ \t]+$/g, "");
  if (options.ignoreWhitespace) value = value.replace(/\s+/g, "");
  if (options.ignoreCase) value = value.toLowerCase();
  return value;
}

/**
 * Myers shortest-edit-script diff on two arrays.
 * @template T
 * @param {T[]} a
 * @param {T[]} b
 * @param {(x: T, y: T) => boolean} [equals]
 * @returns {Array<{type: 'equal'|'delete'|'insert', aIndex?: number, bIndex?: number, value: T}>}
 */
export function myersDiff(a, b, equals = (x, y) => x === y) {
  const n = a.length;
  const m = b.length;

  if (n === 0 && m === 0) return [];
  if (n === 0) {
    return b.map((value, bIndex) => ({ type: "insert", bIndex, value }));
  }
  if (m === 0) {
    return a.map((value, aIndex) => ({ type: "delete", aIndex, value }));
  }

  const max = n + m;
  const offset = max;
  const v = new Int32Array(2 * max + 1);
  v[offset + 1] = 0;
  /** @type {Int32Array[]} */
  const trace = [];

  let foundD = -1;
  outer: for (let d = 0; d <= max; d++) {
    trace.push(Int32Array.from(v));
    for (let k = -d; k <= d; k += 2) {
      let x;
      if (k === -d || (k !== d && v[offset + k - 1] < v[offset + k + 1])) {
        x = v[offset + k + 1];
      } else {
        x = v[offset + k - 1] + 1;
      }
      let y = x - k;
      while (x < n && y < m && equals(a[x], b[y])) {
        x += 1;
        y += 1;
      }
      v[offset + k] = x;
      if (x >= n && y >= m) {
        foundD = d;
        break outer;
      }
    }
  }

  if (foundD < 0) {
    // Fallback: treat as delete-all then insert-all (should be unreachable).
    return [
      ...a.map((value, aIndex) => ({ type: "delete", aIndex, value })),
      ...b.map((value, bIndex) => ({ type: "insert", bIndex, value })),
    ];
  }

  /** @type {Array<{type: 'equal'|'delete'|'insert', aIndex?: number, bIndex?: number, value: any}>} */
  const edits = [];
  let x = n;
  let y = m;

  for (let d = foundD; d >= 0; d--) {
    const prev = trace[d];
    const k = x - y;
    let prevK;
    if (k === -d || (k !== d && prev[offset + k - 1] < prev[offset + k + 1])) {
      prevK = k + 1;
    } else {
      prevK = k - 1;
    }
    const prevX = prev[offset + prevK];
    const prevY = prevX - prevK;

    while (x > prevX && y > prevY) {
      x -= 1;
      y -= 1;
      edits.push({ type: "equal", aIndex: x, bIndex: y, value: a[x] });
    }

    if (d === 0) break;

    if (x === prevX) {
      y -= 1;
      edits.push({ type: "insert", bIndex: y, value: b[y] });
    } else {
      x -= 1;
      edits.push({ type: "delete", aIndex: x, value: a[x] });
    }
  }

  edits.reverse();
  return edits;
}

/**
 * Character-level (Unicode code point) diff for intra-line highlighting.
 * @param {string} left
 * @param {string} right
 * @returns {{ left: Array<{type: 'equal'|'delete', text: string}>, right: Array<{type: 'equal'|'insert', text: string}> }}
 */
export function diffChars(left, right) {
  const a = Array.from(left ?? "");
  const b = Array.from(right ?? "");
  const edits = myersDiff(a, b);

  /** @type {Array<{type: 'equal'|'delete', text: string}>} */
  const leftSpans = [];
  /** @type {Array<{type: 'equal'|'insert', text: string}>} */
  const rightSpans = [];

  const pushSpan = (list, type, text) => {
    if (!text) return;
    const last = list[list.length - 1];
    if (last && last.type === type) last.text += text;
    else list.push({ type, text });
  };

  for (const edit of edits) {
    if (edit.type === "equal") {
      pushSpan(leftSpans, "equal", edit.value);
      pushSpan(rightSpans, "equal", edit.value);
    } else if (edit.type === "delete") {
      pushSpan(leftSpans, "delete", edit.value);
    } else {
      pushSpan(rightSpans, "insert", edit.value);
    }
  }

  return { left: leftSpans, right: rightSpans };
}

/**
 * Pair consecutive delete/insert blocks into modifications when lengths match
 * or when a greedy pairing of remaining lines is useful for highlighting.
 * @param {ReturnType<typeof myersDiff>} edits
 * @param {string[]} leftLines
 * @param {string[]} rightLines
 */
function pairEdits(edits, leftLines, rightLines) {
  /** @type {Array<object>} */
  const rows = [];
  let i = 0;
  let leftNum = 1;
  let rightNum = 1;

  while (i < edits.length) {
    const edit = edits[i];
    if (edit.type === "equal") {
      rows.push({
        type: "equal",
        left: { num: leftNum++, text: leftLines[edit.aIndex] },
        right: { num: rightNum++, text: rightLines[edit.bIndex] },
      });
      i += 1;
      continue;
    }

    const deletes = [];
    const inserts = [];
    while (i < edits.length && edits[i].type === "delete") {
      deletes.push(edits[i]);
      i += 1;
    }
    while (i < edits.length && edits[i].type === "insert") {
      inserts.push(edits[i]);
      i += 1;
    }

    const paired = Math.min(deletes.length, inserts.length);
    for (let p = 0; p < paired; p++) {
      const leftText = leftLines[deletes[p].aIndex];
      const rightText = rightLines[inserts[p].bIndex];
      const chars = diffChars(leftText, rightText);
      rows.push({
        type: "modify",
        left: { num: leftNum++, text: leftText, spans: chars.left },
        right: { num: rightNum++, text: rightText, spans: chars.right },
      });
    }
    for (let p = paired; p < deletes.length; p++) {
      rows.push({
        type: "delete",
        left: { num: leftNum++, text: leftLines[deletes[p].aIndex] },
        right: null,
      });
    }
    for (let p = paired; p < inserts.length; p++) {
      rows.push({
        type: "insert",
        left: null,
        right: { num: rightNum++, text: rightLines[inserts[p].bIndex] },
      });
    }
  }

  return rows;
}

/**
 * Compute a full line diff between two texts.
 * @param {string} leftText
 * @param {string} rightText
 * @param {DiffOptions} [options]
 */
export function diffTexts(leftText, rightText, options = {}) {
  const leftLines = splitLines(leftText ?? "");
  const rightLines = splitLines(rightText ?? "");
  const leftKeys = leftLines.map((line) => normalizeLine(line, options));
  const rightKeys = rightLines.map((line) => normalizeLine(line, options));

  const edits = myersDiff(leftKeys, rightKeys);
  const rows = pairEdits(edits, leftLines, rightLines);

  const stats = {
    added: 0,
    removed: 0,
    unchanged: 0,
    modified: 0,
    leftLines: leftLines.length,
    rightLines: rightLines.length,
  };

  for (const row of rows) {
    if (row.type === "equal") stats.unchanged += 1;
    else if (row.type === "insert") stats.added += 1;
    else if (row.type === "delete") stats.removed += 1;
    else if (row.type === "modify") stats.modified += 1;
  }

  return { rows, stats, leftLines, rightLines };
}

/**
 * Build an inline (unified) view from side-by-side rows.
 * Modifications become a delete row followed by an insert row, keeping spans.
 * @param {ReturnType<typeof diffTexts>['rows']} rows
 */
export function toInlineRows(rows) {
  /** @type {Array<object>} */
  const inline = [];
  for (const row of rows) {
    if (row.type === "equal") {
      inline.push({
        type: "equal",
        leftNum: row.left.num,
        rightNum: row.right.num,
        text: row.right.text,
      });
    } else if (row.type === "delete") {
      inline.push({
        type: "delete",
        leftNum: row.left.num,
        rightNum: null,
        text: row.left.text,
      });
    } else if (row.type === "insert") {
      inline.push({
        type: "insert",
        leftNum: null,
        rightNum: row.right.num,
        text: row.right.text,
      });
    } else if (row.type === "modify") {
      inline.push({
        type: "delete",
        leftNum: row.left.num,
        rightNum: null,
        text: row.left.text,
        spans: row.left.spans,
        modified: true,
      });
      inline.push({
        type: "insert",
        leftNum: null,
        rightNum: row.right.num,
        text: row.right.text,
        spans: row.right.spans,
        modified: true,
      });
    }
  }
  return inline;
}
