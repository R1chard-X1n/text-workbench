import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { utf8ToBase64, base64ToUtf8, urlEncode, urlDecode } from "../src/encoding.js";

describe("UTF-8 Base64", () => {
  it("round-trips ASCII and Chinese", () => {
    const samples = ["hello", "文本工作台", "emoji 🚀 mixed", ""];
    for (const sample of samples) {
      assert.equal(base64ToUtf8(utf8ToBase64(sample)), sample);
    }
  });

  it("is UTF-8 safe unlike naive btoa", () => {
    const encoded = utf8ToBase64("文本");
    assert.equal(encoded, Buffer.from("文本", "utf8").toString("base64"));
    assert.throws(() => btoa("文本"));
  });

  it("ignores whitespace and rejects invalid input", () => {
    const encoded = utf8ToBase64("offline");
    const spaced = encoded.slice(0, 4) + "\n" + encoded.slice(4);
    assert.equal(base64ToUtf8(spaced), "offline");
    assert.throws(() => base64ToUtf8("@@@"), /INVALID_BASE64/);
    assert.throws(() => base64ToUtf8("abc"), /INVALID_BASE64/);
  });
});

describe("URL helpers", () => {
  it("encodes and decodes unicode query strings", () => {
    const raw = "文本对比 & 清洗";
    const encoded = urlEncode(raw);
    assert.equal(encoded.includes("%"), true);
    assert.equal(urlDecode(encoded), raw);
  });

  it("treats + as space by default", () => {
    assert.equal(urlDecode("a+b"), "a b");
    assert.equal(urlDecode("a+b", { plusAsSpace: false }), "a+b");
  });

  it("rejects malformed sequences", () => {
    assert.throws(() => urlDecode("%E0%A4%A"), /INVALID_URL_ENCODING/);
  });
});
