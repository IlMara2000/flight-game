// CIRRUS is a static canvas game. This Worker only serves the bundled assets
// from the platform-injected ASSETS binding; no application logic runs here.
export default {
  async fetch(request, env) {
    return env.ASSETS.fetch(request);
  },
};
