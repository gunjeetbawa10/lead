const COOKIE = "leadpro_site";
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

function b64urlEncode(bytes) {
  let bin = "";
  const u8 = new Uint8Array(bytes);
  for (let i = 0; i < u8.length; i++) bin += String.fromCharCode(u8[i]);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/u, "");
}

function b64urlDecodeToBytes(s) {
  const pad = 4 - (s.length % 4 || 4);
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat(pad === 4 ? 0 : pad);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function b64urlEncodeString(str) {
  return b64urlEncode(new TextEncoder().encode(str));
}

function b64urlDecodeToString(s) {
  return new TextDecoder().decode(b64urlDecodeToBytes(s));
}

async function importHmacKey(secret) {
  const material = new TextEncoder().encode(secret);
  const hash = await crypto.subtle.digest("SHA-256", material);
  return crypto.subtle.importKey("raw", hash, { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

export async function createSessionToken(secret) {
  const exp = Date.now() + MAX_AGE_MS;
  const payload = JSON.stringify({ exp });
  const key = await importHmacKey(secret);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payload));
  return `${b64urlEncodeString(payload)}.${b64urlEncode(sig)}`;
}

export async function verifySessionToken(token, secret) {
  if (!token || !secret) return false;
  const i = token.lastIndexOf(".");
  if (i <= 0) return false;
  const payloadB64 = token.slice(0, i);
  const sigB64 = token.slice(i + 1);
  let payload;
  try {
    payload = b64urlDecodeToString(payloadB64);
  } catch {
    return false;
  }
  const key = await importHmacKey(secret);
  let sigBytes;
  try {
    sigBytes = b64urlDecodeToBytes(sigB64);
  } catch {
    return false;
  }
  const ok = await crypto.subtle.verify(
    "HMAC",
    key,
    sigBytes,
    new TextEncoder().encode(payload)
  );
  if (!ok) return false;
  try {
    const { exp } = JSON.parse(payload);
    return typeof exp === "number" && exp > Date.now();
  } catch {
    return false;
  }
}

export function sessionCookieName() {
  return COOKIE;
}

export function signingSecretFromEnv() {
  return (
    process.env.DASHBOARD_AUTH_SECRET ||
    process.env.DASHBOARD_PASSWORD ||
    ""
  );
}
