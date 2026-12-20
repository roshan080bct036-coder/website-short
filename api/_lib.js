/* Shared helpers for the admin API (Vercel serverless functions).
   Files starting with "_" are not exposed as URLs.

   Environment variables (Vercel > Project > Settings > Environment Variables):
     ADMIN_PASSWORD  password for admin.html, at least 12 characters
     GITHUB_TOKEN    fine-grained token: this repository only, Contents read/write
     GITHUB_REPO     optional, "owner/name"
     GITHUB_BRANCH   optional, defaults to "main"                              */
"use strict";

const crypto = require("crypto");

const REPO = process.env.GITHUB_REPO || "roshan080bct036-coder/website-short";
const BRANCH = process.env.GITHUB_BRANCH || "main";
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
  if (password.length < MIN_PASSWORD || !process.env.GITHUB_TOKEN) {
    throw new HttpError(503, "The editor is not set up yet. ADMIN_PASSWORD (at least " +
      MIN_PASSWORD + " characters) and GITHUB_TOKEN must be added in the hosting settings.");
  }
}

/* Sessions are signed, not stored. Changing the password or the GitHub token
   signs everyone out. */
function sign(value) {
  const key = process.env.GITHUB_TOKEN + "\n" + process.env.ADMIN_PASSWORD;
  return crypto.createHmac("sha256", key).update(value).digest("hex");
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

async function github(path, options) {
  const response = await fetch("https://api.github.com/repos/" + REPO + path, {
    method: (options && options.method) || "GET",
    headers: {
      Authorization: "Bearer " + process.env.GITHUB_TOKEN,
      Accept: "application/vnd.github+json",
      "Content-Type": "application/json",
      "User-Agent": "portfolio-editor",
      "X-GitHub-Api-Version": "2022-11-28"
    },
    body: options && options.body ? JSON.stringify(options.body) : undefined,
    cache: "no-store"
  });
  if (!response.ok) {
    console.error("GitHub", response.status, path, (await response.text()).slice(0, 300));
    const error = new HttpError(502, [401, 403, 404].includes(response.status)
      ? "The editor could not access the website files on GitHub. The GitHub token may have expired."
      : "GitHub is not responding properly. Please try again in a minute.");
    error.githubStatus = response.status;
    throw error;
  }
  return response.json();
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
  BRANCH, HttpError, safeEqual, startSession, endSession, requireSession, readBody, github, route
};
