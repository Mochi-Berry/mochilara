# MochiLara

A Laravel-shaped web framework written **from scratch** for the MochiBerry JS
runtime (mbjs) with a native C core. Zero Node shims in the hot path; a shim
layer is only used where the underlying runtime genuinely lacks something (and
every shim is documented below).

```
repo:    MochiLara
engine:  mbjs (MochiBerry 0.0.4_alpha)
lang:    JavaScript (mochiberry) + C99 (native core)
status:  green — scripts/test-framework.js: 121 passed / 0 failed
```

## Why

The user asked for a Laravel-flavoured framework in mochiberry JS + C,
"setara GoRavel dan Rust Laravel". This repo is that: a batteries-included
MVC stack with routing, middleware, ORM/query-builder, validation, views,
sessions, and Sanctum-style auth, backed by a real non-blocking HTTP server
and a SQLite bridge written in C.

Reference implementations were fetched and kept under `vendor/`:
AdonisJS (the closest JS Laravel), GoRavel, RustLavel/Larust, and
`advancedynamic/rustlavel`. Their shapes guided the API; MochiLara is not a
port of any of them.

## Layout

```
MochiLara/
├─ node_modules/mochilara/       JS framework layer (the public API)
│  └─ src/
│     ├─ app.js                  Application, middleware pipe, Cache, events
│     ├─ router.js               Route tree, groups, params, 405
│     ├─ http.js                 Request / Response, reason phrases
│     ├─ http-client.js          Http.get/post/put/delete (native client)
│     ├─ server.js               HttpServer (wraps the C core)
│     ├─ database.js             Database + QueryBuilder + Model (Eloquent-like)
│     ├─ schema.js               Schema builder + Blueprint (migrations)
│     ├─ session.js              Session (signed cookie, server store)
│     ├─ auth.js                 Sanctum-style bearer-token guard
│     ├─ validation.js           Validator / MessageBag (Laravel rules)
│     ├─ view.js                 ViewEngine (.mvl templates, {{ }} escapes)
│     ├─ container.js            Container / bind / singleton / instance
│     ├─ hash.js                 sha256 / HMAC / timing-safe / sign / verify
│     ├─ config.js               config loader + rootPath
│     └─ index.js                public entry point
├─ mochi_modules/mochilara/      native C core (loads as an engine plugin)
│  ├─ native/mochilara.c         non-blocking Winsock2 HTTP server + SQLite bridge
│  ├─ native/mochilara_features.c feature probes (ABI, socket opts)
│  └─ lib/mochilara_x86_64.dll   built binary (x86_64-windows)
├─ scripts/
│  ├─ test-framework.js          the suite (121 checks)
│  └─ server-under-test.js       live integration server
└─ vendor/                       fetched reference repos + notes
```

## Two layers, zero shims

- **JS layer** — pure mochiberry. No `require('net')`, no `fs`, no `Buffer`
  polyfill. Routing, middleware, MVC, validation, views, sessions, auth all
  run on mbjs primitives.
- **Native C core** — the only place OS boundaries are crossed. `mochilara.c`
  is loaded via the dynalib bridge (`mochi_modules/mochilara`), which exposes
  `httpServer/httpAccept/httpRead/httpWrite/httpClose/httpRequest` (Winsock2,
  non-blocking) and the full SQLite3 call set (`dbOpen/dbPrepare/dbStep/...`).
- **Shims used** (documented honestly, not hidden): `mbjs:std` and `mbjs:os`
  module wrappers for file IO and env; the dynalib loader for the native call.
  These are the runtime's own interfaces — no Node emulation layer.

## Quick start

```js
import { createApplication, validate, Hash, Auth, schema } from 'mochilara';

const app = createApplication({ debug: true });

// routes
app.get('/', (req, res) => res.json({ hello: 'berry' }));
app.get('/hello/:name', (req, res) => res.html(`<h1>hai ${req.params.name}</h1>`));

// middleware (classic or short-circuit)
app.use((req, res, next) => { res.setHeader('X-Powered-By', 'MochiLara'); next(); });

// validation
app.post('/register', (req, res) => {
  const v = validate(req.body, { name: 'required|min:3', email: 'required|email' });
  if (v.fails()) return res.status(422).json({ errors: v.errors.all() });
  res.status(201).json({ created: true });
});

// migrations
const Schema = schema(app.database());
Schema.create('users', (t) => {
  t.increments('id'); t.string('name'); t.string('email').unique(); t.timestamps();
});

// auth (Sanctum-style)
const guard = Auth.create(app.database(), { secret: 'app-secret' });
app.use(guard.middleware());
app.get('/me', (req, res) => res.json({ me: req.auth.userId }));

await app.listen(3000);
```

Run the suite:

```
mbjs.exe --std -m scripts/test-framework.js
```

## Measured (not guessed)

Run on this host against `E:/bcf/mochiberry/build_manual/mbjs.exe`:

- **121 / 121 checks pass** in ~5 s, including a real subprocess HTTP server
  exercised over Winsock2 by the native client.
- `sha256('berry')` is byte-identical to Python `hashlib` output; `sha256('abc')`
  matches the FIPS-180 vector. SHA-256 is implemented in the C core, not JS.
- `Cache.forget`, `Model.update` (returns affected-row count), middleware
  short-circuit, and view `{{ }}` auto-escaping are all covered by checks that
  were originally failing and are now green.

## Honest limits

- **Password hashing is SHA-256 via `Hash.check` (timing-safe), NOT bcrypt.**
  The C core has no bcrypt. A MochiLara `password_hash` column is not portable
  to a Laravel bcrypt table. Do not ship it for a password column in production
  without swapping in a real KDF.
- **SQLite-only** driver. The native core speaks one database dialect.
- **mbjs quirks** encoded in the code, so they are not surprises:
  - `new X().method()` (chaining on a `new` expression) throws "not a function";
    build objects in separate statements (see `schema.js`).
  - an instance property shadows a same-named prototype method
    (`this.flash` would hide `flash()`); backing fields are underscore-prefixed.
  - `await import(...)` deadlocks after an earlier `await` in module scope;
    use static imports at the top (see the note in `scripts/test-framework.js`).
  - `mbjs -m` does not accept a quoted script path (quotes become part of the
    filename); keep the path quote-free.

## License

MIT — the same intent as Laravel (open, batteries-included), but this is an
independent implementation for the MochiBerry runtime.
