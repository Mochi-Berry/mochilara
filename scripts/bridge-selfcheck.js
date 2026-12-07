/**
 * scripts/bridge-selfcheck.js — proves bridge-v1 against a real mochilara app.
 *
 *   mbjs.exe --std -m scripts/bridge-selfcheck.js
 *
 * No sockets: the envelope is dispatched straight into Application::handle,
 * so a failure here is a contract bug, not a networking one.
 */

import * as std from 'mbjs:std';
import { createApplication } from '../node_modules/mochilara/src/index.js';
import {
  BRIDGE_VERSION,
  DISPATCH_PATH,
  HEALTH_PATH,
  SIGNATURE_HEADER,
  TIMESTAMP_HEADER,
  MAX_HOPS,
  createBridge,
  createHostClient,
  InProcessHostTransport,
  dispatchEnvelope,
  envelopeError,
  sign,
} from '../mochi_modules/bridge/bridge.js';

let passed = 0;
let failed = 0;

function check(name, cond, detail) {
  if (cond) {
    passed++;
    console.log('ok   ' + name);
  } else {
    failed++;
    console.log('FAIL ' + name + (detail === undefined ? '' : '  ' + String(detail)));
  }
}

const app = createApplication({ debug: true });
app.get('/', (req, res) => res.json({ route: 'home' }));
app.get('/hello/:name', (req, res) => res.json({ hello: req.params.name }));
app.post('/echo', (req, res) => res.json({ echo: req.body }));

app.get('/access-demo', async (req, res) => {
  let ctx = {};
  try { ctx = JSON.parse(req.headers['x-mochi-context'] || '{}'); } catch (e) { ctx = {}; }
  const user = (ctx.user && ctx.user.id) ? String(ctx.user.id) : 'anonymous';
  const resource = (req.query && req.query.resource) ? String(req.query.resource) : 'public';
  if (String(resource).startsWith('private-') && user === 'anonymous') {
    return res.status(403).json({ allowed: false, reason: 'authentication required' });
  }
  const rec = await hostClient.call({ v: BRIDGE_VERSION, id: 'lane-' + String(Date.now()), method: 'POST', path: '/mochi-inbound/record', headers: { 'content-type': 'application/json' }, body: '' });
  let record = null;
  try { record = JSON.parse(rec.body); } catch (e) { record = rec.body; }
  res.status(200).json({ allowed: true, resource, user, record });
});

// The lane is unsigned unless MOCHI_BRIDGE_SECRET is configured, so the
// happy-path checks use a secretless bridge and the signature checks use a
// guarded one.
const hostApp = createApplication({ debug: true });
hostApp.post('/mochi-inbound/whoami', (req, res) => res.json({ service: 'laravelcpp', host: true }));
hostApp.post('/mochi-inbound/echo', (req, res) => {
  let body = req.body;
  if (typeof body !== 'string') {
    try { body = JSON.stringify(body === undefined || body === null ? {} : body); }
    catch (e) { body = ''; }
  }
  res.status(200).json({ echoed: body });
});

hostApp.post('/mochi-inbound/record', (req, res) => {
  const resource = (req.query && req.query.resource) ? String(req.query.resource) : 'public';
  res.status(200).json({ id: 'rec-1', owner: 'host', value: 'host-owned record', resource });
});

const hostTransport = new InProcessHostTransport((env) => dispatchEnvelope(hostApp, env, { secret: 'host-secret' }));
const hostClient = createHostClient({ transport: hostTransport, secret: 'host-secret', maxHops: MAX_HOPS });
const hostClientBadSecret = createHostClient({ transport: hostTransport, secret: 'wrong', maxHops: MAX_HOPS });
const downTransport = { async send() { throw new Error('connection refused'); } };
const downClient = createHostClient({ transport: downTransport, maxHops: MAX_HOPS });

const bridge = createBridge(app);
const guarded = createBridge(app, { secret: 'selfcheck-secret' });

// 1. the contract file and the code agree
let contract = null;
try {
  contract = JSON.parse(std.loadFile('mochi_modules/bridge/contract/bridge-v1.json'));
} catch (e) {
  contract = null;
}
check('contract file loads', !!contract);
check('contract version matches code', !!contract && Number(contract.version) === BRIDGE_VERSION);
check(
  'contract dispatch path matches code',
  !!contract && contract.transport && contract.transport.dispatch_path === DISPATCH_PATH
);
check(
  'contract health path matches code',
  !!contract && contract.transport && contract.transport.health_path === HEALTH_PATH
);
check('contract signature header matches code', !!contract && contract.signature &&
  contract.signature.headers.signature === SIGNATURE_HEADER);

// 2. health
const health = bridge.health();
check('health version', health.v === BRIDGE_VERSION);
check('health service', health.service === 'mochilara');
check('health routes counted', health.routes === 4, 'routes=' + health.routes);

// 3. a happy GET
const hello = await bridge.dispatch({ v: 1, id: 'a1', method: 'GET', path: '/hello/berry', headers: {} });
check('GET status 200', hello.status === 200, 'status=' + hello.status);
check('GET echoes id', hello.id === 'a1');
check('GET body', String(hello.body).includes('"hello":"berry"'), hello.body);

// 4. query string reaches the handler
const home = await bridge.dispatch({ v: 1, id: 'a2', method: 'GET', path: '/', query: 'x=1', headers: {} });
check('query accepted', home.status === 200, home.body);

// 5. JSON POST body
const echo = await bridge.dispatch({
  v: 1, id: 'a3', method: 'POST', path: '/echo',
  headers: { 'content-type': 'application/json' },
  body: '{"a":1}',
});
check('POST status 200', echo.status === 200, echo.body);
check('POST body parsed', String(echo.body).includes('"a":1'), echo.body);

// 6. missing route is the app's 404, not a bridge error
const missing = await bridge.dispatch({ v: 1, id: 'a4', method: 'GET', path: '/nope', headers: {} });
check('missing route answers 404', missing.status === 404, 'status=' + missing.status);

// 7. version gate
const wrong = await bridge.dispatch({ v: 99, id: 'a5', method: 'GET', path: '/', headers: {} });
check('bad version answers 400', wrong.status === 400, 'status=' + wrong.status);
check('bad version code', String(wrong.body).includes('bad_version'), wrong.body);

// 8. signature: signed accepted, tampered rejected
const body = '{"a":2}';
const ts = String(Date.now());
const signedHeaders = {
  'content-type': 'application/json',
  [TIMESTAMP_HEADER]: ts,
  [SIGNATURE_HEADER]: sign('selfcheck-secret', ts, 'POST', '/echo', body),
};
const signed = await guarded.dispatch({
  v: 1, id: 'a6', method: 'POST', path: '/echo', headers: signedHeaders, body,
});
check('signed request accepted', signed.status === 200, signed.body);

const tampered = await guarded.dispatch({
  v: 1, id: 'a7', method: 'POST', path: '/echo', headers: signedHeaders, body: '{"a":3}',
});
check('tampered body rejected', tampered.status === 401, 'status=' + tampered.status);
check('tampered code', String(tampered.body).includes('bad_signature'), tampered.body);

const unsigned = await guarded.dispatch({ v: 1, id: 'a8', method: 'GET', path: '/', headers: {} });
check('unsigned request rejected when a secret is set', unsigned.status === 401, 'status=' + unsigned.status);

// 9. error envelope shape
const err = envelopeError('e1', 503, 'bridge_unavailable', 'lane down');
check('error envelope status', err.status === 503);
check('error envelope body', String(err.body).includes('bridge_unavailable'), err.body);

// 10. lane -> host: happy path
const hostWhoami = await hostClient.call({ v: BRIDGE_VERSION, id: 'h1', method: 'POST', path: '/mochi-inbound/whoami', headers: {}, body: '' });
check('lane->host whoami status 200', hostWhoami.status === 200, hostWhoami.body);
check('lane->host whoami body', String(hostWhoami.body).includes('laravelcpp'), hostWhoami.body);

const hostEcho = await hostClient.call({ v: BRIDGE_VERSION, id: 'h2', method: 'POST', path: '/mochi-inbound/echo', headers: { 'content-type': 'application/json' }, body: '{"a":1}' });
check('lane->host echo status 200', hostEcho.status === 200, hostEcho.body);
check('lane->host echo body', String(hostEcho.body).includes('echoed'), hostEcho.body);

// 11. lane -> host: bad version
const hostBadVer = await hostClient.call({ v: 99, id: 'h3', method: 'POST', path: '/mochi-inbound/whoami', headers: {}, body: '' });
check('lane->host bad version 400', hostBadVer.status === 400, hostBadVer.body);
check('lane->host bad version code', String(hostBadVer.body).includes('bad_version'), hostBadVer.body);

// 12. lane -> host: unknown route
const hostMissing = await hostClient.call({ v: BRIDGE_VERSION, id: 'h4', method: 'POST', path: '/nope', headers: {}, body: '' });
check('lane->host unknown route 404', hostMissing.status === 404, 'status=' + hostMissing.status);

// 13. lane -> host: bad signature
const hostBadSig = await hostClientBadSecret.call({ v: BRIDGE_VERSION, id: 'h5', method: 'POST', path: '/mochi-inbound/echo', headers: { 'content-type': 'application/json' }, body: '{"a":1}' });
check('lane->host bad signature 401', hostBadSig.status === 401, 'status=' + hostBadSig.status);

// 14. lane -> host: host down
const hostDown = await downClient.call({ v: BRIDGE_VERSION, id: 'h6', method: 'POST', path: '/mochi-inbound/whoami', headers: {}, body: '' });
check('lane->host down 503', hostDown.status === 503, hostDown.body);
check('lane->host down code', String(hostDown.body).includes('host_unavailable'), hostDown.body);

// 15. deep-hop refusal (client side)
const deepClient = await hostClient.call({ v: BRIDGE_VERSION, id: 'h7', method: 'POST', path: '/mochi-inbound/whoami', headers: {}, body: '', hop: MAX_HOPS });
check('lane->host deep hop refused', deepClient.status === 429, deepClient.body);
check('lane->host deep hop code', String(deepClient.body).includes('loop_limit'), deepClient.body);

// 16. deep-hop refusal (dispatch side)
const deepDispatch = await dispatchEnvelope(hostApp, { v: BRIDGE_VERSION, id: 'h8', method: 'POST', path: '/mochi-inbound/whoami', headers: {}, body: '', hop: MAX_HOPS + 1 }, { secret: 'host-secret' });
check('host dispatch deep hop refused', deepDispatch.status === 429, deepDispatch.body);
check('host dispatch deep hop code', String(deepDispatch.body).includes('loop_limit'), deepDispatch.body);

// 17. host -> lane already covered above (23 original checks); envelope error shape already checked.

// 18. P8 host->lane->host new flow: happy path
const accessHappy = await bridge.dispatch({ v: BRIDGE_VERSION, id: 'p8h', method: 'GET', path: '/access-demo', query: 'resource=public', headers: {}, context: { user: { id: 'anonymous' }, request: { method: 'GET', path: '/mochi/access-demo', locale: 'en' } } });
check('p8 happy status 200', accessHappy.status === 200, accessHappy.body);
check('p8 happy allowed', String(accessHappy.body).includes('"allowed":true'), accessHappy.body);
check('p8 happy record', String(accessHappy.body).includes('host-owned record'), accessHappy.body);

// 19. P8 reject path
const accessReject = await bridge.dispatch({ v: BRIDGE_VERSION, id: 'p8r', method: 'GET', path: '/access-demo', query: 'resource=private-x', headers: {}, context: { user: { id: 'anonymous' }, request: { method: 'GET', path: '/mochi/access-demo', locale: 'en' } } });
check('p8 reject status 403', accessReject.status === 403, 'status=' + accessReject.status);
check('p8 reject reason', String(accessReject.body).includes('authentication required'), accessReject.body);

console.log('');
console.log(passed + ' passed / ' + failed + ' failed');
std.exit(failed === 0 ? 0 : 1);
