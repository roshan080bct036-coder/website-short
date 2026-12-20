/* POST: sign in with the admin password.  DELETE: sign out. */
"use strict";

const lib = require("./_lib");

module.exports = lib.route({
  POST: async function (req, res) {
    const password = lib.readBody(req).password;
    if (typeof password !== "string" || !lib.safeEqual(password, process.env.ADMIN_PASSWORD)) {
      await new Promise((resolve) => setTimeout(resolve, 1000)); // slow down guessing
      throw new lib.HttpError(401, "That password is not correct.");
    }
    lib.startSession(res);
    return { ok: true };
  },
  DELETE: async function (req, res) {
    lib.endSession(res);
    return { ok: true };
  }
});
