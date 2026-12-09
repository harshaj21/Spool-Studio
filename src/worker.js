import { geminiToken, geminiFinalize } from "./gemini-token.js";
import { archive } from "./archive.js";
export default {
  async fetch(request, env) {
    if (new URL(request.url).pathname === "/api/gemini/finalize") return geminiFinalize(request, env, env.DB);
    if (new URL(request.url).pathname === "/api/gemini/token") return geminiToken(request, env, env.DB);
    if (new URL(request.url).pathname === "/api/transcripts")
      return archive(request, env.DB);
    return env.ASSETS.fetch(request);
  },
};
