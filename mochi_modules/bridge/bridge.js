/**
 * mochi_modules/bridge/bridge.js — bridge-v1 (see contract/bridge-v1.json).
 *
 * The only thing that crosses the boundary between a LaravelCpp harness and
 * the MochiLara lane is one JSON envelope.  This module turns an envelope into
 * a mochilara Request/Response round trip and back; it owns no sockets and no
 * framework code, so it is testable with a bare app.
 *
 *   const bridge = createBridge(app, { secret: '...' });
 *   const out = await bridge.dispatch(inEnvelope);   // -> response envelope
 */

import { Request, Response, BufferLength } from '../../node_modules/mochilara/src/http.js';
import { sha256, hmacSha256, timingSafeEqual } from '../../node_modules/mochilara/src/hash.js';
import { Http } from '../../node_modules/mochilara/src/http-client.js';

export const BRIDGE_VERSION = 1;
export const DISPATCH_PATH = '/__mochi/dispatch';
export const HEALTH_PATH = '/__mochi/health';
export const VERSION_HEADER = 'x-mochi-bridge';
export const TIMESTAMP_HEADER = 'x-mochi-timestamp';
export const SIGNATURE_HEADER = 'x-mochi-signature';

export const MAX_HOPS = 4;
export const HOST_DEFAULT_PORT = 8000;
export const INBOUND_DISPATCH_PATH = '/mochi-inbound/dispatch';

/**
 * "<timestamp>\n<METHOD>\n<path>\n<sha256hex(body)>" — the exact bytes both
 * sides sign, so a header, a method or a body swap is detectable.
 */
export function signaturePayload(timestamp, method, path, body) {
  return [
    String(timestamp),
    String(method || 'GET').toUpperCase(),
    String(path || '/'),
    sha256(String(body === undefined || body === null ? '' : body)),
  ].join('\n');
}

export function sign(secret, timestamp, method, path, body) {
  return hmacSha256(String(secret), signaturePayload(timestamp, method, path, body));
}

export function verify(secret, timestamp, method, path, body, signature) {
  if (!signature) return false;
  const expected = sign(secret, timestamp, method, path, body);
  return timingSafeEqual(String(expected), String(signature)) === true;
}

/** Error envelope; `bridge_unavailable` is what a stopped lane looks like. */
export function envelopeError(id, status, code, message) {
  return {
    v: BRIDGE_VERSION,
    id: String(id === undefined || id === null ? '' : id),
    status: Number(status) || 500,
    headers: { 'content-type': 'application/json; charset=utf-8' },
    body: JSON.stringify({ error: String(code), message: String(message || '') }),
  };
}

export function healthEnvelope(app, options) {
  const opts = options || {};
  const routes = app && app.router && Array.isArray(app.router.routes) ? app.router.routes.length : 0;
  return {
    v: BRIDGE_VERSION,
    service: 'mochilara',
    status: 'ok',
    routes,
    engine: opts.engine || 'mbjs',
  };
}

function lowerHeaders(headers) {
  const out = {};
  for (const key of Object.keys(headers || {})) out[String(key).toLowerCase()] = String(headers[key]);
  return out;
}

/** Run one envelope through the app.  Never throws: failures become 5xx envelopes. */
export async function dispatchEnvelope(app, envelope, options) {
  const opts = options || {};
  if (!envelope || typeof envelope !== 'object') {
    return envelopeError('', 400, 'bad_envelope', 'envelope must be a JSON object');
  }
  const id = envelope.id === undefined || envelope.id === null ? '' : String(envelope.id);
  if (Number(envelope.v) !== BRIDGE_VERSION) {
    return envelopeError(id, 400, 'bad_version', 'unsupported bridge version: ' + String(envelope.v));
  }
  const hop = Number(envelope.hop) || 0;
  if (hop > MAX_HOPS) {
    return envelopeError(id, 429, 'loop_limit', 'max hop count exceeded');
  }
  const method = String(envelope.method || 'GET').toUpperCase();
  const path = String(envelope.path || '/');
  const query = String(envelope.query || '');
  const body = String(envelope.body === undefined || envelope.body === null ? '' : envelope.body);
  const headers = lowerHeaders(envelope.headers);
  if (envelope.context !== undefined && envelope.context !== null) {
    if (headers['x-mochi-context'] === undefined) {
      try { headers['x-mochi-context'] = JSON.stringify(envelope.context); }
      catch (e) { headers['x-mochi-context'] = String(envelope.context); }
    }
  }

  if (opts.secret) {
    const ok = verify(
      opts.secret,
      headers[TIMESTAMP_HEADER] || '',
      method,
      path,
      body,
      headers[SIGNATURE_HEADER] || ''
    );
    if (!ok) return envelopeError(id, 401, 'bad_signature', 'signature mismatch');
  }

  const wireHeaders = Object.assign({ host: opts.host || 'mochi-lane' }, headers);
  if (!wireHeaders['content-type'] && !wireHeaders['Content-Type']) {
    const trimmed = body.trim();
    if (trimmed.startsWith('{') || trimmed.startsWith('[')) wireHeaders['content-type'] = 'application/json';
  }
  wireHeaders['content-length'] = String(BufferLength(body));
  const target = query ? path + '?' + query : path;
  let raw = method + ' ' + target + ' HTTP/1.1\r\n';
  for (const key of Object.keys(wireHeaders)) raw += key + ': ' + wireHeaders[key] + '\r\n';
  raw += '\r\n' + body;

  const res = new Response();
  try {
    await app.handle(new Request(raw), res);
  } catch (e) {
    return envelopeError(id, 500, 'lane_error', String((e && e.message) || e));
  }

  return {
    v: BRIDGE_VERSION,
    id,
    status: Number(res.statusCode) || 200,
    headers: lowerHeaders(res.headers),
    body: String(res.body === undefined || res.body === null ? '' : res.body),
  };
}

/**
 * `createBridge` binds the envelope helpers to one app instance.  `secret` is
 * optional: without it the lane runs unsigned (loopback development only).
 */
export function createBridge(app, options) {
  const opts = options || {};
  return {
    version: BRIDGE_VERSION,
    health() {
      return healthEnvelope(app, opts);
    },
    dispatch(envelope) {
      return dispatchEnvelope(app, envelope, opts);
    },
  };
}

/** Transport abstraction used in both directions (lane<->host). */
export class InProcessHostTransport {
  constructor(dispatchFn) {
    this.dispatchFn = dispatchFn;
  }
  async send(envelope) {
    return await this.dispatchFn(envelope);
  }
}

export class HttpHostTransport {
  constructor(options) {
    this.options = options || {};
  }
  async send(envelope) {
    const opts = this.options || {};
    const host = opts.host || '127.0.0.1';
    const port = opts.port || HOST_DEFAULT_PORT;
    const url = 'http://' + host + ':' + port + INBOUND_DISPATCH_PATH;
    const res = Http.post(url, envelope);
    if (res.failed()) {
      throw new Error('host answered HTTP ' + res.status);
    }
    const parsed = res.json();
    if (!parsed || typeof parsed !== 'object') {
      throw new Error('host returned non-JSON');
    }
    return parsed;
  }
}

export function createHostClient(options) {
  const opts = options || {};
  const transport = opts.transport || new HttpHostTransport(opts);
  const maxHops = Number(opts.maxHops) || MAX_HOPS;
  const secret = opts.secret || '';
  return {
    maxHops,
    async call(envelope) {
      const env = envelope && typeof envelope === 'object' ? envelope : {};
      const id = env.id === undefined || env.id === null ? '' : String(env.id);
      if (Number(env.v) !== BRIDGE_VERSION) {
        return envelopeError(id, 400, 'bad_version', 'unsupported bridge version: ' + String(env.v));
      }
      const method = String(env.method || 'GET').toUpperCase();
      const path = String(env.path || '/');
      const body = String(env.body === undefined || env.body === null ? '' : env.body);
      const currentHop = Number(env.hop) || 0;
      if (currentHop >= maxHops) {
        return envelopeError(id, 429, 'loop_limit', 'max hop count exceeded');
      }
      const outgoing = Object.assign({}, env, {
        v: BRIDGE_VERSION,
        id,
        method,
        path,
        body,
        hop: currentHop + 1,
      });
      if (secret) {
        const ts = String(Date.now());
        outgoing.headers = Object.assign({}, outgoing.headers || {});
        outgoing.headers[TIMESTAMP_HEADER] = ts;
        outgoing.headers[SIGNATURE_HEADER] = sign(secret, ts, method, path, body);
        outgoing.headers[VERSION_HEADER] = String(BRIDGE_VERSION);
      }
      try {
        const reply = await transport.send(outgoing);
        if (!reply || typeof reply !== 'object') {
          return envelopeError(id, 503, 'host_unavailable', 'empty reply from host');
        }
        if (Number(reply.v) !== BRIDGE_VERSION) {
          return envelopeError(id, 400, 'bad_version', 'unsupported host reply version: ' + String(reply.v));
        }
        return reply;
      } catch (e) {
        return envelopeError(id, 503, 'host_unavailable', String((e && e.message) || e));
      }
    },
  };
}
