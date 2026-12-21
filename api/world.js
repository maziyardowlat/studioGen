import { world } from "../server/world.js";
import { publicRequest, hostedEnv } from "../server/hosted.js";

// Hosted charts are returned to the caller and saved in their browser.
// Never look up private recording hashes in a shared filesystem.
export default {
  fetch(request) {
    return world(publicRequest(request), {
      ...hostedEnv(),
      GEMINI_API_KEY: process.env.GEMINI_API_KEY,
      GEMINI_INVITE_CODES: process.env.GEMINI_INVITE_CODES,
    });
  },
};
