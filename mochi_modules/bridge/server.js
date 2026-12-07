/**
 * mochi_modules/bridge/server.js — the lane's listener.
 *
 * Serves bridge-v1 on 127.0.0.1:<port> using mochilara's own application and
 * its native HTTP server.  Nothing here knows about LaravelCpp; the harness
 * and this listener only share contract/bridge-v1.json.
 *
 *   startBridge({ port, secret, mount }) -> { app, stop }
 *
 * `mount(app)` is the lane's own JS app (see mochi/app/routes.js).
 */

import { createApplication } from '../../node_modules/mochilara/src/index.js';
import { sleep } from '../../node_modules/mochilara/src/native.js';
import { createBridge, envelopeError, DISPATCH_PATH, HEALTH_PATH } from './bridge.js';

export async function startBridge(options) {
  const opts = options || {};
  const app = createApplication({ debug: !!opts.debug });
  const bridge = createBridge(app, { secret: opts.secret || '' });

  if (typeof opts.mount === 'function') opts.mount(app);

  app.get(HEALTH_PATH, (req, res) => {
    res.status(200).json(bridge.health());
  });

  app.post(DISPATCH_PATH, async (req, res) => {
    const body = req.body;
    const envelope = body && typeof body === 'object' && !body._raw ? body : null;
    if (!envelope) {
      res.status(400).json(envelopeError('', 400, 'bad_envelope', 'expected a bridge envelope JSON object'));
      return;
    }
    const out = await bridge.dispatch(envelope);
    res.status(200);
    res.setHeader('content-type', 'application/json; charset=utf-8');
    res.body = JSON.stringify(out);
  });

  const address = await app.listen(Number(opts.port) || 18724);
  return { app, bridge, address, stop: () => app.stop() };
}

/** Keep a lane process alive; the caller awaits this. */
export async function holdOpen() {
  for (;;) {
    await sleep(250);
  }
}
