/**
 * Composable batch text-cleaning pipeline.
 * Pure functions — no DOM, no I/O.
 */

export const STEP_TYPES = [
  "dedupe",
  "removeEmpty",
  "trim",
  "sort",
  "normalizeEol",
  "regexReplace",
  "regexExtract",
  "affix",
];

/**
 * @typedef {object} PipelineStep
 * @property {string} id
 * @property {string} type
 * @property {boolean} enabled
 * @property {Record<string, any>} [params]
 */

let stepSeq = 0;

export function createStepId() {
  stepSeq += 1;
  return `step-${Date.now().toString(36)}-${stepSeq}`;
}

/**
 * Default pipeline shown to first-time visitors.
 * @returns {PipelineStep[]}
 */
export function defaultPipeline() {
  return [
    { id: createStepId(), type: "trim", enabled: true, params: {} },
    { id: createStepId(), type: "removeEmpty", enabled: true, params: {} },
    { id: createStepId(), type: "dedupe", enabled: true, params: { caseSensitive: true } },
    {
      id: createStepId(),
      type: "sort",
      enabled: false,
      params: { mode: "az" },
    },
    {
      id: createStepId(),
      type: "normalizeEol",
      enabled: false,
      params: { eol: "lf" },
    },
    {
      id: createStepId(),
      type: "regexReplace",
      enabled: false,
      params: { pattern: "", replacement: "", flags: "g" },
    },
    {
      id: createStepId(),
      type: "regexExtract",
      enabled: false,
      params: { pattern: "", flags: "g", mode: "lines" },
    },
    {
      id: createStepId(),
      type: "affix",
      enabled: false,
      params: { prefix: "", suffix: "", lineNumbers: false, numberFormat: "{n}. " },
    },
  ];
}

export function clonePipeline(steps) {
  return steps.map((step) => ({
    ...step,
    params: { ...(step.params || {}) },
  }));
}

/**
 * Detect the dominant line ending, defaulting to LF.
 * @param {string} text
 * @returns {'\n'|'\r\n'|'\r'}
 */
export function detectEol(text) {
  if (!text) return "\n";
  const crlf = (text.match(/\r\n/g) || []).length;
  const stripped = text.replace(/\r\n/g, "");
  const lf = (stripped.match(/\n/g) || []).length;
  const cr = (stripped.match(/\r/g) || []).length;
  if (crlf >= lf && crlf >= cr && crlf > 0) return "\r\n";
  if (cr > lf && cr > 0) return "\r";
  return "\n";
}

/**
 * Split into lines while remembering whether the original ended with a newline.
 * @param {string} text
 */
export function splitKeep(text) {
  const eol = detectEol(text);
  const normalized = String(text ?? "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const endsWithNewline = normalized.endsWith("\n");
  const lines = normalized === "" ? [] : normalized.split("\n");
  if (endsWithNewline && lines.length && lines[lines.length - 1] === "") lines.pop();
  return { lines, endsWithNewline, eol };
}

function joinLines(lines, eol, endsWithNewline) {
  if (!lines.length) return endsWithNewline ? eol : "";
  return lines.join(eol) + (endsWithNewline ? eol : "");
}

function compileRegex(pattern, flags) {
  if (pattern == null || pattern === "") {
    throw new Error("EMPTY_PATTERN");
  }
  try {
    return new RegExp(pattern, flags || "");
  } catch (err) {
    const error = new Error("INVALID_REGEX");
    error.cause = err;
    error.detail = err.message;
    throw error;
  }
}

function applyDedupe(text, params) {
  const { lines, endsWithNewline, eol } = splitKeep(text);
  const seen = new Set();
  const caseSensitive = params?.caseSensitive !== false;
  const out = [];
  for (const line of lines) {
    const key = caseSensitive ? line : line.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(line);
  }
  return joinLines(out, eol, endsWithNewline && out.length > 0);
}

function applyRemoveEmpty(text) {
  const { lines, endsWithNewline, eol } = splitKeep(text);
  const out = lines.filter((line) => line.trim() !== "");
  return joinLines(out, eol, endsWithNewline && out.length > 0);
}

function applyTrim(text) {
  const { lines, endsWithNewline, eol } = splitKeep(text);
  return joinLines(
    lines.map((line) => line.trim()),
    eol,
    endsWithNewline && lines.length > 0,
  );
}

function applySort(text, params) {
  const { lines, endsWithNewline, eol } = splitKeep(text);
  const mode = params?.mode || "az";
  const copy = lines.slice();
  const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "variant" });
  if (mode === "az") copy.sort((a, b) => collator.compare(a, b));
  else if (mode === "za") copy.sort((a, b) => collator.compare(b, a));
  else if (mode === "length-asc") copy.sort((a, b) => a.length - b.length || collator.compare(a, b));
  else if (mode === "length-desc") copy.sort((a, b) => b.length - a.length || collator.compare(a, b));
  return joinLines(copy, eol, endsWithNewline && copy.length > 0);
}

function applyNormalizeEol(text, params) {
  const target = params?.eol === "crlf" ? "\r\n" : params?.eol === "cr" ? "\r" : "\n";
  return String(text ?? "").replace(/\r\n/g, "\n").replace(/\r/g, "\n").replace(/\n/g, target);
}

function applyRegexReplace(text, params) {
  const flags = params?.flags ?? "g";
  const re = compileRegex(params?.pattern ?? "", flags);
  return String(text ?? "").replace(re, params?.replacement ?? "");
}

function applyRegexExtract(text, params) {
  const flags = params?.flags ?? "g";
  const mode = params?.mode || "lines";
  const re = compileRegex(params?.pattern ?? "", flags);
  const { lines, eol } = splitKeep(text);

  if (mode === "groups") {
    const extracted = [];
    const global = re.global || re.sticky;
    for (const line of lines) {
      if (global) re.lastIndex = 0;
      if (re.global) {
        let match;
        const lineRe = new RegExp(re.source, re.flags);
        while ((match = lineRe.exec(line)) !== null) {
          if (match.length > 1) extracted.push(...match.slice(1).filter((g) => g != null));
          else extracted.push(match[0]);
          if (match[0] === "") lineRe.lastIndex += 1;
        }
      } else {
        const match = re.exec(line);
        if (match) {
          if (match.length > 1) extracted.push(...match.slice(1).filter((g) => g != null));
          else extracted.push(match[0]);
        }
      }
    }
    return extracted.join(eol);
  }

  const kept = [];
  for (const line of lines) {
    const lineRe = new RegExp(re.source, re.flags.replace("g", "").replace("y", ""));
    if (lineRe.test(line)) kept.push(line);
  }
  return kept.join(eol);
}

function applyAffix(text, params) {
  const { lines, endsWithNewline, eol } = splitKeep(text);
  const prefix = params?.prefix ?? "";
  const suffix = params?.suffix ?? "";
  const lineNumbers = Boolean(params?.lineNumbers);
  const numberFormat = params?.numberFormat || "{n}. ";
  const start = Number.isFinite(params?.start) ? Number(params.start) : 1;
  const out = lines.map((line, index) => {
    const numbered = lineNumbers
      ? numberFormat.replaceAll("{n}", String(start + index)) + line
      : line;
    return `${prefix}${numbered}${suffix}`;
  });
  return joinLines(out, eol, endsWithNewline && out.length > 0);
}

/**
 * Apply a single pipeline step.
 * @param {string} text
 * @param {PipelineStep} step
 * @returns {string}
 */
export function applyStep(text, step) {
  const params = step.params || {};
  switch (step.type) {
    case "dedupe":
      return applyDedupe(text, params);
    case "removeEmpty":
      return applyRemoveEmpty(text);
    case "trim":
      return applyTrim(text);
    case "sort":
      return applySort(text, params);
    case "normalizeEol":
      return applyNormalizeEol(text, params);
    case "regexReplace":
      return applyRegexReplace(text, params);
    case "regexExtract":
      return applyRegexExtract(text, params);
    case "affix":
      return applyAffix(text, params);
    default: {
      const error = new Error("UNKNOWN_STEP");
      error.detail = step.type;
      throw error;
    }
  }
}

/**
 * Count lines and characters. Empty string is 0 lines / 0 chars.
 * @param {string} text
 */
export function textStats(text) {
  const value = String(text ?? "");
  const chars = Array.from(value).length;
  if (value === "") return { lines: 0, chars: 0 };
  const { lines } = splitKeep(value);
  return { lines: lines.length, chars };
}

/**
 * Run enabled steps in order. Disabled steps are skipped.
 * On step failure, returns the text produced so far plus error info.
 * @param {string} input
 * @param {PipelineStep[]} steps
 */
export function runPipeline(input, steps) {
  let current = String(input ?? "");
  const applied = [];
  for (let i = 0; i < steps.length; i++) {
    const step = steps[i];
    if (!step.enabled) continue;
    try {
      current = applyStep(current, step);
      applied.push({ id: step.id, type: step.type, ok: true });
    } catch (err) {
      return {
        ok: false,
        output: current,
        error: {
          stepId: step.id,
          stepType: step.type,
          index: i,
          code: err.message,
          detail: err.detail || err.cause?.message || err.message,
        },
        applied,
        before: textStats(input),
        after: textStats(current),
      };
    }
  }
  return {
    ok: true,
    output: current,
    error: null,
    applied,
    before: textStats(input),
    after: textStats(current),
  };
}
