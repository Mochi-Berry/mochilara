# MochiLara

A Laravel-shaped web framework written **from scratch** for the MochiBerry JS
runtime (mbjs) with a native C core. Zero Node shims in the hot path; a shim
layer is only used where the underlying runtime genuinely lacks something (and
every shim is documented below).

```
repo:    MochiLara
engine:  mbjs (MochiBerry 0.0.4_alpha)
lang:    JavaScript (mochiberry) + C99 (native core)
status:  green — scripts/test-framework.js: 1198 passed / 0 failed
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
│     ├─ blade.js                Blade compiler (@if/@foreach/@section/@extends/...)
│     ├─ collection.js           Collection + collect() (Laravel Collection)
│     ├─ arr.js                  Arr::only/except/flatten/get/...
│     ├─ str.js                  Str + Stringable (snake/camel/slug/random/...)
│     ├─ paginator.js            paginate() (Laravel paginator shape)
│     ├─ rate-limiter.js         RateLimiter (hit/tooManyAttempts)
│     ├─ cookie.js               CookieJar (signed cookies, verify)
│     ├─ fs.js                   file layer (os.remove/readdir/stat + append)
│     ├─ js-crypto.js            pure-JS SHA-256 + HMAC-SHA256 (byte keys)
│     ├─ helpers.js              value/blank/filled/tap/with/optional/throw_if/transform
│     ├─ urls.js                 UrlGenerator + signed / temporary signed routes
│     ├─ csrf.js                 VerifyCsrfToken + csrfToken (419 on mismatch)
│     ├─ exceptions.js           HttpException family, abort(), handler, report()
│     ├─ features.js              feature flags (Pennant) + deterministic Lottery
│     ├─ scout.js                 model search (Scout) with a database engine
│     ├─ socialite.js             OAuth2 (Socialite): AbstractProvider, GitHub/Google
│     ├─ mcp.js                   MCP server (JSON-RPC 2.0): tools/resources/prompts
│     ├─ testing.js               TestResponse, Http::fake, database assertions
│     ├─ context.js               the Context facade (Laravel 11)
│     ├─ defer.js                 defer() / once() helpers + drain after response
│     ├─ numbers.js               Number:: format/currency/percentage/parse/parseInt/parseFloat + locale table
│     ├─ rules.js                 Rule object for validation (unique/exists/custom)
│     ├─ jobs.js                  Job base + dispatch()/dispatchSync()/dispatchLater()
│     ├─ passwords.js             password reset broker (Laravel's `Password`)
│     ├─ generators.js            Artisan `make:model|controller|request|…` stubs
│     ├─ inflect.js               English pluralize/singularize (Str::plural)
│     ├─ vite.js                   Vite facade (Laravel build manifest)
│     ├─ prunable.js               Prunable trait (Model::prune / prunable())
│     ├─ sessions.js               session drivers: array / file / database + manager
│     ├─ storage.js              Storage facade + local/memory/null disks + registerDriver
│     ├─ storage-s3.js           S3 disk: SigV4 signing, REST ops, presigned URLs
│     ├─ log.js                  Log + Channel (single/daily/stack/memory)
│     ├─ mail.js                 Mail + Mailable (transport = log by default)
│     ├─ queue.js                Queue (sync / database drivers)
│     ├─ migrations.js           Migration + MigrationRunner
│     ├─ artisan.js              Artisan console + parseArgv + argsFromEnv
│     ├─ events.js               Model lifecycle events + Observer (sync, halt)
│     ├─ factory.js              factory() / Factory / Seeder
│     ├─ resource.js             JsonResource / ResourceCollection (API shaping)
│     ├─ carbon.js               Carbon + now() date wrapper
│     ├─ localization.js         Translator / lang / trans / __ / choice
│     ├─ scheduler.js            Schedule / Event / cronMatches (manual dispatch)
│     ├─ notifications.js        Notification + mail/database channels
│     └─ index.js                public entry point
├─ bin/mochilara.js             CLI entry (reads MOCHILARA_ARGS)
├─ mochi_modules/mochilara/      native C core (loads as an engine plugin)
│  ├─ native/mochilara.c         non-blocking Winsock2 HTTP server + SQLite bridge
│  ├─ native/mochilara_features.c feature probes (ABI, socket opts)
│  └─ lib/mochilara_x86_64.dll   built binary (x86_64-windows)
├─ scripts/
│  ├─ test-framework.js          the suite (1198 checks)
│  ├─ server-under-test.js       live integration server (port 18723)
│  └─ mock-s3.js                 S3-compatible mock used by the s3 disk section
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

## Laravel-parity layer

The framework ships the helpers Laravel apps reach for every day, shaped the
same way (parity of form, not a port of PHP code):

- **`Collection` / `collect()`** — map, filter, reduce, sum, count, first,
  last, pluck, groupBy, sortBy, sortByMany, sortByDesc, chunk, ...
- **`Arr`** — only, except, flatten, get, has, first, last, divide, ...
- **`Str` / `str()`** — snake, camel, kebab, slug, title, after, before,
  contains, startsWith, endsWith, limit, words, mask, random (CSPRNG), uuid,
  isUuid, orderedUuid, ulid, ... plus the fluent `Stringable`.
- **`retry()`** — Laravel's attempt-and-backoff helper: `retry(3, cb, 100,
  when)`, where `100` may be a number or a closure receiving
  `(attempt, exception)`, and `retry([100, 200], cb)` means the delays are
  the array and the attempts are its length **+ 1**.
- **`Model` (Eloquent-shaped)** — `hasMany` / `belongsTo` / `hasOne` /
  `belongsToMany` relations (hydrated, FK auto-injected on `create`),
  local scopes via `Model.scope('name')`, accessors/mutators
  (`getXAttribute`/`setXAttribute`), plus `findOrFail`, `firstWhere`,
  `firstOrCreate`, `updateOrCreate`. Relations chain (`where`, `orderBy`,
  `limit`) and stay bound.
- **ORM: soft deletes, casts, eager load** — `static softDeletes()` adds
  `deleted_at` filtering to every query (withTrashed / onlyTrashed / restore /
  trashed / forceDelete); `static casts()` declares `int` / `float` / `bool` /
  `string` / `array` / `json` / `date` attributes (DB in, typed out; JSON
  columns stored as JSON); `Model.with('posts')` eager loads — `EagerLoad` runs
  **one query per relation type** instead of N+1 (belongsToMany still resolves
  per parent).
- **`factory()` / `Factory` / `Seeder`** — database factories (`count`,
  `state`, `create`) and a `Seeder` base class.
- **Model events & observers** — `retrieved`, `creating`, `created`,
  `updating`, `updated`, `saving`, `saved`, `deleting`, `deleted`.
  Register with `Model.listen('created', fn)` or `Model.observe(new Observer)`
  (any method named after an event becomes a listener). A listener returning
  `false` **halts** the write — Laravel's `saving`/`creating` semantics.
  Events dispatch synchronously because mbjs model writes are synchronous.
  Registries are per-model-class (WeakMap), so subclasses never leak listeners.
- **`paginate()`** — Laravel paginator shape (`data`, `total`, `last_page`,
  `current_page`, `has_more_pages`, ...).
- **`RateLimiter`** — `hit` / `tooManyAttempts` / `remaining` with sliding
  windows.
- **`CookieJar`** — `signed()` (HMAC-SHA256, `value.<64-hex>`), `verify()`,
  `forget()`, drained via `toHeader()`.
- **`Log` / `Channel`** — `single` / `daily` / `stack` / `memory` channels
  with Laravel's level names.
- **`Gate` / `Policy`** — `Gate.define('update-post', fn)`, `Gate.policy(Post,
  PostPolicy)`, `forUser`, `allows` / `denies` / `inspect` / `authorize`
  (throws `AuthorizationException`), plus the `gate` facade.
- **`JsonResource` / `ResourceCollection` / `PaginatedResourceResponse`** —
  API shaping: `when()`, `whenLoaded()`, `mergeWhen()`, `additional()`; a
  condition returning false **removes the key** (Laravel semantics, via a
  `MISSING` sentinel stripped in `resolve()`/`toJson()`).
- **`Carbon` / `now()`** — Laravel-shaped date wrapper (`addDays`, `diffInDays`,
  `startOfDay`, `format`, ...); registering the `date`/`datetime` casts makes
  Model attributes hydrate as Carbon and serialize as ISO-8601.
- **`Translator` / `lang` / `trans` / `__()` / `choice()`** — line loading,
  fallback locale, `:placeholder` replacement and plural selection.
- **`Schedule` / `Event` / `cronMatches()` / `schedule()`** — cron-shaped task
  definitions (`->dailyAt('13:00')->onSuccess(...)`) evaluated against the real
  clock. Dispatch is **manual** — see the honest limits.
- **`Mail` / `Mailable`** — mailable DSL; the default transport writes to a
  log channel (the C core has no SMTP), a real transport can be injected.
- **`Notification` / `NotificationDispatcher`** — `via()` returning
  `['mail', 'database']`, a `MailChannel` handing a Mailable to any injected
  transport, and a `DatabaseChannel` writing a Laravel-shaped `notifications`
  table (id/type/notifiable_type/notifiable_id/data/read_at/created_at) with
  `unread()` / `markAsRead()`. The table is created lazily on first use.
- **`Queue`** — `sync` and `database` drivers, `push` / `later` / `work`.
- **`Migration` / `MigrationRunner`** — up/down migrations over the Schema
  builder.
- **`Artisan`** — command console. mbjs has **no `process.argv`**, so a real
  CLI reads `MOCHILARA_ARGS`:
- **`Storage` / `StorageManager` + `LocalDriver` / `MemoryDriver` / `NullDriver`**
  — Laravel-shaped disks (`Storage.disk('local')->put('a.txt', 'x')`,
  `get` / `exists` / `append` / `copy` / `move` / `delete`, `files` (immediate)
  / `allFiles` (recursive) / `directories`, `size` / `lastModified`, `url`).
  The local disk is native: `os.remove` for delete, `os.readdir` for listing,
  `os.stat` for size/mtime. `Storage.extend(name, driverOrConfig)` adds disks.
- **`UploadedFile`** — `store()` / `storeAs()` / `extension()` / `mimeType()` /
  `size()` / `isValid()` and `UploadedFile.fake()` for tests.
- **Global helpers** — `value()`, `blank()`, `filled()`, `optional()`, `tap()`,
  `with()`, `throw_if()`, `throw_unless()`, `transform()`, `class_basename()`.
  `blank()` trims (a whitespace-only string *is* blank, like Laravel), and
  frames are dependency-free: no `bcrypt`, no `preg_replace`, no `ctype_*`.
- **`UrlGenerator`** — `app.url().route('users.show', {user: 7})`,
  `->url('/path', query)`, `->current()`, plus `signedRoute(name)` /
  `temporarySignedRoute(name, expires)` (HMAC-SHA256 over the URL, `expires`
  unix timestamp) and `hasValidSignature()` returning
  `{valid, expired, reason}`. Params are RFC 3986 percent-encoded by hand
  (unreserved + `%2F`), and the implementation is verified char-for-char
  against mbjs's own `encodeURIComponent`.
- **`VerifyCsrfToken`** — `app.use(VerifyCsrfToken({ session }))` (Laravel 11
  also accepts `{ except: ['/webhook/*'] }`, and
  `app.middleware('csrf', VerifyCsrfToken({...}))` for route middleware).
  Token is read from the session (one per session), compared against the
  `x-csrf-token` header, `_token` in the body (form or raw) or the query
  string, using a constant-time comparison; a mismatch answers **419** with
  `{error: 'token_mismatch', message}`.
- **`abort()` + exception `Handler`** — `abort(404, 'Post not found')` throws
  the right `HttpException` (`NotFound`/`Forbidden`/`Unauthorized`/
  `MethodNotAllowed`/`ThrottleRequests`/`Validation`), `handler.reportable(fn)`
  and `handler.renderable(Class, fn)` mirror Laravel 11, `report()` only runs
  for real `Error`s, and `renderException()` swallows the internal message
  outside debug (non-HTTP exceptions answer a plain 500).
- **Feature flags (`Feature`)** — `Feature.define('new-api', (user) => …)`,
  `Feature.for(user).active('new-api')`, `Feature.active/inactive`,
  `allAreActive/someAreActive/allAreInactive/someAreInactive`, `toggle`,
  `forget`, `flushCache`. The in-memory driver holds `scopeKey::name` values
  (ids for models), and `Lottery.odds(0.05, seed)` maps a scope to a stable
  SHA-256 bucket so a rollout sticks to the same scope on every check.
- **Model search (`Searchable`)** — `enableSearch(Post, {prefix: ['title']})`
  then `Post.search('berry')->where('published', true)->take(2)->get()`,
  `->raw()` (with scores), `->paginate(15, 2)`, `->count()`, `->first()`;
  `Post.makeAllSearchable()` / `Post.searchableAs()`. The bundled engine reads
  the rows back and matches in JS (contains / prefix, case-insensitive, AND of
  terms) — the same effect as Scout's `LIKE` fallback without a search service.
- **OAuth2 (`Socialite`)** — `Socialite.configure('github', {clientId, …})` +
  `Socialite.provider('github')->redirect(state)` → the authorize URL, and
  `->user(code)` → `OAuthUser` (token exchange + profile fetch over the native
  HTTP client). `Socialite.extend('name', factory)` adds providers; `GitHub`
  and `Google` ship. State is compared unless `stateless` is set.
- **MCP server** — `new McpServer({name, version}).tools([…]).resources([…])
  .prompts([…])` and `mcpRoute(app, '/mcp', server)`. JSON-RPC 2.0:
  `initialize`, `ping`, `tools/list`, `tools/call`, `resources/list`,
  `resources/read`, `prompts/list`, `prompts/get`; unknown method −32601,
  malformed JSON −32700, unknown tool −32602, notifications → `null`/202.
- **Testing helpers** — `assertResponse(res)` → `.assertOk()/.assertJsonPath()/
  .assertJsonCount()/.assertJsonFragment()/.assertExactJson()/.assertSee()/
  .assertHeader()/.assertUnprocessable()/.assertNotFound()` …; `fakeHttp([stubs])
  .assertSentCount(n)/.assertSent(url)/.restore()`; `assertDatabase(db)` →
  `.has(table, data)/.missing(table, data)/.count(table, n)`.
- **Context** — `Context.add/get/has/replace/forgot/scope/addHidden/getHidden/
  dehydrate/flush`: a global, request-scoped bag (Laravel 11's Context).
- **`defer()` / `once()`** — `defer(fn)` queues a callback that the application
  drains at the end of `handle()` (Laravel runs them after the response);
  `once('name')->with(fn)` memoises per branch.
- **`Number` helper** — `Number.format(1234567.891, 2)` → `1,234,567.89`,
  `currency`, `percentage`, `fileSize`, `abbreviate`, `ordinal`, `forHumans`,
  `spell`/`spellOrdinal`, `pairs`, `clamp`, `sum`, plus `parse` / `parseInt` /
  `parseFloat` (ICU-lenient parsing: group separator and any whitespace
  stripped; returns `false` on garbage, like PHP) and `useLocale` /
  `withLocale` / `useCurrency` / `withCurrency` / `defaultLocale` /
  `defaultCurrency` process-state juggling. `format` / `currency` /
  `percentage` accept a locale (`en`/`de`/`fr`/`ru`/`sv`, table-driven) or use
  the process default; other locales fall back to English. Laravel's rounding is
  reproduced: half-even over the double's exact decimal expansion for the
  DECIMAL/PERCENT styles, and over its shortest decimal for CURRENCY — which
  is why `currency(5.325)` is `$5.32` while `percentage(0.12345, 4)` is
  `0.1235%`. Every method was checked against Laravel's own
  `tests/Support/SupportNumberTest.php` vectors (203 of them, in the probe;
  the suite carries 32 of them).
- **`Rule` object** — `Rule.in([...])` → the `in:a,b,c` string; `Rule.notIn`,
  `Rule.unique(Model, column, ignoreId)`, `Rule.exists(Model, column)`,
  `Rule.requiredIf/requiredUnless/requiredWith`, `Rule.prohibitedIf`,
  `Rule.uuid/ulid/digits/json/password`, `Rule.custom(fn)` — the validator
  runs object rules before its `present()` short-circuit.
- **`Model::upsert` + `Model::chunk`** — `User.upsert(rows, 'email', ['name'])`
  → `{inserted, updated}` (one find+update/create per row — no SQL
  `ON CONFLICT`); `User.chunk(200, (models) => …)` pages hydrated models.
- **Job dispatch** — `class SendReport extends Job { handle(payload) { … } }` then
  `SendReport.dispatch({ id: 7 })` or `dispatch(SendReport, { id: 7 })`. The
  default queue is the `sync` driver (inline execution — the honest default
  for a runtime without a persistent worker), failures land in the queue's
  `failed` list and call the job's `failed(error, payload)`. `setQueue()`
  swaps the target, `dispatchLater(seconds, Job, payload)` queues with a
  delay.
- **`Password` broker** — `Password.broker({ database, expire })` gives
  `sendResetLink({ email })` → `passwords.sent`, `tokenExists`, `reset({
  email, token, password, password_confirmation })` → `passwords.reset`,
  plus `passwords.user|token|password|mismatch|throttled` statuses. Tokens are
  64-hex; only their SHA-256 is stored; they expire and are consumed on a
  successful reset. The mail notifier is pluggable and defaults to a no-op,
  so nothing is sent unless the app wires one.
- **More Blade directives** — `@isset/@empty`, `@auth/@guest … @endauth/@endguest`,
  `@can('update', $post) … @elsecan … @endcan` and `@cannot`, `@json($data)`
  (HTML-escaped JSON, as in Laravel), `@push/@prepend/@endpush/@stack`, and
  `@once('id') … @endonce` (the body renders once per render). `@can`/`@auth`
  resolve through `new Blade({ helpers })`; without one, `@auth` falls back to
  a `user` key being present.
- **Route model binding** — `app.model('post', Post)` makes `{post}` in a
  route resolve to the row before the handler runs; a missing model is a 404.
- **Artisan generators** — `registerMakeCommands(artisan, { basePath })` adds
  `make:model|controller|request|middleware|event|job|seeder|factory|migration`
  that write the Laravel-shaped stub files and refuse to overwrite an
  existing file.
- **`apiResource()`** — `app.apiResource('/posts', PostController,
  {only, except, names, api, parameter})`, registering index/show/store/update/
  destroy with Laravel's names (`posts.show`) and `{post}` as the route
  parameter. Actions receive `(req, res, params)`; `api: false` also adds
  `create`/`edit`. Route middleware accepts an inline closure, not only names.
- **Multipart uploads** — `Request` parses `multipart/form-data` (RFC 7578):
  text fields land in `request.body` / `request.input()`, file parts in
  `request.files`, with `request.file('avatar')` returning an `UploadedFile`,
  plus `hasFile()` / `allFiles()`. Client filenames are reduced to their
  basename (`../../etc/passwd` → `passwd`).


  ```
  MOCHILARA_ARGS="migrate --force" mbjs.exe bin/mochilara.js
  ```

- **`Blade`** — a real compiler for `@if / @elseif / @else / @unless /
  @foreach / @forelse / @section / @yield / @extends / @php / @verbatim` plus
  `{{ }}` (escaped) and `{{{ }}}` (raw), built on `new Function` (which mbjs
  exposes). Templates containing an `@` directive go through Blade; templates
  without one keep the lighter `interpolate` path.

## Measured (not guessed)

Run on this host against `E:/bcf/mochiberry/build_manual/mbjs.exe`:

- **157 / 157 checks pass** in ~5 s, including a real subprocess HTTP server
  exercised over Winsock2 by the native client, a Blade layout rendered via
  `@extends`, and a sync Queue job executed inline.
- **177 / 177 checks pass** — the extra 20 cover Eloquent relations, scopes,
  accessors/mutators, and factories.
- **185 / 185 checks pass** — the extra 8 cover Model lifecycle events +
  observers (including the `false`-halting `saving` guard).
- **203 / 203 checks pass** — the extra 18 cover ORM soft deletes, attribute
  casts and eager loading (`with()`).
- **224 / 224 checks pass** — the extra 21 cover Gates/Policies and API
  resources.
- **248 / 248 checks pass** — the extra 24 cover Carbon dates, localization
  and the cron-shaped scheduler.
- **270 / 270 checks pass** (current) — the extra 22 cover notifications over
  both the mail and database channels (routing, lazy table creation, unread /
  markAsRead, and the no-transport refusals).
- **373 / 373 checks pass** — the extra 12 cover storage visibility
  (`put(path, data, 'public')`, `setVisibility()`/`getVisibility()`).
- **1198 / 1198 checks pass** (current, three consecutive runs) — the extra 129
  cover Group L, the `SupportStrTest` ASCII/alignment vectors: `Str::ascii` /
  `transliterate` with hand-transcribed Latin-1 / Latin Extended-A / circled
  alphanumeric maps plus the `de` and `bg` language tables, `dedup`,
  `pluralStudly` / `pluralPascal`, `toBase64` / `fromBase64` (strict mode
  rejects bad alphabets), `password`, `padBoth`, `ucwords`, `chopStart`,
  `Str::of(...)` helper chains.  ICU `transliterator_transliterate` does not
  exist on this runtime — unknown codepoints render as `?` under
  `transliterate` and are dropped by `ascii`, matching Laravel's scalar
  fallback.
- **1069 / 1069 checks pass** — the extra 49
  cover Group K, the `SupportNumberTest` locale vectors: `Numbers.parse` /
  `parseInt` / `parseFloat` (ICU-lenient parsing: group separator and any
  whitespace stripped, per-locale decimal sign), `format` / `currency` /
  `percentage` for `en` / `de` / `fr` / `ru` / `sv`, and the
  `useLocale` / `useCurrency` / `withLocale` / `withCurrency` /
  `defaultLocale` / `defaultCurrency` process-state juggling.  The locale
  table is transcribed from Laravel's own test vectors (fr grouping is
  U+202F, ru/sv grouping is U+00A0) — ICU is not available on this runtime,
  so other locales fall back to English.
- **1020 / 1020 checks pass** — the extra 121
  cover Group J, a Laravel 12.x `SupportCollectionTest` / `SupportStrTest` /
  `SupportStringableTest` vector sweep: `duplicates` / `duplicatesStrict`
  (loose `==` with value-order array equality, plus the by-key variants),
  `whereIn` / `whereInStrict` / `whereNotIn` / `whereNotInStrict`,
  `value()` (data_has semantics — a present `null` / `''` / `0` counts as
  found, a missing key does not), `pop(n)` / `shift(n)` (the count is captured
  once, so an oversized `pop(6)` removes everything), `sliding` (Laravel's
  `floor((n - size) / step) + 1` window formula, including the `size < 1`
  exception), `skipUntil` / `skipWhile` / `takeUntil` / `takeWhile`,
  `split` / `splitIn` (the `count < 1` exception), `chunkWhile`,
  `eachSpread` / `mapSpread` / `mapWithKeys` / `mapToGroups` / `flatMap`,
  and `Str::position` / `remove` / `reverse` / `take` / `swap` / `excerpt` /
  `wordWrap` / `replaceArray` / `replaceFirst` / `replaceLast` /
  `replaceMatches` / `squish` / `substrCount`, plus the matching `Stringable`
  chains.  Four real port bugs surfaced here: `after` / `before` /
  `afterLast` / `beforeLast` returned `''` when the needle was missing
  (Laravel returns the subject unchanged), `pop` / `shift` recomputed their
  count inside the shrinking loop, `value()` filtered nulls instead of using
  `data_has`, and `mapWithKeys` dropped the extra pairs of a multi-pair
  object.
- **899 / 899 checks pass** — the extra 96
  cover Group I, an `Arr` parity sweep plus `Str` text polish:
  `undot`/`dot` (flat dot-keys) / `exists` (direct key, not dot path) / `take`
  (negative takes from the end) / `pull` (mutating, like Laravel's by-reference) /
  `map` / `mapWithKeys` / `mapSpread` (a one-element chunk passes the *key* in
  the next slot) / `prepend` / `prependKeysWith` / `reject` (keys preserved) /
  `whereNotNull` / `sole` (with `ItemNotFoundException` /
  `MultipleItemsFoundException`) / `query` (RFC3986 encoding, `[n][k]` nesting) /
  `shuffle` / `random` (CSPRNG, distinct when a count is given) /
  `sortRecursive` / `sortRecursiveDesc` (numeric keys) / `toCssClasses` /
  `toCssStyles`, plus `Str::title()` with PHP's `MB_CASE_TITLE` word
  segmentation, `afterLast` / `beforeLast` / `between` / `betweenFirst` /
  `finish` / `start` / `isAscii` / `substrCount` / `initials` / `ucsplit` /
  `headline` / `apa`, and the matching `Stringable` chains.
- **803 / 803 checks pass** — the extra 36 cover Group H: the global
  `retry()` helper (attempt counting, `when()` gating, a closure in the sleep
  slot receiving `(attempt, exception)`, a backoff *array* meaning `count + 1`
  attempts, and the real sleep between attempts), `Str::isUuid()` with the
  version check Laravel added alongside it, `Str::orderedUuid()` (the
  timestamp-first COMB: 4 seconds bytes + 2 microsecond bytes, verified
  against ramsey/uuid's own `TimestampFirstCombCodec`), `Arr::divide()`, and
  `Collection::sortByMany()` / `sortByDesc()` with the `natural` / `numeric` /
  `string` / `case` flag names.
- **747 / 747 checks pass** — the extra 25 cover Group F, Laravel's
  session drivers as swappable stores: an in-process `array` driver, a `file`
  driver (one JSON file per session id, garbage-collected by `expires`), and a
  `database` driver over a `sessions` table.  All three are reached through
  `SessionManager` (`driver()`/`extend()`/`setDefault()`) and a shared
  `session()` facade, with `Session::invalidate()` adding the id rotation that
  `flush()`/`destroy()` do not.
- **722 / 722 checks pass** — the 7 before that over Group E's 50 also
  pin `Str::uuid()` to the RFC-4122 v4 shape (version nibble `4`, variant
  nibble in `8/9/a/b`, all 16 random bytes consumed, 300/300 shaped and unique)
  and `Str::ulid()` to Crockford base32 (26 chars, shared 10-char time prefix,
  unique 16-char entropy tail) — both drawn from the native `randomHex`.
- **715 / 715 checks pass** — the 50 before that cover Group E (English
  inflector `Str::plural/singular`, `data_get`/`data_set`/`data_fill` with dot
  + wildcard traversal, the extra Collection fluents `when*`/`countBy`/`avg`/
  `median`/`mode`/`flip`/`collapse`, the paginator `paginationLinks()` HTML and
  `cursorPaginate()`/`cursorPosition()` cursor paging, the `Vite` facade over a
  real manifest file, the `Prunable` trait, and `<x-component>` Blade
  components with named slots and self-closing tags).
- **665 / 665 checks pass** — the extra 46 before that cover Group D (job
  dispatch, the password broker, the new Blade directives, route model
  binding, Artisan generators).
- **619 / 619 checks pass** — the extra 115 before that cover Group B (feature
  flags, Scout search, Socialite, MCP, testing helpers) and Group C (Context,
  defer/once, Number, Rule, Model upsert/chunk).
- **504 / 504 checks pass** — the extra 79 before that cover Group A: the global
  helpers (including `blank('   ')`), signed and temporary signed routes
  (verify / tamper / expiry / determinism), the CSRF middleware end to end
  (good token, wrong token → 419, header token, `except` wildcard, GET skip,
  and a live round trip through the dispatcher), the exception family plus a
  live `abort(404)` rendering and the 500-without-message rule outside debug,
  and `apiResource()` verbs/names/`only`/`api:false`.
- **425 / 425 checks pass** — the extra 52 before that cover the S3 disk: the two
  worked SigV4 examples from the AWS docs reproduced byte for byte (canonical
  request, string-to-sign hash, signature, `Authorization` header), an
  independent ListObjectsV2 canonical-request vector, the pure-JS SHA-256/HMAC
  (FIPS + RFC 4231 vectors and byte-identical digests against Node's `crypto`),
  plus a live round trip against `scripts/mock-s3.js` — put/get/exists/delete,
  listing and CommonPrefixes, copy/move, HEAD/GET metadata, ACL read/write,
  append/prepend, presigned URLs, and a mock that recomputes the signature
  server-side so a wrongly-built request fails instead of looking plausible.
  The router also gained trailing-wildcard routes (`/files/*`), covered there.
- **361 / 361 checks pass** — the extra 91 before that cover the multi-driver
  storage facade (memory + local disks: put/get/append/copy/move/delete/
  listing/size/mtime), `UploadedFile` (extension/mime/store/storeAs/fake) and
  multipart uploads (RFC 7578 parsing, `request.file()`, path-stripping of
  client filenames).
- `sha256('berry')` is byte-identical to Python `hashlib` output; `sha256('abc')`
  matches the FIPS-180 vector. SHA-256 is implemented in the C core, not JS.
- `Cache.forget`, `Model.update` (returns affected-row count), middleware
  short-circuit, view `{{ }}` auto-escaping, signed-cookie `verify`, and the
  Blade directive compiler are all covered by checks that were originally
  failing and are now green.

## Honest limits

- **`defer()` callbacks are drained at the end of `handle()`.** An exception
  in one callback is caught and returned (the queue keeps draining), and the
  framework has no shutdown hook, so a `defer()` scheduled outside a request
  only runs when `runDeferred()` is called (or the next request finishes).
- **`Lottery` is deterministic but not truly random.** The bucket comes from
  `sha256(seed|scope)`, so a 50% rollout is stable per scope — that is the
  point, but the distribution is hash-based, not a PRNG.
- **`Number` locale support is a fixed 5-locale table, not ICU/CLDR.**
  `en`, `de`, `fr`, `ru`, `sv` are transcribed from `SupportNumberTest`'s
  vectors (fr groups with U+202F, ru/sv with U+00A0; `de`/`fr` currency
  suffixes with a NBSP). Any other locale falls back to English, the narrow
  separators come from the table rather than CLDR, and `percentage` still
  renders the sign and `%` in the en order. `format`'s third/fourth
  parameters are Laravel's `maxPrecision`/`locale`; separator overrides live
  on `options.decimal`/`options.thousands` and still win over the locale table.
- **`Socialite`'s token exchange is synchronous** (the native HTTP client is
  blocking). A provider must be `stateless` or pass the same state it was
  created with, otherwise `user()` throws on a mismatch.
- **The MCP server is a JSON-RPC endpoint, not a stdio transport.** There is
  no `--stdio` mode; `mcpRoute()` mounts it on an HTTP route (the same shape
  as `Mcp::web('/mcp')`).
- **`retry()` is async here, and has to be.** Laravel's `retry()` is a
  synchronous PHP call; the only sleep on this runtime is the event-loop
  timer, so the helper returns a Promise and `await`s its callback (a sync
  callback still works).  The attempt rules are Laravel's: `$times` attempts
  total, a backoff *array* means `count + 1` attempts with the array as the
  delays, and `when($exception)` gets the last word on whether a failure is
  retryable.
- **`Str::orderedUuid()` follows Ramsey's 48-bit timestamp-first COMB.** The
  first 6 bytes are the timestamp — 4 big-endian seconds bytes plus 2
  big-endian microsecond bytes, i.e. `µs mod 65536` — and bytes 6..15 stay the
  v4 random part, so the version nibble is still byte 6 and the variant nibble
  byte 8.  Two consequences, both inherent to the format: the microsecond
  field wraps inside one second (so ids 60 ms and 70 ms apart inside the same
  second do **not** sort by time), and two ids created in the same microsecond
  are tied in the timestamp field and order by their entropy.  A `now` in
  milliseconds is a double, and at ~1.8e12 ms its spacing is ~0.4 µs, so
  sub-microsecond steps are not expressible.
- **`Str::title()` uses PHP's `MB_CASE_TITLE` word segmentation, not JS `\b`.
  A word restarts after ANY non-letter, so `ada_berry_chan` becomes
  `Ada_Berry_Chan`. `\b[a-z]` (the earlier port) misses the underscore: JS
  treats `_` as a word character. Only ASCII a-z is mapped — no Unicode
  uppercasing.
- **`Arr::toCssStyles()`'s named entries are FLAGS, matching Laravel's own
  source.** A truthy value means "emit the key with a trailing semicolon"
  (`{'margin-top': '10px'}` → `margin-top;`); only a *numeric* entry emits
  its value (`['color:red']` → `color:red;`). A style *value* cannot be set
  through the named form — that is Laravel's behaviour too.
- **`Arr::dot()` flattens to flat dot-keys** (`{'a.b.c' => 5}`), the shape
  `undot()` consumes; `random(list, 0)` returns `[]` instead of one member
  (Laravel's `Collection::random(0)` ships a warning and an empty
  collection); and `Arr::pull()` mutates its source, like Laravel's
  by-reference signature.
- **`Collection::mapWithKeys()` surfaces a PHP assoc array as ONE object
  item.** Laravel's keyed collection has no honest JS counterpart here, so
  `collect([...]).mapWithKeys(cb).all()` yields `[{ ...pairs }]` rather than a
  flat object. The suite asserts this shape on purpose; `mapToGroups` (which
  returns a real Collection) is unaffected.
- **`Str::position()` reports a missing needle as `-1`**, not Laravel's
  `false` — the JS-idiom the port keeps consistently (a found position is
  always an integer `>= 0`). `substrCount` and `swap` keep PHP semantics.
- **`Str::ascii()` / `Str::transliterate()` use a hand-transcribed map, not
  ICU's transliterator.** The Latin-1 / Latin Extended-A / circled-alphanumeric
  ranges and the `de` and `bg` language tables match Laravel's vectors, but
  anything outside those tables (e.g. Greek without a table, CJK) is not
  transliterated: `transliterate` yields `?` (or your `unknown` override) and
  `ascii` drops the mark. `password()` uses the runtime's CSPRNG; it is not
  PHP's `random_bytes`, but both are non-deterministic and unguessable.
- **Session drivers: `array`, `file`, `database` only.** Laravel's `cookie`
  driver is out of scope (it needs the response pipeline to carry signed data),
  and `memcached`/`redis` need native drivers this runtime does not have.
- **`Session::invalidate()` is the only operation that rotates the id.**
  `flush()` and `destroy()` both delete the stored entry but keep the id, so a
  caller holding the cookie still lands on the same (now empty) session;
  `invalidate()` deletes the row and mints a new id.  `forget(key)` clears
  *keys* and is deliberately a different method — an earlier draft of
  `invalidate()` was named `forget()` and silently shadowed it.
- **A driver's `gc()` counts differ by backend.** The `file` driver counts the
  files it removed; the `database` driver returns `changes()` read *after* the
  DELETE.  Reading `changes()` before and subtracting yields 0, because it
  reflects the last statement.
- **The IO layer is `std.open` + `puts` + `close`, not
  `std.writeFile`.** In this build `std.writeFile` fails to `fopen` for
  writing (`error opening … for writing`), so `fs.writeFile` opens a handle
  and writes through it. `fs.exists()` reads live `os.stat` metadata instead
  of `loadFile` — the module cache goes stale for a file written moments ago
  in the same process.
- **`std.popen` is avoided on purpose.** The core raises
  `cannot set property 'errno' of null` from `popen` at teardown, which
  kills a process mid-report, so `fs.ensureDir` walks `os.mkdir` segment by
  segment with no shell fallback.
- **Group B/C/D close the visible JS-side Laravel 12 gaps, not the C-side ones.**
  `helpers.js` / `urls.js` / `csrf.js` / `exceptions.js` are pure JS and need
  no core change; feature flags, search, OAuth2 and MCP still need their own
  modules (see below).
- **`abort()`/`report()` live on the global handler instance.** Multiple
  applications in one process share `handler`, so a `reportable()` registered
  by one test also sees the next one's exceptions (the suite relies on this).
- **CSRF stores the token in the session you hand it.** Without a session, each
  `csrfToken()` call returns a fresh token, so a real app must pass a session
  (or use `{ token: '...' }` for a fixed token).
- **Signed routes sign the absolute URL string** — the signature covers the
  full URL as built (including the query string), and the verification is a
  constant-time compare of the two hex digests, not a signature-format check.
- **`apiResource()` naive-singularizes the route parameter** (`/posts` →
  `{post}`). Pass `{ parameter: 'postId' }` when that is wrong.
- **The inflector is English-only and deterministic.** There is no ICU on the
  runtime, so `pluralize()`/`singularize()` are IRREGULAR + rule tables, not a
  linguistic engine. Where Laravel's own rule set is imperfect
  (`singular('boxes')` → `boxe`), this implementation matches it on purpose
  rather than diverging; a few additions (`bus` → `buses`) are better than
  Laravel, not worse. `Collection::countBy()` returns a plain key→count object,
  not a Collection, because the framework's `Collection` wraps non-array items.
- **`Prunable::within` is in hours** (default 24) and compared against a unix
  `pruned_at` in seconds. `Model::prune()` deletes rows whose `pruned_at` is
  null or older than the window — the same rows `prunable()` selects.
- **Blade `<x-component>` expansion is a pre-tokenize text pass.** A caller's
  `<x-slot>`/`<x-slot:name>` are taken from the body; a component's own
  `<slot>`/`<slot name>` placeholders are filled by the caller's content. An
  unregistered, unclosed `<x-*>` tag becomes a `<!-- component not found -->`
  marker; unknown self-closing tags render only if registered.
- **`renderException()` answers JSON.** There is no HTML error page renderer;
  Laravel's `resources/views/errors/404.blade.php` is not emulated.

- **Password hashing is SHA-256 via `Hash.check` (timing-safe), NOT bcrypt.**
  The C core has no bcrypt. A MochiLara `password_hash` column is not portable
  to a Laravel bcrypt table. Do not ship it for a password column in production
  without swapping in a real KDF.
- **SQLite-only** driver. The native core speaks one database dialect.
- **`Schedule` is a matching + dispatch library, not a daemon.** mbjs has no
  tick loop / timer, so nothing fires a scheduled event by itself; drive it
  with an external loop (a cron job, `mochilara.js serve`, a shell `while`).
- **Notifications need a transport and a database to actually go out.** With
  neither, `send()` reports `{sent: false, reason: 'no_mail_transport' /
  'no_database'}` per channel instead of pretending success. The database
  channel creates its table lazily; an existing `notifications` table is
  reused as-is.
- **Mail has no SMTP transport** — the default transport writes to a log
  channel. Inject a real transport via `transport(send)` if you need to send.
- **mbjs has no `process.argv`** — the Artisan CLI reads `MOCHILARA_ARGS`
  (`bin/mochilara.js`). In-process you can pass the argv array to `handle()`
  directly.
- **`mbjs:std` has no `append`** — `fs.appendFile` is read+write, and
  `mbjs:os.mkdir` makes a single level per call, so `fs.ensureDir` walks the
  segments (verified against `os.stat`) and falls back to the platform `mkdir`.
  `mbjs:os` *does* provide `remove` / `rename` / `readdir` / `stat`, which the
  storage layer is built on — see `fs.js`.
- **`os.write` needs an `ArrayBuffer`, not a string**, so every MochiLara IO
  path is text. A multipart file body arrives as text too: binary payloads must
  be encoded by the client before upload.
- **The S3 disk is text-payload.** `Http` has no byte-level body, so S3 objects
  are strings: no chunked streaming, no multipart upload parts. That is a limit
  of the runtime, not of the driver.
- **`S3Driver.size()` reads a GET, not a HEAD.** The response layer rebuilds
  `Content-Length` from the body it actually sends, so a HEAD here would always
  report 0. (`exists()` still uses HEAD, which is free of side effects.)
- **SigV4 signing runs on `js-crypto.js`, not the C core.** The core exposes
  only `sha256Hex` / `hmacSha256Hex` for *string* input and its string->bytes
  conversion is not byte-faithful (measured: a key byte >= 0x80 changes the
  digest), so the signing-key chain — HMAC under the raw 32-byte output of the
  previous HMAC — cannot be built on it. The pure-JS implementation is verified
  against the native core for ASCII input, against FIPS 180-2 and RFC 4231
  vectors (including binary keys, where the core fails) and against Node's
  `crypto` for random binary inputs. `Hash` itself still routes to the core.
- **`S3Driver` only sends `x-amz-acl` when you ask for a visibility.** Many IAM
  policies deny `s3:PutObjectAcl`, so the default is "bucket policy applies".
  `setVisibility()` is a real S3 ACL write.
- **Routes with a trailing `*`** are a real pattern in this router
  (`/files/*` captures the remainder in `params['*']`); the older `app.use`
  catch-all style only runs for routes that already match, because `handle()`
  answers 404 before the middleware chain runs.
- **`LocalDriver.deleteDirectory()` removes files but cannot remove the
  directories** — mbjs has no rmdir, and `os.remove` cannot rmdir on Windows.
  It reports file removal only instead of claiming a cleared tree.
- **The multipart `boundary` token is case-sensitive** — it must be read from
  the raw `Content-Type`, never from a lowercased copy (that bug is fixed in
  `http.js` and covered by the suite).
- **Blade `@php` reads/writes the base scope** — loop locals set by
  `@foreach` are not visible inside a `@php` block (documented in `blade.js`).
- **mbjs has no `__callStatic`** (verified) — so `Model::active()` is
  impossible; use `Model.scope('active')` instead. This is a documented limit.
  Proxy, `Object.defineProperty` getters, class getters and static getters all
  work, so accessors/mutators and scopes are real.
- **`belongsToMany` runs two queries** (pivot rows, then related rows) because
  the QueryBuilder has no JOIN; the pivot table is only used to collect ids.
  Documented limit — fine for small/medium result sets.
- **`Model.table` pluralization is naive** — it appends `s` (
  `Post` -> `posts`, but also `Post2` -> `post2s`). Override with
  `static get table() { return 'posts'; }` when the class name does not map
  cleanly to the table name.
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
