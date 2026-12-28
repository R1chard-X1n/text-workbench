import { diffTexts, toInlineRows } from "./diff.js";
import {
  defaultPipeline,
  clonePipeline,
  runPipeline,
  textStats,
} from "./pipeline.js";
import {
  formatJson,
  minifyJson,
  validateJson,
  csvToJson,
  jsonToCsv,
  csvToMarkdown,
  markdownToCsv,
  jsonToMarkdown,
  markdownToJson,
} from "./converters.js";
import { utf8ToBase64, base64ToUtf8, urlEncode, urlDecode } from "./encoding.js";
import {
  SAMPLE_DIFF_LEFT,
  SAMPLE_DIFF_RIGHT,
  SAMPLE_CLEAN,
  SAMPLE_JSON,
  SAMPLE_CSV,
  SAMPLE_URL,
  SAMPLE_BASE64,
} from "./samples.js";
import { t, detectDefaultLang } from "./i18n.js";

const MAX_FILE_BYTES = 8 * 1024 * 1024;
const ALLOWED_EXT = new Set(["txt", "md", "json", "csv", "log"]);

const state = {
  lang: detectDefaultLang(),
  theme: "light",
  workspace: "diff",
  diffView: "side",
  pipeline: defaultPipeline(),
  convertTab: "json",
};

const $ = (id) => document.getElementById(id);

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function applyTheme(theme) {
  state.theme = theme;
  document.documentElement.setAttribute("data-theme", theme);
  try {
    localStorage.setItem("tw-theme", theme);
  } catch {
    /* ignore */
  }
  const label = $("theme-label");
  if (label) label.textContent = t(state.lang, theme === "dark" ? "themeLight" : "themeDark");
}

function initTheme() {
  let saved = null;
  try {
    saved = localStorage.getItem("tw-theme");
  } catch {
    /* ignore */
  }
  const prefersDark = window.matchMedia?.("(prefers-color-scheme: dark)").matches;
  applyTheme(saved === "light" || saved === "dark" ? saved : prefersDark ? "dark" : "light");
}

function applyLanguage(lang) {
  state.lang = lang;
  document.documentElement.lang = lang === "zh" ? "zh-CN" : "en";
  try {
    localStorage.setItem("tw-lang", lang);
  } catch {
    /* ignore */
  }
  document.querySelectorAll("[data-i18n]").forEach((el) => {
    el.textContent = t(lang, el.getAttribute("data-i18n"));
  });
  document.querySelectorAll("[data-i18n-placeholder]").forEach((el) => {
    el.setAttribute("placeholder", t(lang, el.getAttribute("data-i18n-placeholder")));
  });
  document.querySelectorAll("[data-i18n-title]").forEach((el) => {
    el.setAttribute("title", t(lang, el.getAttribute("data-i18n-title")));
  });
  const langBtn = $("btn-lang");
  if (langBtn) langBtn.textContent = t(lang, "langToggle");
  applyTheme(state.theme);
  document.title = lang === "zh" ? "文本工作台 · Text Workbench" : "Text Workbench · 文本工作台";
  renderPipeline();
  refreshDiff();
  refreshClean();
}

function setWorkspace(name) {
  state.workspace = name;
  document.querySelectorAll(".tab").forEach((tab) => {
    const active = tab.dataset.workspace === name;
    tab.classList.toggle("active", active);
    tab.setAttribute("aria-selected", active ? "true" : "false");
  });
  document.querySelectorAll(".workspace").forEach((section) => {
    const active = section.dataset.workspace === name;
    section.classList.toggle("active", active);
    section.hidden = !active;
  });
}

function flashCopied(button) {
  const original = button.textContent;
  button.textContent = t(state.lang, "copied");
  setTimeout(() => {
    button.textContent = original;
  }, 1200);
}

async function copyFrom(id, button) {
  const el = $(id);
  const text = el ? el.value : "";
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    el?.select?.();
    document.execCommand("copy");
  }
  if (button) flashCopied(button);
}

function downloadText(filename, text) {
  const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function extOf(name) {
  const m = /\.([a-z0-9]+)$/i.exec(name || "");
  return m ? m[1].toLowerCase() : "";
}

function readFile(file) {
  return new Promise((resolve, reject) => {
    if (file.size > MAX_FILE_BYTES) {
      reject(new Error("fileTooLarge"));
      return;
    }
    const ext = extOf(file.name);
    if (ext && !ALLOWED_EXT.has(ext)) {
      reject(new Error("unsupportedFile"));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(reader.error || new Error("read"));
    reader.readAsText(file);
  });
}

function assignImport(target, text) {
  if (target === "left") $("diff-left").value = text;
  else if (target === "right") $("diff-right").value = text;
  else if (target === "clean") $("clean-input").value = text;
  else $("convert-input").value = text;
  refreshDiff();
  refreshClean();
}

function renderSpans(spans, fallback) {
  if (!spans || !spans.length) return escapeHtml(fallback ?? "");
  return spans
    .map((span) => {
      const text = escapeHtml(span.text);
      if (span.type === "delete") return `<span class="mark-del">${text}</span>`;
      if (span.type === "insert") return `<span class="mark-ins">${text}</span>`;
      return text;
    })
    .join("");
}

function refreshDiff() {
  const left = $("diff-left").value;
  const right = $("diff-right").value;
  const view = $("diff-view");
  if (!left && !right) {
    $("stat-added").textContent = "0";
    $("stat-removed").textContent = "0";
    $("stat-modified").textContent = "0";
    $("stat-unchanged").textContent = "0";
    view.innerHTML = `<div class="diff-empty">${escapeHtml(t(state.lang, "noDiffYet"))}</div>`;
    return;
  }

  const result = diffTexts(left, right, {
    ignoreWhitespace: $("opt-ws").checked,
    ignoreCase: $("opt-case").checked,
    trimTrailing: $("opt-trim").checked,
  });

  $("stat-added").textContent = String(result.stats.added);
  $("stat-removed").textContent = String(result.stats.removed);
  $("stat-modified").textContent = String(result.stats.modified);
  $("stat-unchanged").textContent = String(result.stats.unchanged);

  if (
    result.stats.added === 0 &&
    result.stats.removed === 0 &&
    result.stats.modified === 0
  ) {
    view.innerHTML = `<div class="diff-empty">${escapeHtml(t(state.lang, "identical"))}</div>`;
    return;
  }

  if (state.diffView === "inline") {
    const rows = toInlineRows(result.rows);
    const body = rows
      .map((row) => {
        const lnL = row.leftNum ?? "";
        const lnR = row.rightNum ?? "";
        const code = renderSpans(row.spans, row.text);
        return `<tr class="${row.type}"><td class="ln">${lnL}</td><td class="ln">${lnR}</td><td class="code">${code}</td></tr>`;
      })
      .join("");
    view.innerHTML = `<table class="diff-table inline"><tbody>${body}</tbody></table>`;
    return;
  }

  const body = result.rows
    .map((row) => {
      if (row.type === "equal") {
        return `<tr class="equal">
          <td class="ln">${row.left.num}</td><td class="code">${escapeHtml(row.left.text)}</td>
          <td class="ln">${row.right.num}</td><td class="code">${escapeHtml(row.right.text)}</td>
        </tr>`;
      }
      if (row.type === "delete") {
        return `<tr class="delete">
          <td class="ln">${row.left.num}</td><td class="code">${escapeHtml(row.left.text)}</td>
          <td class="ln"></td><td class="code"></td>
        </tr>`;
      }
      if (row.type === "insert") {
        return `<tr class="insert">
          <td class="ln"></td><td class="code"></td>
          <td class="ln">${row.right.num}</td><td class="code">${escapeHtml(row.right.text)}</td>
        </tr>`;
      }
      return `<tr class="modify">
        <td class="ln left">${row.left.num}</td><td class="code left">${renderSpans(row.left.spans, row.left.text)}</td>
        <td class="ln right">${row.right.num}</td><td class="code right">${renderSpans(row.right.spans, row.right.text)}</td>
      </tr>`;
    })
    .join("");
  view.innerHTML = `<table class="diff-table side"><tbody>${body}</tbody></table>`;
}

function stepTitle(type) {
  const map = {
    dedupe: "stepDedupe",
    removeEmpty: "stepRemoveEmpty",
    trim: "stepTrim",
    sort: "stepSort",
    normalizeEol: "stepNormalizeEol",
    regexReplace: "stepRegexReplace",
    regexExtract: "stepRegexExtract",
    affix: "stepAffix",
  };
  return t(state.lang, map[type] || type);
}

function field(labelKey, html) {
  return `<label><span>${escapeHtml(t(state.lang, labelKey))}</span>${html}</label>`;
}

function renderStepParams(step) {
  const p = step.params || {};
  if (step.type === "dedupe") {
    return `<div class="step-params"><label class="check"><input type="checkbox" data-param="caseSensitive" ${
      p.caseSensitive !== false ? "checked" : ""
    }/> ${escapeHtml(t(state.lang, "caseSensitive"))}</label></div>`;
  }
  if (step.type === "sort") {
    return `<div class="step-params"><select data-param="mode">
        <option value="az" ${p.mode === "az" ? "selected" : ""}>${escapeHtml(t(state.lang, "sortAz"))}</option>
        <option value="za" ${p.mode === "za" ? "selected" : ""}>${escapeHtml(t(state.lang, "sortZa"))}</option>
        <option value="length-asc" ${p.mode === "length-asc" ? "selected" : ""}>${escapeHtml(t(state.lang, "sortLenAsc"))}</option>
        <option value="length-desc" ${p.mode === "length-desc" ? "selected" : ""}>${escapeHtml(t(state.lang, "sortLenDesc"))}</option>
      </select></div>`;
  }
  if (step.type === "normalizeEol") {
    return `<div class="step-params"><select data-param="eol">
        <option value="lf" ${p.eol === "lf" ? "selected" : ""}>${escapeHtml(t(state.lang, "eolLf"))}</option>
        <option value="crlf" ${p.eol === "crlf" ? "selected" : ""}>${escapeHtml(t(state.lang, "eolCrlf"))}</option>
        <option value="cr" ${p.eol === "cr" ? "selected" : ""}>${escapeHtml(t(state.lang, "eolCr"))}</option>
      </select></div>`;
  }
  if (step.type === "regexReplace") {
    return `<div class="step-params">
      ${field("pattern", `<input type="text" data-param="pattern" value="${escapeHtml(p.pattern || "")}" />`)}
      ${field("replacement", `<input type="text" data-param="replacement" value="${escapeHtml(p.replacement || "")}" />`)}
      ${field("flags", `<input type="text" data-param="flags" value="${escapeHtml(p.flags || "g")}" />`)}
    </div>`;
  }
  if (step.type === "regexExtract") {
    return `<div class="step-params">
      ${field("pattern", `<input type="text" data-param="pattern" value="${escapeHtml(p.pattern || "")}" />`)}
      ${field("flags", `<input type="text" data-param="flags" value="${escapeHtml(p.flags || "g")}" />`)}
      <select data-param="mode">
          <option value="lines" ${p.mode !== "groups" ? "selected" : ""}>${escapeHtml(t(state.lang, "extractLines"))}</option>
          <option value="groups" ${p.mode === "groups" ? "selected" : ""}>${escapeHtml(t(state.lang, "extractGroups"))}</option>
        </select>
    </div>`;
  }
  if (step.type === "affix") {
    return `<div class="step-params">
      ${field("prefix", `<input type="text" data-param="prefix" value="${escapeHtml(p.prefix || "")}" />`)}
      ${field("suffix", `<input type="text" data-param="suffix" value="${escapeHtml(p.suffix || "")}" />`)}
      <label class="check"><input type="checkbox" data-param="lineNumbers" ${p.lineNumbers ? "checked" : ""}/> ${escapeHtml(
        t(state.lang, "lineNumbers"),
      )}</label>
      ${field("numberFormat", `<input type="text" data-param="numberFormat" value="${escapeHtml(p.numberFormat || "{n}. ")}" />`)}
    </div>`;
  }
  return "";
}

function renderPipeline() {
  const list = $("pipeline-list");
  if (!list) return;
  list.innerHTML = state.pipeline
    .map((step, index) => {
      return `<li class="step ${step.enabled ? "" : "disabled"}" data-id="${escapeHtml(step.id)}" draggable="true">
        <div class="step-head">
          <label class="check"><input type="checkbox" data-enable ${step.enabled ? "checked" : ""}/> </label>
          <span class="step-title">${escapeHtml(stepTitle(step.type))}</span>
          <button type="button" class="btn tiny" data-move="-1" ${index === 0 ? "disabled" : ""}>↑</button>
          <button type="button" class="btn tiny" data-move="1" ${
            index === state.pipeline.length - 1 ? "disabled" : ""
          }>↓</button>
        </div>
        ${renderStepParams(step)}
      </li>`;
    })
    .join("");
}

function pipelineErrorMessage(error) {
  if (!error) return "";
  if (error.code === "EMPTY_PATTERN") return t(state.lang, "emptyPattern");
  if (error.code === "INVALID_REGEX") return `${t(state.lang, "invalidRegex")}: ${error.detail || ""}`;
  if (error.code === "UNKNOWN_STEP") return t(state.lang, "unknownStep");
  return error.detail || error.code;
}

function refreshClean() {
  const input = $("clean-input")?.value ?? "";
  const result = runPipeline(input, state.pipeline);
  const output = $("clean-output");
  if (output) output.value = result.output;
  const before = textStats(input);
  const after = textStats(result.output);
  const beforeEl = $("clean-before");
  const afterEl = $("clean-after");
  if (beforeEl) {
    beforeEl.textContent = `${t(state.lang, "before")}: ${before.lines} ${t(state.lang, "lines")} · ${before.chars} ${t(
      state.lang,
      "chars",
    )}`;
  }
  if (afterEl) {
    afterEl.textContent = `${t(state.lang, "after")}: ${after.lines} ${t(state.lang, "lines")} · ${after.chars} ${t(
      state.lang,
      "chars",
    )}`;
  }
  const err = $("pipeline-error");
  if (err) {
    if (result.ok) {
      err.hidden = true;
      err.textContent = "";
    } else {
      err.hidden = false;
      err.textContent = pipelineErrorMessage(result.error);
    }
  }
}

function setConvertStatus(kind, message) {
  const el = $("convert-status");
  if (!message) {
    el.hidden = true;
    el.textContent = "";
    el.className = "convert-status";
    return;
  }
  el.hidden = false;
  el.className = `convert-status ${kind}`;
  el.textContent = message;
}

function jsonErrorText(error) {
  if (!error) return t(state.lang, "error");
  const loc =
    error.line != null ? ` (${error.line}:${error.column ?? "?"})` : error.position != null ? ` @${error.position}` : "";
  return `${t(state.lang, "error")}: ${error.message}${loc}`;
}

function runJsonAction(action) {
  const input = $("convert-input").value;
  let result;
  if (action === "pretty") result = formatJson(input, { indent: 2 });
  else if (action === "minify") result = minifyJson(input);
  else if (action === "sort") result = formatJson(input, { indent: 2, sortKeys: true });
  else result = validateJson(input);

  if (!result.ok) {
    $("convert-output").value = "";
    setConvertStatus("err", jsonErrorText(result.error));
    return;
  }
  if (action === "validate") {
    $("convert-output").value = `${t(state.lang, "jsonValid")} · ${t(state.lang, "jsonType")}: ${result.type}`;
    setConvertStatus("ok", t(state.lang, "jsonValid"));
    return;
  }
  $("convert-output").value = result.output;
  setConvertStatus("ok", t(state.lang, action === "minify" ? "minify" : action === "sort" ? "sortKeys" : "pretty"));
}

function mapConvertError(result) {
  const code = result.error?.message;
  if (code === "UNCLOSED_QUOTE") return t(state.lang, "unclosedQuote");
  if (code === "NO_TABLE") return t(state.lang, "noTable");
  if (result.error?.line != null || /JSON/i.test(code || "")) return jsonErrorText(result.error);
  return `${t(state.lang, "error")}: ${code || ""}`;
}

function runTableAction(action) {
  const input = $("convert-input").value;
  const runners = {
    csvToJson,
    jsonToCsv,
    csvToMd: csvToMarkdown,
    mdToCsv: markdownToCsv,
    jsonToMd: jsonToMarkdown,
    mdToJson: markdownToJson,
  };
  const result = runners[action](input);
  if (!result.ok) {
    $("convert-output").value = "";
    setConvertStatus("err", mapConvertError(result));
    return;
  }
  $("convert-output").value = result.output;
  setConvertStatus("ok", "");
}

function runCodecAction(action) {
  const input = $("convert-input").value;
  const plus = $("opt-plus").checked;
  try {
    let output = "";
    if (action === "urlEncode") output = urlEncode(input);
    else if (action === "urlDecode") output = urlDecode(input, { plusAsSpace: plus });
    else if (action === "b64Encode") output = utf8ToBase64(input);
    else output = base64ToUtf8(input);
    $("convert-output").value = output;
    setConvertStatus("ok", "");
  } catch (err) {
    $("convert-output").value = "";
    const map = {
      INVALID_BASE64: "invalidBase64",
      INVALID_UTF8: "invalidUtf8",
      INVALID_URL_ENCODING: "invalidUrl",
    };
    setConvertStatus("err", t(state.lang, map[err.message] || "error"));
  }
}

function setConvertTab(name) {
  state.convertTab = name;
  document.querySelectorAll(".subtab").forEach((tab) => {
    tab.classList.toggle("active", tab.dataset.convertTab === name);
  });
  $("convert-toolbar-json").hidden = name !== "json";
  $("convert-toolbar-table").hidden = name !== "table";
  $("convert-toolbar-codec").hidden = name !== "codec";
  setConvertStatus("", "");
}

function bindPipelineEvents() {
  const list = $("pipeline-list");
  list.addEventListener("change", (event) => {
    const item = event.target.closest(".step");
    if (!item) return;
    const step = state.pipeline.find((s) => s.id === item.dataset.id);
    if (!step) return;
    if (event.target.matches("[data-enable]")) {
      step.enabled = event.target.checked;
    } else if (event.target.dataset.param) {
      const key = event.target.dataset.param;
      if (event.target.type === "checkbox") step.params[key] = event.target.checked;
      else step.params[key] = event.target.value;
    }
    renderPipeline();
    refreshClean();
  });
  list.addEventListener("input", (event) => {
    const item = event.target.closest(".step");
    if (!item || !event.target.dataset.param) return;
    const step = state.pipeline.find((s) => s.id === item.dataset.id);
    if (!step) return;
    step.params[event.target.dataset.param] = event.target.value;
    refreshClean();
  });
  list.addEventListener("click", (event) => {
    const btn = event.target.closest("[data-move]");
    if (!btn) return;
    const item = btn.closest(".step");
    const index = state.pipeline.findIndex((s) => s.id === item.dataset.id);
    const delta = Number(btn.dataset.move);
    const next = index + delta;
    if (index < 0 || next < 0 || next >= state.pipeline.length) return;
    const copy = state.pipeline.slice();
    const [moved] = copy.splice(index, 1);
    copy.splice(next, 0, moved);
    state.pipeline = copy;
    renderPipeline();
    refreshClean();
  });

  let dragId = null;
  list.addEventListener("dragstart", (event) => {
    const item = event.target.closest(".step");
    if (!item) return;
    dragId = item.dataset.id;
    event.dataTransfer.effectAllowed = "move";
  });
  list.addEventListener("dragover", (event) => {
    event.preventDefault();
  });
  list.addEventListener("drop", (event) => {
    event.preventDefault();
    const item = event.target.closest(".step");
    if (!item || !dragId || item.dataset.id === dragId) return;
    const from = state.pipeline.findIndex((s) => s.id === dragId);
    const to = state.pipeline.findIndex((s) => s.id === item.dataset.id);
    if (from < 0 || to < 0) return;
    const copy = state.pipeline.slice();
    const [moved] = copy.splice(from, 1);
    copy.splice(to, 0, moved);
    state.pipeline = copy;
    dragId = null;
    renderPipeline();
    refreshClean();
  });
}

function bindFileImport() {
  document.querySelectorAll("[data-import]").forEach((input) => {
    input.addEventListener("change", async () => {
      const file = input.files?.[0];
      input.value = "";
      if (!file) return;
      try {
        const text = await readFile(file);
        assignImport(input.dataset.import, text);
      } catch (err) {
        alert(t(state.lang, err.message === "fileTooLarge" || err.message === "unsupportedFile" ? err.message : "error"));
      }
    });
  });

  const overlay = $("drop-overlay");
  let dragDepth = 0;

  const currentDropTarget = () => {
    if (state.workspace === "diff") return "left";
    if (state.workspace === "clean") return "clean";
    return "convert";
  };

  window.addEventListener("dragenter", (event) => {
    if (![...event.dataTransfer.types].includes("Files")) return;
    dragDepth += 1;
    overlay.hidden = false;
  });
  window.addEventListener("dragleave", () => {
    dragDepth = Math.max(0, dragDepth - 1);
    if (dragDepth === 0) overlay.hidden = true;
  });
  window.addEventListener("dragover", (event) => {
    if ([...event.dataTransfer.types].includes("Files")) event.preventDefault();
  });
  window.addEventListener("drop", async (event) => {
    if (![...event.dataTransfer.types].includes("Files")) return;
    event.preventDefault();
    dragDepth = 0;
    overlay.hidden = true;
    const file = event.dataTransfer.files?.[0];
    if (!file) return;
    const zone = event.target.closest?.("[data-drop]");
    const target = zone?.dataset.drop || currentDropTarget();
    try {
      const text = await readFile(file);
      assignImport(target, text);
    } catch (err) {
      alert(t(state.lang, err.message === "fileTooLarge" || err.message === "unsupportedFile" ? err.message : "error"));
    }
  });

  document.querySelectorAll(".dropzone").forEach((zone) => {
    zone.addEventListener("dragover", (event) => {
      event.preventDefault();
      zone.classList.add("dragover");
    });
    zone.addEventListener("dragleave", () => zone.classList.remove("dragover"));
    zone.addEventListener("drop", () => zone.classList.remove("dragover"));
  });
}

function bind() {
  document.querySelectorAll(".tab").forEach((tab) => {
    tab.addEventListener("click", () => setWorkspace(tab.dataset.workspace));
  });

  $("btn-lang").addEventListener("click", () => applyLanguage(state.lang === "zh" ? "en" : "zh"));
  $("btn-theme").addEventListener("click", () => applyTheme(state.theme === "dark" ? "light" : "dark"));

  $("diff-left").addEventListener("input", refreshDiff);
  $("diff-right").addEventListener("input", refreshDiff);
  ["opt-ws", "opt-case", "opt-trim"].forEach((id) => $(id).addEventListener("change", refreshDiff));

  $("view-side").addEventListener("click", () => {
    state.diffView = "side";
    $("view-side").classList.add("active");
    $("view-inline").classList.remove("active");
    refreshDiff();
  });
  $("view-inline").addEventListener("click", () => {
    state.diffView = "inline";
    $("view-inline").classList.add("active");
    $("view-side").classList.remove("active");
    refreshDiff();
  });

  $("diff-sample").addEventListener("click", () => {
    $("diff-left").value = SAMPLE_DIFF_LEFT;
    $("diff-right").value = SAMPLE_DIFF_RIGHT;
    $("diff-left").scrollTop = 0;
    $("diff-right").scrollTop = 0;
    refreshDiff();
  });
  $("diff-swap").addEventListener("click", () => {
    const left = $("diff-left").value;
    $("diff-left").value = $("diff-right").value;
    $("diff-right").value = left;
    refreshDiff();
  });
  $("diff-clear").addEventListener("click", () => {
    $("diff-left").value = "";
    $("diff-right").value = "";
    refreshDiff();
  });

  $("clean-input").addEventListener("input", refreshClean);
  $("clean-sample").addEventListener("click", () => {
    $("clean-input").value = SAMPLE_CLEAN;
    $("clean-input").scrollTop = 0;
    refreshClean();
  });
  $("clean-reset").addEventListener("click", () => {
    state.pipeline = defaultPipeline();
    renderPipeline();
    refreshClean();
  });
  $("clean-apply").addEventListener("click", () => {
    $("clean-input").value = $("clean-output").value;
    refreshClean();
  });
  $("clean-copy").addEventListener("click", (e) => copyFrom("clean-output", e.currentTarget));
  $("clean-download").addEventListener("click", () => downloadText("cleaned.txt", $("clean-output").value));

  document.querySelectorAll(".subtab").forEach((tab) => {
    tab.addEventListener("click", () => setConvertTab(tab.dataset.convertTab));
  });
  document.querySelectorAll("[data-json-action]").forEach((btn) => {
    btn.addEventListener("click", () => runJsonAction(btn.dataset.jsonAction));
  });
  document.querySelectorAll("[data-table-action]").forEach((btn) => {
    btn.addEventListener("click", () => runTableAction(btn.dataset.tableAction));
  });
  document.querySelectorAll("[data-codec-action]").forEach((btn) => {
    btn.addEventListener("click", () => runCodecAction(btn.dataset.codecAction));
  });
  $("convert-sample").addEventListener("click", () => {
    $("convert-input").value = SAMPLE_JSON;
    setConvertStatus("", "");
  });
  $("table-sample").addEventListener("click", () => {
    $("convert-input").value = SAMPLE_CSV;
    setConvertStatus("", "");
  });
  $("codec-sample").addEventListener("click", () => {
    $("convert-input").value = state.convertTab === "codec" ? SAMPLE_BASE64 : SAMPLE_URL;
    setConvertStatus("", "");
  });
  $("convert-download").addEventListener("click", () => downloadText("converted.txt", $("convert-output").value));
  $("convert-apply").addEventListener("click", () => {
    $("convert-input").value = $("convert-output").value;
  });

  document.querySelectorAll("[data-copy]").forEach((btn) => {
    btn.addEventListener("click", () => copyFrom(btn.dataset.copy, btn));
  });

  bindPipelineEvents();
  bindFileImport();
}

function boot() {
  initTheme();
  bind();
  applyLanguage(state.lang);
  $("diff-left").value = SAMPLE_DIFF_LEFT;
  $("diff-right").value = SAMPLE_DIFF_RIGHT;
  $("clean-input").value = SAMPLE_CLEAN;
  $("convert-input").value = SAMPLE_JSON;
  $("diff-left").scrollTop = 0;
  $("diff-right").scrollTop = 0;
  renderPipeline();
  refreshDiff();
  refreshClean();
}

boot();

// Keep a cloned default available for tests or future persistence.
export { clonePipeline };
