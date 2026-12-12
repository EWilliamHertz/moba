/**
 * Cloudflare Worker for the public preview. The game is a static build, so the
 * worker only hands each request to the asset server; `spa` in the manifest
 * sends unknown paths to index.html.
 */
export default {
  async fetch(request, env) {
    return env.ASSETS.fetch(request);
  },
};
