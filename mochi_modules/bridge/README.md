# mochi_modules/bridge

bridge-v1: the only interface between a LaravelCpp harness and the MochiLara lane.

- `contract/bridge-v1.json` is the source of truth for the envelope shape.
- `bridge.js` implements request/response envelopes, HMAC signature (optional), dispatch through a mochilara app, plus a lane->host client (`createHostClient`) with the same envelope.
- `server.js` exposes `/__mochi/health` and `/__mochi/dispatch` over loopback HTTP.
- No shared state, no shared DB, no shared sessions. Identity is carried by the
  HMAC-signed `x-mochi-*` headers when a secret is configured.

## Two directions

1. Host -> lane: LaravelCpp POSTs an envelope to `http://127.0.0.1:18723/__mochi/dispatch`.
2. Lane -> host: mochi code calls `createHostClient(...).call(envelope)`, which POSTs to
   `http://127.0.0.1:8000/mochi-inbound/dispatch` using the same envelope.

Both sides enforce `bridge-v1` versioning, request ids, and a hop limit (`MAX_HOPS = 4`).

## Error codes

| code | meaning |
|---|---|
| bad_envelope | envelope is not a JSON object |
| bad_version | unsupported bridge version |
| bad_signature | HMAC mismatch |
| bridge_unavailable | transport down (lane/host unreachable) |
| host_unavailable | lane->host transport failure |
| lane_error | handler threw |
| loop_limit | max hop count exceeded |
| (404) | unknown route |

## Hop safety

Every hop increments `hop`. A dispatch refuses when `hop > MAX_HOPS` (HTTP 429 `loop_limit`),
so a mutually recursive host<->lane call chain terminates instead of deadlocking.

## Running

Lane (use a native-module-capable binary):
```
cd E:\bcf\mochilara
E:\bcf\mochiberry\build\mbjs.exe -m scripts/bridge-lane.js  (build_delta copy also works)
```
Host:
```
cd E:\bcf\mochilara-cpp
.\laravelcpp.exe artisan serve --host=127.0.0.1 --port=8000
```

See `docs/mochi-integration.md` in the LaravelCPP fork for the merge playbook.

## P8 context propagation

Host->lane envelopes carry a `context` object (user identity/attributes and
request metadata: method, path, locale). `dispatchEnvelope` forwards it as the
`x-mochi-context` request header (JSON) so lane routes can make decisions.
Lane->host calls re-use the same envelope; hop counting and signatures are
unchanged.
