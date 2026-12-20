/* GET: the published content.  PUT: publish new content. */
"use strict";

const crypto = require("crypto");
const { dangerouslyDeleteByTag } = require("@vercel/functions");
const lib = require("./_lib");
const store = require("./_store");

const MAX_CONTENT = 1024 * 1024;

const kind = (value) => Array.isArray(value) ? "list" : value === null ? "null" : typeof value;

/* The new content must keep the structure the page expects, so a bad request
   cannot blank the public site. List entries are compared with the first
   existing entry. */
function checkShape(next, current, path) {
  if (kind(next) !== kind(current)) throw new lib.HttpError(400, "Unexpected content in \"" + path + "\".");
  if (kind(current) === "list" && current.length) {
    next.forEach((item) => {
      if (kind(item) !== kind(current[0])) throw new lib.HttpError(400, "Unexpected content in \"" + path + "\".");
    });
  }
  if (kind(current) === "object") {
    Object.keys(current).forEach((key) => {
      if (key in next) checkShape(next[key], current[key], path ? path + "." + key : key);
      else if (!path) throw new lib.HttpError(400, "\"" + key + "\" is missing.");
    });
  }
}

/* An uploaded portrait arrives inside the content; store it separately. */
function takePortrait(data) {
  if (typeof data.portraitUrl !== "string" || !data.portraitUrl.startsWith("data:")) return null;
  const match = data.portraitUrl.match(/^data:image\/jpeg;base64,([A-Za-z0-9+/]+=*)$/);
  if (!match) throw new lib.HttpError(400, "The portrait photo could not be read. Please choose it again.");
  const hash = crypto.createHash("sha256").update(match[1]).digest("hex").slice(0, 12);
  data.portraitUrl = "api/photo?id=" + hash;
  return { id: hash, bytes: Buffer.from(match[1], "base64") };
}

module.exports = lib.route({
  GET: async function (req) {
    lib.requireSession(req);
    const published = await store.read();
    return { version: published.version, data: published.data };
  },

  PUT: async function (req) {
    lib.requireSession(req);
    const body = lib.readBody(req);
    const data = body.data;
    if (kind(data) !== "object") throw new lib.HttpError(400, "There is no content to publish.");
    const portrait = takePortrait(data);
    if (typeof data.name !== "string" || !data.name.trim()) throw new lib.HttpError(400, "The name cannot be empty.");

    const published = await store.read();
    if (body.version !== published.version) throw new lib.HttpError(409, store.CONFLICT);
    checkShape(data, published.data, "");
    if (Buffer.byteLength(JSON.stringify(data)) > MAX_CONTENT) throw new lib.HttpError(413, "There is too much text to publish.");

    if (portrait) await store.writePhoto(portrait.id, portrait.bytes);
    const version = await store.write(data, published.version);
    // Without this the public page would keep the old copy until its cache expires.
    await dangerouslyDeleteByTag(store.CACHE_TAG).catch((error) => console.error("Cache purge", error));
    return { version: version, data: data };
  }
});
