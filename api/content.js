/* GET: the published content.  PUT: publish new content as one Git commit.
   The host redeploys the site when the commit lands. */
"use strict";

const crypto = require("crypto");
const lib = require("./_lib");

const DATA_PATH = "assets/js/data.js";
const HEADER = "/* All website content. Written by admin.html; the part after \"window.SITE =\" must stay valid JSON. */\n";
const PREFIX = "window.SITE = ";
const MAX_CONTENT = 1024 * 1024;

const serialize = (data) => HEADER + PREFIX + JSON.stringify(data, null, 2) + ";\n";

function parse(source) {
  try {
    return JSON.parse(source.slice(source.indexOf(PREFIX) + PREFIX.length).trim().replace(/;$/, ""));
  } catch (error) {
    throw new lib.HttpError(500, "The content file (" + DATA_PATH + ") is damaged. Restore an earlier version on GitHub.");
  }
}

async function readPublished() {
  const ref = await lib.github("/git/ref/heads/" + lib.BRANCH);
  const file = await lib.github("/contents/" + DATA_PATH + "?ref=" + ref.object.sha);
  return {
    commit: ref.object.sha,
    version: file.sha,
    data: parse(Buffer.from(file.content, "base64").toString("utf8"))
  };
}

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

/* An uploaded portrait arrives inside the content; store it as a real file. */
function takePortrait(data) {
  if (typeof data.portraitUrl !== "string" || !data.portraitUrl.startsWith("data:")) return null;
  const match = data.portraitUrl.match(/^data:image\/jpeg;base64,([A-Za-z0-9+/]+=*)$/);
  if (!match) throw new lib.HttpError(400, "The portrait photo could not be read. Please choose it again.");
  const hash = crypto.createHash("sha256").update(match[1]).digest("hex").slice(0, 12);
  data.portraitUrl = "assets/img/portrait-" + hash + ".jpg";
  return { path: data.portraitUrl, base64: match[1] };
}

module.exports = lib.route({
  GET: async function (req) {
    lib.requireSession(req);
    const published = await readPublished();
    return { version: published.version, data: published.data };
  },

  PUT: async function (req) {
    lib.requireSession(req);
    const body = lib.readBody(req);
    const data = body.data;
    if (kind(data) !== "object") throw new lib.HttpError(400, "There is no content to publish.");
    const portrait = takePortrait(data);
    if (typeof data.name !== "string" || !data.name.trim()) throw new lib.HttpError(400, "The name cannot be empty.");

    const published = await readPublished();
    if (body.version !== published.version) {
      throw new lib.HttpError(409, "The website was changed somewhere else since you opened the editor.");
    }
    checkShape(data, published.data, "");
    const source = serialize(data);
    if (Buffer.byteLength(source) > MAX_CONTENT) throw new lib.HttpError(413, "There is too much text to publish.");
    if (source === serialize(published.data)) return { version: published.version, data: data };

    const commit = await lib.github("/git/commits/" + published.commit);
    const blob = await lib.github("/git/blobs", { method: "POST", body: { content: source, encoding: "utf-8" } });
    const files = [{ path: DATA_PATH, mode: "100644", type: "blob", sha: blob.sha }];
    if (portrait) {
      const image = await lib.github("/git/blobs", { method: "POST", body: { content: portrait.base64, encoding: "base64" } });
      files.push({ path: portrait.path, mode: "100644", type: "blob", sha: image.sha });
    }
    const tree = await lib.github("/git/trees", { method: "POST", body: { base_tree: commit.tree.sha, tree: files } });
    const created = await lib.github("/git/commits", {
      method: "POST",
      body: { message: "Update website content from the editor", tree: tree.sha, parents: [published.commit] }
    });
    try {
      await lib.github("/git/refs/heads/" + lib.BRANCH, { method: "PATCH", body: { sha: created.sha, force: false } });
    } catch (error) {
      if (error.githubStatus === 422) throw new lib.HttpError(409, "The website was changed somewhere else while publishing.");
      throw error;
    }
    return { version: blob.sha, data: data };
  }
});
