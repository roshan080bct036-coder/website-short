/* Public: the published content as a script for index.html. Cached by the CDN
   until the next publish clears it. */
"use strict";

const store = require("./_store");

module.exports = async function (req, res) {
  res.setHeader("Content-Type", "text/javascript; charset=utf-8");
  try {
    const published = await store.read();
    res.setHeader("Cache-Control", "public, max-age=0, must-revalidate");
    res.setHeader("Vercel-CDN-Cache-Control", "max-age=3600");
    res.setHeader("Vercel-Cache-Tag", store.CACHE_TAG);
    res.status(200).send("window.SITE = Object.assign(window.SITE || {}, " + JSON.stringify(published.data) + ");\n");
  } catch (error) {
    res.setHeader("Cache-Control", "no-store");
    res.status(502).send("/* content unavailable */\n");
  }
};
