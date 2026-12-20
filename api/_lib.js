/* Shared helpers for the admin API (Vercel serverless functions).
   Files starting with "_" are not exposed as URLs.

   ADMIN_PASSWORD (Vercel > Project > Settings > Environment Variables) is the
   password for admin.html, at least 12 characters. Storage access is provided
   by the Blob store connected to the project.                                */
"use strict";

const crypto = require("crypto");

const COOKIE = "portfolio_admin";
const SESSION_SECONDS = 7 * 24 * 60 * 60;
const MIN_PASSWORD = 12;

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function requireConfig() {
  const password = process.env.ADMIN_PASSWORD || "";
  if (password.length < MIN_PASSWORD) {
    throw new HttpError(503, "The editor is not set up yet. ADMIN_PASSWORD (at least " +
      MIN_PASSWORD + " characters) must be added in the hosting settings.");
  }
}

/* Sessions are signed, not stored. Changing the password signs everyone out. */
function sign(value) {
  return crypto.createHmac("sha256", process.env.ADMIN_PASSWORD).update(value).digest("hex");
}

function safeEqual(a, b) {
  const digest = (value) => crypto.createHash("sha256").update(String(value)).digest();
  return crypto.timingSafeEqual(digest(a), digest(b));
}

function setCookie(res, value, maxAge) {
  res.setHeader("Set-Cookie", COOKIE + "=" + value + "; Path=/api; HttpOnly; Secure; SameSite=Strict; Max-Age=" + maxAge);
}

function startSession(res) {
  const expires = String(Math.floor(Date.now() / 1000) + SESSION_SECONDS);
  setCookie(res, expires + "." + sign(expires), SESSION_SECONDS);
}

function endSession(res) { setCookie(res, "", 0); }

function requireSession(req) {
  const match = (req.headers.cookie || "").match(new RegExp("(?:^|;\\s*)" + COOKIE + "=(\\d+)\\.([0-9a-f]+)"));
  if (!match || !safeEqual(match[2], sign(match[1])) || Number(match[1]) < Date.now() / 1000) {
    throw new HttpError(401, "Please sign in.");
  }
}

/* Writes must come from this site's own pages. */
function requireSameOrigin(req) {
  let host = "";
  try { host = new URL(req.headers.origin).host; } catch (error) { /* missing or malformed */ }
  if (!host || host !== req.headers.host) throw new HttpError(403, "Request blocked.");
}

function readBody(req) {
  let body;
  try { body = req.body; } catch (error) { throw new HttpError(400, "The request could not be read."); }
  if (!body || typeof body !== "object") throw new HttpError(400, "The request could not be read.");
  return body;
}

/* Wraps a handler: maps methods, never caches, turns errors into JSON. */
function route(methods) {
  return async function (req, res) {
    res.setHeader("Cache-Control", "no-store");
    try {
      const handler = methods[req.method];
      if (!handler) throw new HttpError(405, "Method not allowed.");
      requireConfig();
      if (req.method !== "GET") requireSameOrigin(req);
      res.status(200).json(await handler(req, res));
    } catch (error) {
      if (!(error instanceof HttpError)) console.error(error);
      res.status(error.status || 500).json({ error: error instanceof HttpError ? error.message : "Something went wrong. Please try again." });
    }
  };
}

module.exports = {
  HttpError, safeEqual, startSession, endSession, requireSession, readBody, route
};
