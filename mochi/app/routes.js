/**
 * mochi/app/routes.js — the MochiLara lane's own HTTP surface.
 *
 * Imported by tools/mochi-lane.js (and by any test harness) as
 *   import { mount } from '../mochi/app/routes.js';
 *   await startBridge({ port, mount });
 *
 * Nothing here knows about LaravelCpp; the two sides only share
 * contract/bridge-v1.json.
 */
import { healthEnvelope, createHostClient, BRIDGE_VERSION } from '../../mochi_modules/bridge/bridge.js';

export function mount(app) {

  // P8 demo: access decision using host context; calls back to host for a record.
  app.get('/access-demo', async (req, res) => {
    let ctx = {};
    try { ctx = JSON.parse(req.headers['x-mochi-context'] || '{}'); } catch (e) { ctx = {}; }
    const user = (ctx.user && ctx.user.id) ? String(ctx.user.id) : 'anonymous';
    const resource = (req.query && req.query.resource) ? String(req.query.resource) : 'public';
    if (String(resource).startsWith('private-') && user === 'anonymous') {
      return res.status(403).json({ allowed: false, reason: 'authentication required' });
    }
    const client = createHostClient({ host: '127.0.0.1', port: 8000 });
    const rec = await client.call({
      v: BRIDGE_VERSION,
      id: 'lane-' + String(Date.now()),
      method: 'GET',
      path: '/mochi-inbound/record',
      query: 'resource=' + encodeURIComponent(resource),
      body: '',
      hop: 1,
    });
    let record = null;
    try { record = JSON.parse(rec.body); } catch (e) { record = rec.body; }
    res.status(200).json({ allowed: true, resource, user, record, hop: rec.hop });
  });

  // Register the lane->host demo route alongside the lane's own routes.
  app.get('/host-whoami', async (req, res) => {
    const client = createHostClient({ host: '127.0.0.1', port: 8000 });
    const out = await client.call({
      v: BRIDGE_VERSION,
      id: 'lane-' + String(Date.now()),
      method: 'POST',
      path: '/mochi-inbound/whoami',
      body: '',
    });
    res.status(Number(out.status) || 200).json(out);
  });
  // A small, deterministic echo so the conformance suite can round-trip a body.
  app.post('/echo', (req, res) => {
    let body = req.body;
    if (typeof body !== 'string') {
      try { body = JSON.stringify(body === undefined || body === null ? {} : body); }
      catch (e) { body = ''; }
    }
    res.status(200).json({ echoed: body });
  });

  // Identity is carried by the bridge header, not by this route.
  app.get('/whoami', (req, res) => {
    res.status(200).json({ service: 'mochilara', lane: true });
  });
}
export default mount;
