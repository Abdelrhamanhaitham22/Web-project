import { randomBytes, scrypt as scryptCallback, timingSafeEqual, createHmac } from "node:crypto";
import { promisify } from "node:util";
import { env } from "../config/env.js";

const scrypt = promisify(scryptCallback);
const cookieName = "bookstore_session";
const csrfCookieName = "bookstore_csrf";

export async function hashPassword(password) {
  const salt = randomBytes(16);
  const derivedKey = await scrypt(password, salt, 64, { N: 16384, r: 8, p: 1 });
  return `scrypt$16384$8$1$${salt.toString("base64url")}$${derivedKey.toString("base64url")}`;
}

export async function verifyPassword(password, encoded) {
  const [algorithm, n, r, p, saltText, keyText] = (encoded || "").split("$");
  if (algorithm !== "scrypt" || !saltText || !keyText) return false;
  const expected = Buffer.from(keyText, "base64url");
  const actual = await scrypt(password, Buffer.from(saltText, "base64url"), expected.length, {
    N: Number(n), r: Number(r), p: Number(p),
  });
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

function sign(payload) {
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const signature = createHmac("sha256", env.jwtSecret).update(`${header}.${body}`).digest("base64url");
  return `${header}.${body}.${signature}`;
}

export function createSession(user) {
  const now = Math.floor(Date.now() / 1000);
  return sign({ sub: user.id, role: user.role, ver: user.tokenVersion || 0, iat: now, exp: now + 7 * 86400 });
}

export function readSession(token) {
  try {
    const [header, body, signature] = token.split(".");
    const expected = createHmac("sha256", env.jwtSecret).update(`${header}.${body}`).digest();
    const received = Buffer.from(signature, "base64url");
    if (received.length !== expected.length || !timingSafeEqual(received, expected)) return null;
    const parsedHeader = JSON.parse(Buffer.from(header, "base64url").toString("utf8"));
    const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
    if (parsedHeader.alg !== "HS256" || !payload.sub || payload.exp <= Date.now() / 1000) return null;
    return payload;
  } catch {
    return null;
  }
}

export function setSessionCookies(res, token) {
  const options = { httpOnly: true, secure: env.isProduction, sameSite: "strict", path: "/", maxAge: env.sessionDurationMs };
  res.cookie(cookieName, token, options);
  res.cookie(csrfCookieName, randomBytes(32).toString("hex"), {
    httpOnly: false, secure: env.isProduction, sameSite: "strict", path: "/", maxAge: env.sessionDurationMs,
  });
}

export function clearSessionCookies(res) {
  const options = { secure: env.isProduction, sameSite: "strict", path: "/" };
  res.clearCookie(cookieName, { ...options, httpOnly: true });
  res.clearCookie(csrfCookieName, options);
}

export function passwordsMatch(a, b) {
  const first = Buffer.from(a || "");
  const second = Buffer.from(b || "");
  return first.length === second.length && timingSafeEqual(first, second);
}
