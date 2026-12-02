/**
 * MochiLara integration server.
 *
 * Booted by scripts/test-framework.js as a separate process (std.popen), so
 * the HTTP client under test never shares an event loop with the server it
 * is exercising. Port comes from MOCHILARA_PORT; the process turns itself
 * off when the suite POSTs /__shutdown.
 */
import { createApplication, validate, Http, Hash } from '../node_modules/mochilara/src/index.js';
import { sleep } from '../node_modules/mochilara/src/native.js';

const PORT = Number(globalThis.__MOCHILARA_PORT) || 18723;

const app = createApplication({ debug: true });

app.use((req, res) => {
  res.setHeader('X-MochiLara', '0.1.0');
});

app.get('/', (req, res) => {
  res.json({ route: 'home', method: req.method, path: req.path });
});

app.get('/hello/:name', (req, res) => {
  res.html(`<h1>hai ${req.params.name}</h1>`);
});

app.get('/sum', (req, res) => {
  res.json({ a: Number(req.query.a || 0), b: Number(req.query.b || 0), sum: Number(req.query.a || 0) + Number(req.query.b || 0) });
});

app.post('/echo', (req, res) => {
  res.json({ echo: req.body, contentType: req.header('content-type') || '' });
});

app.post('/register', (req, res) => {
  const v = validate(req.body || {}, {
    name: 'required|string|min:3',
    email: 'required|email',
    role: 'in:berry,raspberry',
  });
  if (v.fails()) return res.status(422).json({ errors: v.errors.all() });
  res.status(201).json({ created: true, name: req.body.name });
});

app.get('/boom', () => {
  throw new Error('kaboom');
});

app.get('/token', (req, res) => {
  res.json({ csrf: Hash.token(), sha256: Hash.sha256('berry') });
});

app.group('/api/v1', (parser) => {
  parser.get('/ping', (req, res) => res.json({ group: true, prefix: req.path }));
});

app.get('/__shutdown', (req, res) => {
  res.json({ bye: true });
  app.stop();
});

await app.listen(PORT);
console.log(`READY ${PORT}`);

// keep the event loop alive until the shutdown route stops the server
for (;;) {
  await sleep(50);
  if (app.server && app.server.listening === false) break;
}