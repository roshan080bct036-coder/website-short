/* Reads and writes the website content in the project's private Blob store.
     content.json        what visitors see
     history/<time>.json a copy of every published version
     photos/<id>.jpg     uploaded portraits                                   */
"use strict";

const fs = require("fs");
const path = require("path");
const blob = require("@vercel/blob");
const lib = require("./_lib");

const CONTENT = "content.json";
const CACHE_TAG = "site-content";
const CONFLICT = "The website was changed somewhere else since you opened the editor.";
const ACCESS = { access: "private" };

/* Reads can return the weak form (W/"abc") of the ETag that a write returned
   ("abc"); ifMatch accepts only the strong form. */
const strongEtag = (etag) => etag.replace(/^W\//, "");

async function storage(action) {
  try { return await action(); } catch (error) {
    if (error instanceof lib.HttpError) throw error;
    console.error("Storage", error);
    throw new lib.HttpError(502, "The website storage is not responding. Please try again in a minute.");
  }
}

/* Until the first publish, the content is the file shipped with the site. */
function initialContent() {
  const source = fs.readFileSync(path.join(__dirname, "..", "assets", "js", "data.js"), "utf8");
  const prefix = "window.SITE = ";
  return JSON.parse(source.slice(source.indexOf(prefix) + prefix.length).trim().replace(/;$/, ""));
}

function read() {
  return storage(async () => {
    const file = await blob.get(CONTENT, { ...ACCESS, useCache: false });
    if (!file) return { version: "initial", data: initialContent() };
    return { version: strongEtag(file.blob.etag), data: await new Response(file.stream).json() };
  });
}

function write(data, version) {
  return storage(async () => {
    const body = JSON.stringify(data);
    const options = { ...ACCESS, contentType: "application/json", addRandomSuffix: false };
    let saved;
    try {
      saved = await blob.put(CONTENT, body, version === "initial"
        ? options : { ...options, allowOverwrite: true, ifMatch: version });
    } catch (error) {
      const now = await blob.get(CONTENT, { ...ACCESS, useCache: false });
      if (now && strongEtag(now.blob.etag) !== version) throw new lib.HttpError(409, CONFLICT);
      throw error;
    }
    await blob.put("history/" + new Date().toISOString() + ".json", body, options)
      .catch((error) => console.error("History copy", error)); // already published
    return strongEtag(saved.etag);
  });
}

function writePhoto(id, bytes) {
  return storage(() => blob.put("photos/" + id + ".jpg", bytes,
    { ...ACCESS, contentType: "image/jpeg", addRandomSuffix: false, allowOverwrite: true }));
}

function readPhoto(id) {
  return storage(async () => {
    const file = await blob.get("photos/" + id + ".jpg", ACCESS);
    return file && Buffer.from(await new Response(file.stream).arrayBuffer());
  });
}

module.exports = { CACHE_TAG, CONFLICT, read, write, writePhoto, readPhoto };
