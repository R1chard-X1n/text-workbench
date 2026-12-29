/**
 * UTF-8-safe Base64 and URL encode/decode helpers.
 * Works in browsers and in Node 18+ (TextEncoder, btoa/atob).
 */

function bytesToBinary(bytes) {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return binary;
}

function binaryToBytes(binary) {
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/**
 * Encode a Unicode string as Base64 using UTF-8 bytes.
 * @param {string} text
 * @returns {string}
 */
export function utf8ToBase64(text) {
  const bytes = new TextEncoder().encode(String(text ?? ""));
  return btoa(bytesToBinary(bytes));
}

/**
 * Decode a Base64 string into a Unicode string (UTF-8).
 * Whitespace in the Base64 input is ignored.
 * @param {string} base64
 * @returns {string}
 */
export function base64ToUtf8(base64) {
  const cleaned = String(base64 ?? "").replace(/\s+/g, "");
  if (cleaned === "") return "";
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(cleaned) || cleaned.length % 4 !== 0) {
    const error = new Error("INVALID_BASE64");
    throw error;
  }
  let binary;
  try {
    binary = atob(cleaned);
  } catch {
    const error = new Error("INVALID_BASE64");
    throw error;
  }
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(binaryToBytes(binary));
  } catch {
    const error = new Error("INVALID_UTF8");
    throw error;
  }
}

/**
 * @param {string} text
 * @param {{ plusAsSpace?: boolean }} [options]
 */
export function urlEncode(text, options = {}) {
  const encoded = encodeURIComponent(String(text ?? ""));
  if (options.plusAsSpace) return encoded.replace(/%20/g, "+");
  return encoded;
}

/**
 * @param {string} text
 * @param {{ plusAsSpace?: boolean }} [options]
 */
export function urlDecode(text, options = {}) {
  let source = String(text ?? "");
  if (options.plusAsSpace !== false) source = source.replace(/\+/g, "%20");
  try {
    return decodeURIComponent(source);
  } catch {
    const error = new Error("INVALID_URL_ENCODING");
    throw error;
  }
}
