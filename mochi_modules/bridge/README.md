# mochi_modules/bridge

bridge-v1: the only interface between a LaravelCpp harness and the MochiLara lane.

- `contract/bridge-v1.json` is the source of truth for the envelope shape.
- `bridge.js` implements request/response envelopes, HMAC signature (optional), and dispatch through a mochilara app.
- `server.js` exposes `/__mochi/health` and `/__mochi/dispatch` over loopback HTTP.
- No shared state, no shared DB, no shared sessions. Identity is carried by the
  HMAC-signed `x-mochi-*` headers when a secret is configured.

See `docs/mochi-integration.md` in the LaravelCPP fork for the merge playbook.