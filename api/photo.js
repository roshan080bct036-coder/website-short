/* Public: an uploaded portrait. The id is a hash of the image, so it never changes. */
"use strict";

const store = require("./_store");

module.exports = async function (req, res) {
  const id = new URL(req.url, "http://localhost").searchParams.get("id") || "";
  try {
    const photo = /^[0-9a-f]{12}$/.test(id) ? await store.readPhoto(id) : null;
    if (!photo) return res.status(404).send("Not found");
    res.setHeader("Content-Type", "image/jpeg");
    res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
    res.status(200).send(photo);
  } catch (error) {
    res.setHeader("Cache-Control", "no-store");
    res.status(502).send("Unavailable");
  }
};
