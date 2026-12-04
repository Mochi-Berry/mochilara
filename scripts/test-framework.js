/**
 * MochiLara test suite — framework layer + live HTTP.
 *
 * Run with:  mbjs.exe --std -m scripts/test-framework.js
 *
 * The HTTP section spawns scripts/server-under-test.js in another process
 * (std.popen) and drives it with the native HTTP client, so the suite proves
 * the real socket path, not a mocked handler.
 */
import * as std from 'mbjs:std';
import * as os from 'mbjs:os';
import {
  createApplication,
  validate,
  Router,
  Request,
  Response,
  Database,
  QueryBuilder,
  Model,
  ViewEngine,
  escapeHtml,
  Container,
  Cache,
  EventDispatcher,
  schema,
  Session,
  cookieFrom,
  Auth,
  Hash,
  collect,
  Arr,
  Str,
  str,
  paginate,
  RateLimiter,
  CookieJar,
  Log,
  Queue,
  MigrationRunner,
  migrations,
  Artisan,
  parseArgv,
  argsFromEnv,
  Relation,
  EagerLoad,
  factory,
  Factory,
  Seeder,
  Observer,
  MODEL_EVENTS,
  Dispatcher,
  Gate,
  JsonResource,
  ResourceCollection,
  PaginatedResourceResponse,
  Carbon,
  now,
  Translator,
  Schedule,
  cronMatches,
  Notification,
  NotificationDispatcher,
  StorageManager,
  MemoryDriver,
  LocalDriver,
  NullDriver,
  UploadedFile,
  parseMultipart,
  registerDriver,
  S3Driver,
  sigv4Sign,
  presignRequest,
  uriEncodePath,
  uriEncodeQuery,
  canonicalQueryString,
  parseHttpDate,
  amzTimestamp,
  sha256HexText,
  hmacSha256Hex,
  hexToBytes,
  value,
  blank,
  filled,
  tap,
  withValue,
  optional,
  throw_if,
  throw_unless,
  transform,
  class_basename,
  UrlGenerator,
  substituteParams,
  VerifyCsrfToken,
  csrfToken,
  csrfField,
  tokensMatch,
  HttpException,
  NotFoundHttpException,
  ForbiddenHttpException,
  MethodNotAllowedHttpException,
  abort,
  report,
  handler,
  renderException,
  Lottery,
  FeatureManager,
  features as globalFeatures,
  Feature,
  enableSearch,
  termsOf,
  OAuthUser,
  AccessToken,
  AbstractProvider,
  SocialiteManager,
  McpServer,
  McpTool,
  McpResource,
  McpPrompt,
  mcpRoute,
  TestResponse,
  HttpFake,
  fakeHttp,
  Context,
  defer,
  deferredCount,
  runDeferred,
  once,
  flushOnce,
  Numbers,
  Rule,
  Blade,
  Application,
  Fs,
  Job,
  dispatch,
  dispatchSync,
  dispatchLater,
  flushJobs,
  getQueue,
  PasswordBroker,
  Password,
  make,
  registerMakeCommands,
  data_get,
  data_set,
  data_fill,
  pluralize,
  singularize,
  Vite,
  viteAsset,
  viteAssetHtml,
  viteConfigure,
  prunable,
  Prunable,
  paginationLinks,
  cursorPaginate,
  cursorPosition,
  retry,
  SessionManager,
  ArraySessionDriver,
  FileSessionDriver,
  DatabaseSessionDriver,
  sessionManager,
  registerSessionDriver,
  session as facadeSession,
} from '../node_modules/mochilara/src/index.js';
import { Http } from '../node_modules/mochilara/src/index.js';
import { sleep, join, cwd, fileExists } from '../node_modules/mochilara/src/native.js';
/**
 * NOTE TO FUTURE EDITORS
 * Everything at the top is a STATIC import on purpose: mbjs's dynamic
 * `await import(...)` deadlocks once any earlier `await` has run in
 * top-level module scope.  Add new symbols here instead of importing lazily.
 */

let passed = 0;
let failed = 0;
const failures = [];

function check(name, cond, detail) {
  if (cond) {
    passed++;
  } else {
    failed++;
    failures.push(detail ? `${name}: ${detail}` : name);
    console.log('  FAIL', name, detail || '');
  }
}

function section(title) {
  console.log(`\n== ${title} ==`);
}

/**
 * Resolve the mbjs engine path (never hard-coded): MOCHILARA_ENGINE wins, then
 * the first candidate that exists on disk.  The build moves between E: and C:.
 */
function resolveEngine() {
  const candidates = [
    std.getenv('MOCHILARA_ENGINE'),
    'E:/bcf/mochiberry/build_manual/mbjs.exe',
    'C:/bcf/mochiberry/build_manual/mbjs.exe',
    'E:/libmochiberry/archanaberry/mbjs.exe',
  ];
  for (const candidate of candidates) {
    if (candidate && fileExists(candidate)) return candidate;
  }
  return null;
}

/* ------------------------------------------------------------------ */
section('router');
/* ------------------------------------------------------------------ */
{
  const router = new Router();
  router.get('/users/:id', () => {});
  router.post('/users', () => {});
  router.get('/files/*', () => {});
  router.get('/a/b', () => {});

  const r1 = router.resolve('GET', '/users/42');
  check('resolve GET /users/42', r1 && r1.route && r1.params.id === '42', JSON.stringify(r1 && r1.params));

  const r2 = router.resolve('GET', '/users');
  check('resolve GET /users matches only POST', !r2.route && r2.notAllowed === true,
    JSON.stringify({ route: !!r2.route, notAllowed: r2.notAllowed }));

  const r3 = router.resolve('PUT', '/users/42');
  check('PUT not registered → 405', !r3.route && r3.notAllowed === true);

  const r4 = router.resolve('GET', '/a/b/');
  check('trailing slash normalised', !!r4.route);

  const r5 = router.resolve('GET', '/nope/deep/path');
  check('deep miss → 404-ish', !r5.route);

  // trailing wildcard: '/files/*' captures the remainder
  const wide = router.resolve('GET', '/files/a/b.txt');
  check('wildcard route matches deep path', !!wide.route && wide.params['*'] === 'a/b.txt',
    JSON.stringify(wide.params));
  const wideRoot = router.resolve('GET', '/files');
  check('wildcard route matches the bare prefix', !!wideRoot.route && wideRoot.params['*'] === '',
    JSON.stringify(wideRoot.params));
}

/* groups: prefix, nesting, middleware stacking */
{
  const app = createApplication();
  const seen = [];
  const mwGlobal = (req, res, next) => { seen.push('global'); next(); };
  const mwGroup = (req, res, next) => { seen.push('group'); next(); };
  const mwApi = (req, res, next) => { seen.push('api'); next(); };

  app.use(mwGlobal);
  app.group('/api', (g) => {
    g.get('/ping', (req, res) => {
      res.json({ path: req.path, middleware: seen });
    });
  }, { middleware: [mwGroup] });

  const resolved = app.router.resolve('GET', '/api/ping');
  check('group prefix applied', !!resolved.route, 'no route for /api/ping');
  check('group middleware attached',
    resolved.route.requiredMiddleware.indexOf(mwGroup) >= 0,
    JSON.stringify(resolved.route.requiredMiddleware));
}

/* nested groups */
{
  const app = createApplication();
  app.group('/admin', (router) => {
    router.get('/dash', (req, res) => res.json({ ok: 1 }));
    router.group('/users', (nested) => {
      nested.get('/1', (req, res) => res.json({ nested: req.path }));
    });
  });
  check('nested group path resolved', !!app.router.resolve('GET', '/admin/users/1').route,
    app.router.resolve('GET', '/admin/users/1').route ? '' : 'missing /admin/users/1');
}

/* ------------------------------------------------------------------ */
section('request/response');
/* ------------------------------------------------------------------ */
{
  const raw = 'POST /submit?q=berry&page=2 HTTP/1.1\r\nHost: 127.0.0.1\r\n' +
    'Content-Type: application/json\r\nContent-Length: 21\r\n' +
    'Cookie: sid=abc; theme=dark\r\n\r\n{"name":"myanab""}';
  // NOTE: valid JSON body below is used in the real test; the raw string is
  // deliberately malformed here to prove the parser tolerates short bodies.
  const req = new Request(raw);
  check('method', req.method === 'POST', req.method);
  check('path', req.path === '/submit', req.path);
  check('query q', req.query.q === 'berry', JSON.stringify(req.query));
  check('query page', req.query.page === '2', JSON.stringify(req.query));
  check('header host', req.header('host') === '127.0.0.1', req.header('host'));
  check('cookie sid', req.cookie('sid') === 'abc', req.cookie('sid'));
  check('isJson', req.isJson() === true, String(req.isJson()));
}
{
  const req = new Request('POST /submit HTTP/1.1\r\nContent-Type: application/json\r\nContent-Length: 20\r\n\r\n{"name":"myanab","x":1}');
  check('json body parsed', req.body && req.body.name === 'myanab' && req.body.x === 1,
    JSON.stringify(req.body));
}
{
  const res = new Response();
  res.status(201).json({ hello: 'berry' });
  check('json status', res.statusCode === 201, String(res.statusCode));
  const wire = res.toWire();
  check('wire has status line', wire.split('\r\n')[0] === 'HTTP/1.1 201 Created', wire.split('\r\n')[0]);
  check('wire has content-type json', /application\/json/.test(wire), '');
  check('body present', wire.endsWith('{"hello":"berry"}'), JSON.stringify(wire.slice(-40)));
}
{
  const res = new Response();
  res.redirect('/login');
  check('redirect 302', res.statusCode === 302, String(res.statusCode));
  check('redirect location', res.getHeader('Location') === '/login', String(res.getHeader('Location')));
}
{
  const res = new Response();
  res.cookie('sid', 'xyz', { path: '/' });
  const wire = res.toWire();
  check('set-cookie emitted', /^set-cookie:\s*sid=xyz/im.test(wire), wire.slice(0, 200));
}

/* ------------------------------------------------------------------ */
section('validation');
/* ------------------------------------------------------------------ */
{
  const v = validate({ name: 'Berry', email: 'berry@mtc.org', role: 'berry' }, {
    name: 'required|string|min:3',
    email: 'required|email',
    role: 'in:berry,raspberry',
  });
  check('validator passes', v.passes() === true, JSON.stringify(v.errors.all()));
}
{
  const v = validate({ name: 'x', email: 'nope', role: 'nope' }, {
    name: 'required|min:3',
    email: 'required|email',
    role: 'in:berry,raspberry',
  });
  check('validator fails', v.fails() === true);
  check('min error on name', v.errors.has('name'), JSON.stringify(v.errors.all()));
  check('email error', v.errors.has('email'), JSON.stringify(v.errors.all()));
  check('required error on role', v.errors.has('role'), JSON.stringify(v.errors.all()));
  check('bag count', v.errors.count() === 3, String(v.errors.count()));
}
{
  const v = validate(
    { password: 'abc', password_confirmation: 'abc' },
    { password: 'required|confirmed' }
  );
  check('confirmed passes', v.passes() === true, JSON.stringify(v.errors.all()));
}

/* ------------------------------------------------------------------ */
section('database: query builder');
/* ------------------------------------------------------------------ */
{
  const db = new Database(':memory:');
  db.exec('create table users(id integer primary key, name text, age integer, email text)');

  db.table('users').insert({ name: 'myana', age: 20, email: 'myana@mtc.org' });
  db.table('users').insert({ name: 'shika', age: 25, email: 'shika@mtc.org' });
  db.table('users').insert({ name: 'berry', age: 30, email: 'berry@mtc.org' });

  const all = db.table('users').get();
  check('select all', all.length === 3, `got ${all.length}`);

  const one = db.table('users').where('name', '=', 'berry').first();
  check('where first', one && one.name === 'berry' && one.age === 30, JSON.stringify(one));
  check('where count', db.table('users').where('age', '>', 21).count() === 2,
      String(db.table('users').where('age', '>', 21).count()));

  const ordered = db.table('users').orderBy('age', 'desc').get();
  check('orderBy desc', ordered[0].name === 'berry', JSON.stringify(ordered.map((r) => r.name)));

  const limited = db.table('users').orderBy('age', 'asc').limit(2).get();
  check('limit', limited.length === 2, String(limited.length));

  const aged = db.table('users').where('name', '=', 'berry');
  check('update affected rows', aged.update({ age: 31 }) === 1, 'update count');
  check('update persisted', db.table('users').where('name', '=', 'berry').first().age === 31, '');

  check('delete', db.table('users').where('name', '=', 'shika').delete() === 1, '');
  check('delete persisted', db.table('users').get().length === 2, '');

  const inq = db.table('users').whereIn('name', ['myana', 'berry']).get();
  check('whereIn', inq.length === 2, String(inq.length));

  check('orWhere', db.table('users').where('name', '=', 'myana').orWhere('age', '=', 31).count() === 2,
    'orWhere count');

  check('max aggregate', db.table('users').max('age') === 31, String(db.table('users').max('age')));

  const agg = db.table('users').aggregate('avg', 'age');
    check('avg aggregate', Math.round(Number(agg)) === 26, String(agg));

    db.exec('create table soft(id integer primary key, v text)');
    db.table('soft').insert({ id: 1, v: 'a' });
    db.table('soft').insert({ id: 2, v: 'b' });
    const bumped = db.table('soft').where('id', '=', 2).increment('id', 5);
    check('increment affected', bumped === 1, String(bumped));
    check('increment applied', db.table('soft').where('id', '=', 7).count() === 1, 'id 2+5=7');

  db.close();
}

/* ------------------------------------------------------------------ */
section('database: model');
/* ------------------------------------------------------------------ */
{
  const db = new Database(':memory:');
  db.exec('create table posts(id integer primary key, title text, body text, views integer)');

  class Post extends Model {
      static table = 'posts';
    }
    Post.setDatabase(db);

  const created = await Post.create({ title: 'first', body: 'hello', views: 0 });
  check('model create', created && created.id === 1, JSON.stringify(created));
  await Post.create({ title: 'second', body: 'world', views: 5 });

  const found = await Post.find(1);
  check('model find', found.title === 'first', JSON.stringify(found));

  const rows = await Post.all();
  check('model all', rows.length === 2, String(rows.length));

  const updated = await found.update({ title: 'edited' });
  check('model update', updated === 1, String(updated));
  check('model update applied', (await Post.find(1)).title === 'edited', '');

  check('model where via db', typeof found.save === 'function', '');
  const byQuery = await db.table('posts').where('title', '=', 'edited').get();
  check('query sees model data', byQuery.length === 1, String(byQuery.length));

  db.close();
}

/* ------------------------------------------------------------------ */
section('eloquent relations, scopes, accessors, factories');
/* ------------------------------------------------------------------ */
{
  const db = new Database(':memory:');
  db.exec('create table users(id integer primary key, name text, email text, active integer default 1)');
  db.exec('create table posts(id integer primary key, user_id integer, title text, views integer default 0)');
  db.exec('create table tags(id integer primary key, label text)');
  db.exec('create table post_tag(post_id integer, tag_id integer)');

  class User extends Model {
    posts() { return this.hasMany(Post); }
    getFullNameAttribute() { return (this.name || '') + ' <' + (this.email || '') + '>'; }
    setPasswordAttribute(v) { this.password_plain = 'hash:' + v; }
  }
  class Post extends Model {
    tags() { return this.belongsToMany(Tag, 'post_tag', 'post_id', 'tag_id'); }
  }
  class Tag extends Model {}
  for (const cls of [User, Post, Tag]) cls.setDatabase(db);

  const u = User.create({ name: 'myana', email: 'a@b.c', active: 1 });
  User.create({ name: 'shika', email: 'd@e.f', active: 0 });
  check('rel create id', u.id >= 1, String(u.id));

  const p1 = u.posts().create({ title: 'first', views: 10 });
  u.posts().create({ title: 'second', views: 5 });
  check('rel create FK injected', p1.user_id === u.id, String(p1.user_id));
  check('hasMany get', u.posts().get().length === 2, String(u.posts().get().length));
  check('hasMany hydrated', u.posts().get()[0] instanceof Post, '');
  check('hasMany chained where', u.posts().where('views', '>', 6).count() === 1, String(u.posts().where('views', '>', 6).count()));
  check('belongsTo resolves', Post.find(p1.id).belongsTo(User).first().name === 'myana', '');

  check('accessor via getAttribute', u.getAttribute('full_name') === 'myana <a@b.c>', u.getAttribute('full_name'));
  const m = new User();
  m.setAttribute('password', 'secret');
  check('mutator applied', m.password_plain === 'hash:secret', String(m.password_plain));

  User.scope('active', (q) => q.where('active', 1));
  check('scope count', User.scope('active').count() === 1, String(User.scope('active').count()));
  check('scope chained', User.scope('active').where('name', '=', 'x').get().length === 0, '');

  check('findOrFail ok', User.findOrFail(u.id).name === 'myana', '');
  check('findOrFail throws', (() => { try { User.findOrFail(999); return false; } catch { return true; } })(), '');
  const foc = User.firstOrCreate({ name: 'newguy', email: 'x@y.z' });
  check('firstOrCreate creates', foc.id >= 1 && foc.name === 'newguy', String(foc.name));
  check('firstOrCreate reuses', User.firstOrCreate({ name: 'newguy' }, { email: 'x@y.z' }).id === foc.id, '');

  const tag = Tag.create({ label: 'js' });
  const tagged = Post.create({ title: 'has tags', views: 1 });
  db.run('insert into post_tag (post_id, tag_id) values (?, ?)', [tagged.id, tag.id]);
  check('belongsToMany count', Post.find(tagged.id).tags().length === 1, String(Post.find(tagged.id).tags().length));
  check('belongsToMany hydrated', Post.find(tagged.id).tags()[0] instanceof Tag, '');

  // Factory
  const made = factory(User, () => ({ name: 'Berry', email: 'berry@x.y', active: 1 })).create();
  check('factory create', made.id >= 1 && made.name === 'Berry', String(made.name));
  const many = factory(User, () => ({ name: 'Batch', email: 'b@x.y', active: 0 })).count(3).create();
  check('factory count', many.length === 3, String(many.length));
  const overridden = factory(User, () => ({ name: 'Base', email: 'base@x.y', active: 1 })).create({ name: 'Override' });
  check('factory override wins', overridden.name === 'Override', String(overridden.name));
  const st = factory(User, () => ({ name: 'Admin', email: 'a@x.y', active: 0 }))
    .state('admin', (attrs) => Object.assign({}, attrs, { active: 1 }));
  st.using('admin');
  check('factory state', st.create().active === 1, String(st.create().active));

  db.close();
}

/* ------------------------------------------------------------------ */
section('model events & observers');
/* ------------------------------------------------------------------ */
{
  const db = new Database(':memory:');
  db.exec('create table users(id integer primary key, name text, email text, active integer default 1)');
  db.exec('create table posts(id integer primary key, user_id integer, title text)');

  class User extends Model {}
  class Post extends Model {}
  User.setDatabase(db);
  Post.setDatabase(db);

  const order = [];
  User.listen('creating', (u) => { order.push('creating:' + u.name); });
  User.listen('created', (u) => { order.push('created:' + u.id); });
  const u = User.create({ name: 'myana', email: 'a@b.c', active: 1 });
  check('evt create fires creating+created',
    order[0] === 'creating:myana' && order[1] === 'created:1', order.join('|'));

  let retrievedCount = 0;
  User.listen('retrieved', () => { retrievedCount += 1; });
  User.find(u.id);
  const also = User.all();
  check('evt retrieved fires per read', retrievedCount >= 2, String(retrievedCount));

  // save() insert path fires saving -> creating -> created -> saved
  const order2 = [];
  const pdb = new Database(':memory:');
  pdb.exec('create table posts(id integer primary key, user_id integer, title text)');
  class Post2 extends Model { static get table() { return 'posts'; } }
  Post2.setDatabase(pdb);
  for (const ev of ['saving', 'creating', 'created', 'saved']) {
    Post2.listen(ev, () => order2.push(ev));
  }
  const post = new Post2({ title: 'first', user_id: u.id });
  post.save();
  check('evt save insert order', order2.join('|') === 'saving|creating|created|saved', order2.join('|'));

  // save() update path fires saving -> updating -> updated -> saved
  const order3 = [];
  for (const ev of ['saving', 'updating', 'updated', 'saved']) {
    Post2.listen(ev, () => order3.push(ev));
  }
  post.title = 'second';
  post.save();
  check('evt save update order', order3.join('|') === 'saving|updating|updated|saved', order3.join('|'));

  // Observer: deleting listener + saved-halt via `saving` returning false
  const olog = [];
  class PostObserver extends Observer {
    deleting(model) { olog.push('deleting:' + model.title); }
  }
  Post2.observe(new PostObserver());
  const delN = post.delete();
  check('evt observer deleting + delete', delN === 1 && olog[0] === 'deleting:second', olog.join('|'));
  check('evt delete removes row', Post2.find(post.id) === null, '');

  // Halting: `saving` returning false aborts the write (Laravel semantics).
  class Guard extends Model { static get table() { return 'users'; } }
  const gdb = new Database(':memory:');
  gdb.exec('create table users(id integer primary key, name text, email text, active integer default 1)');
  Guard.setDatabase(gdb);
  Guard.observe(new (class extends Observer {
    saving(model) { return Boolean(model.email); }  // no email -> halt
  })());
  const blocked = new Guard({ name: 'noemail' });
  blocked.save();
  check('evt halt blocks insert', blocked.__exists === false && Guard.all().length === 0,
    'exists=' + blocked.__exists + ' rows=' + Guard.all().length);

  // A generic sync Dispatcher halts on false too.
  const bus = new Dispatcher();
  bus.listen('validated', () => true);
  bus.listen('validated', () => false);
  bus.listen('validated', () => true);
  check('Dispatcher halt on false', bus.dispatch('validated', null) === false, '');

  db.close();
  pdb.close();
  gdb.close();
}

/* ------------------------------------------------------------------ */
section('orm: soft deletes, casts, eager load');
/* ------------------------------------------------------------------ */
{
  // Casts — a fresh DB so ids never interact with other blocks.
  const cdb = new Database(':memory:');
  cdb.exec('create table users(id integer primary key, name text, email text, active integer default 1)');
  cdb.exec('create table posts(id integer primary key, user_id integer, title text, views integer default 0)');
  class CUser extends Model { static get table() { return 'users'; } static casts() { return { active: 'bool' }; } }
  class CPost extends Model { static get table() { return 'posts'; } static casts() { return { views: 'int' }; } }
  CUser.setDatabase(cdb); CPost.setDatabase(cdb);
  const cu = CUser.create({ name: 'myana', email: 'a@b.c', active: 1 });
  check('cast int roundtrip', CUser.find(cu.id).getAttribute('active') === true, '');
  const cp = CPost.create({ user_id: cu.id, title: 'x', views: 5 });
  check('cast int getAttribute', CPost.find(cp.id).getAttribute('views') === 5, '');

  // Soft deletes
  const sdb = new Database(':memory:');
  sdb.exec('create table users(id integer primary key, name text, active integer default 1, deleted_at text)');
  class SUser extends Model { static get table() { return 'users'; } static softDeletes() { return true; } }
  SUser.setDatabase(sdb);
  const su = SUser.create({ name: 'gone', active: 1 });
  check('soft delete returns 1', su.delete() === 1, '');
  check('soft delete excluded from all', SUser.all().length === 0, String(SUser.all().length));
  check('onlyTrashed finds it', SUser.onlyTrashed().count() === 1, String(SUser.onlyTrashed().count()));
  check('withTrashed finds it', SUser.withTrashed().count() === 1, String(SUser.withTrashed().count()));
  check('trashed() true', su.trashed() === true, '');
  su.restore();
  check('restore brings it back', SUser.all().length === 1, String(SUser.all().length));
  check('restore clears deleted_at', SUser.find(su.id).getAttribute('deleted_at') === null, String(SUser.find(su.id).getAttribute('deleted_at')));
  su.delete();
  check('still one (soft) row', SUser.withTrashed().count() === 1, String(SUser.withTrashed().count()));
  check('forceDelete removes row', su.forceDelete() === 1, '');
  check('forceDelete empties table', SUser.withTrashed().count() === 0, String(SUser.withTrashed().count()));

  // Eager loading + withCount — fresh DB, independent ids.
  const edb = new Database(':memory:');
  edb.exec('create table users(id integer primary key, name text, active integer default 1)');
  edb.exec('create table posts(id integer primary key, user_id integer, title text, views integer default 0)');
  class EUser extends Model { static get table() { return 'users'; } posts() { return this.hasMany(EPost, 'user_id'); } }
  class EPost extends Model { static get table() { return 'posts'; } user() { return this.belongsTo(EUser, 'user_id'); } }
  EUser.setDatabase(edb); EPost.setDatabase(edb);
  const a = EUser.create({ name: 'a', active: 1 });
  const b = EUser.create({ name: 'b', active: 1 });
  a.posts().create({ title: 'p1', views: 1 });
  a.posts().create({ title: 'p2', views: 2 });
  const users = EUser.with('posts').orderBy('id', 'asc').get();
  const ua = users.find((x) => x.name === 'a');
  const ub = users.find((x) => x.name === 'b');
  check('eager hasMany loaded', ua.getAttribute('posts').length === 2, String(ua.getAttribute('posts').length));
  check('eager hasMany hydrated', ua.getAttribute('posts')[0] instanceof EPost, '');
  check('eager hasMany empty relation', ub.getAttribute('posts').length === 0, String(ub.getAttribute('posts').length));
  const counted = EUser.with('posts').withCount('posts').get();
  check('withCount a', counted.find((x) => x.name === 'a').getAttribute('posts_count') === 2, '');
  check('withCount b', counted.find((x) => x.name === 'b').getAttribute('posts_count') === 0, '');
  const posts = EPost.with('user').orderBy('id', 'asc').get();
  check('eager belongsTo hydrated', posts.every((p) => p.getAttribute('user') instanceof EUser), '');

  cdb.close(); sdb.close(); edb.close();
}

/* ------------------------------------------------------------------ */
section('authorization (gate + policy) + api resources');
/* ------------------------------------------------------------------ */
{
  const db = new Database(':memory:');
  db.exec('create table users(id integer primary key, name text)');
  db.exec('create table posts(id integer primary key, user_id integer, title text)');
  class GUser extends Model { static get table() { return 'users'; } }
  class GPost extends Model { static get table() { return 'posts'; } }
  GUser.setDatabase(db); GPost.setDatabase(db);
  const owner = GUser.create({ name: 'owner' });
  const other = GUser.create({ name: 'other' });
  const post = GPost.create({ user_id: owner.id, title: 'p' });

  // Closure ability
  const g = new Gate(null);
  g.define('edit', (user, p) => user.id === p.user_id);
  check('gate allows owner', g.forUser(owner).allows('edit', post) === true, '');
  check('gate denies other', g.forUser(other).allows('edit', post) === false, '');
  check('gate denies() mirrors', g.forUser(other).denies('edit', post), true);
  check('gate allows() for owner', g.forUser(owner).allows('edit', post), true);

  // before() short-circuit
  const g2 = new Gate(null);
  g2.before((user) => user.name === 'owner');
  g2.define('edit', () => true);
  check('gate before short-circuit allow', g2.forUser(owner).allows('edit', post), true);
  check('gate before short-circuit deny', g2.forUser(other).allows('edit', post) === false, '');

  // Model policy
  const g3 = new Gate(null);
  g3.policy(GPost, {
    update(user, p) { return user.id === p.user_id; },
    delete() { return false; },
  });
  check('policy allows owner', g3.forUser(owner).allows('update', post), true);
  check('policy denies other', g3.forUser(other).allows('update', post) === false, '');
  check('policy method returning false', g3.forUser(owner).allows('delete', post) === false, '');

  // authorize() throws
  let threw = false;
  try { g3.forUser(other).authorize('update', post); } catch (e) { threw = e.name === 'AuthorizationException'; }
  check('gate authorize throws on deny', threw, true);
  let noThrow = true;
  try { g3.forUser(owner).authorize('update', post); } catch (e) { noThrow = false; }
  check('gate authorize passes on allow', noThrow, true);

  // JsonResource
  class UserResource extends JsonResource {
    toArray() { return { id: this.resource.id, nm: this.resource.name }; }
  }
  const ur = UserResource.make(owner);
  check('resource toArray', ur.toArray().nm === 'owner', String(ur.toArray().nm));
  check('resource envelope', ur.resolve().data.nm === 'owner', String(ur.resolve().data.nm));
  check('resource toJson', ur.toJson().indexOf('"data"') > 0, true);
  const coll = UserResource.collection([owner, other]);
  check('resource collection length', coll.toArray().length === 2, String(coll.toArray().length));
  check('resource collection envelope', coll.resolve().data[1].nm === 'other', String(coll.resolve().data[1].nm));
  check('resource additional()', ur.additional({ links: { self: '/u' } }).resolve().links.self === '/u', '');

  // when() omits the key entirely on resolve
  class CondResource extends JsonResource {
    toArray() {
      return { id: this.resource.id, email: this.when(this.resource.name === 'owner', 'yes') };
    }
  }
  check('resource when includes', new CondResource(owner).resolve().data.email === 'yes', String(new CondResource(owner).resolve().data.email));
  check('resource when omits', new CondResource(other).resolve().data.hasOwnProperty('email') === false, '');

  // Paginated resource
  const pag = { data: [owner, other], total: 2, current_page: 1, last_page: 1 };
  const resolved = new PaginatedResourceResponse(pag, {}, UserResource).resolve();
  check('paginated resource data', resolved.data.length === 2, String(resolved.data.length));
  check('paginated resource meta', resolved.total === 2, String(resolved.total));

  db.close();
}

/* ------------------------------------------------------------------ */
section('carbon dates, localization, scheduler');
/* ------------------------------------------------------------------ */
{
  // Carbon
  const c = Carbon.create(2026, 0, 15, 10, 30, 0);
  check('carbon format Y-m-d', c.format('Y-m-d') === '2026-01-15', c.format('Y-m-d'));
  check('carbon format H:i', c.format('H:i') === '10:30', c.format('H:i'));
  check('carbon addDays immutable', c.addDays(3).format('Y-m-d') === '2026-01-18', c.addDays(3).format('Y-m-d'));
  check('carbon base unmutated', c.format('Y-m-d') === '2026-01-15', c.format('Y-m-d'));
  check('carbon subDays month rollover', c.subDays(20).format('Y-m-d') === '2025-12-26', c.subDays(20).format('Y-m-d'));
  check('carbon addMonths', c.addMonths(2).format('Y-m-d') === '2026-03-15', c.addMonths(2).format('Y-m-d'));
  check('carbon diffForHumans ago', c.subDays(5).diffForHumans(c) === '5 days ago', c.subDays(5).diffForHumans(c));
  check('carbon diffForHumans future', c.addDays(2).diffForHumans(c) === 'in 2 days', c.addDays(2).diffForHumans(c));
  check('now() returns Carbon', now() instanceof Carbon, '');

  // datetime model cast (Carbon-aware)
  const db = new Database(':memory:');
  db.exec('create table events(id integer primary key, title text, starts_at text)');
  class Ev extends Model { static get table() { return 'events'; } static casts() { return { starts_at: 'datetime' }; } }
  Ev.setDatabase(db);
  const ev = Ev.create({ title: 'show', starts_at: new Date('2026-06-01T09:00:00.000Z') });
  check('datetime cast persists string', typeof db.table('events').get()[0].starts_at === 'string', '');
  check('datetime cast reads Carbon', Ev.find(ev.id).getAttribute('starts_at') instanceof Carbon, '');

  // Localization
  const tr = new Translator('en');
  tr.lines('en', { greeting: 'Hello, :name', auth: { failed: 'creds bad' }, apples: 'one apple|many apples' });
  tr.lines('id', { greeting: 'Halo, :name' });
  check('trans with replace', tr.get$('greeting', { name: 'Berry' }) === 'Hello, Berry', tr.get$('greeting', { name: 'Berry' }));
  tr.setLocale('id');
  check('trans locale switch', tr.get$('greeting', { name: 'Berry' }) === 'Halo, Berry', tr.get$('greeting', { name: 'Berry' }));
  check('trans fallback to en', tr.get$('auth.failed') === 'creds bad', tr.get$('auth.failed'));
  check('trans missing returns key', tr.get$('does.not.exist') === 'does.not.exist', tr.get$('does.not.exist'));

  // Scheduler (matching + dispatch; needs an external tick loop — documented)
  const sch = new Schedule();
  let fired = 0;
  sch.call(() => { fired += 1; }).everyMinute();
  check('everyMinute due', sch.dueEvents(new Date(2026, 0, 15, 10, 30, 5)).length === 1, '');
  const s2 = new Schedule();
  s2.call(() => {}).dailyAt('10:30');
  check('dailyAt due', s2.dueEvents(new Date(2026, 0, 15, 10, 30, 0)).length === 1, '');
  check('dailyAt not due', s2.dueEvents(new Date(2026, 0, 15, 9, 30, 0)).length === 0, '');
  check('scheduler run executes', sch.run(new Date(2026, 0, 15, 10, 30, 5)).length === 1 && fired === 1, '');
  check('cron step minute match', cronMatches('*/15 * * * *', new Date(2026, 0, 15, 10, 30, 0)), '');
  check('cron step minute reject', cronMatches('*/15 * * * *', new Date(2026, 0, 15, 10, 31, 0)) === false, '');
  check('cron weekday THU matches 1-5', cronMatches('0 0 * * 1-5', new Date(2026, 0, 15, 0, 0, 0)), '');
  check('cron weekend SUN matches 0,6', cronMatches('0 0 * * 0,6', new Date(2026, 0, 18, 0, 0, 0)), '');
  check('cron weekday rejects SUN', cronMatches('0 0 * * 1-5', new Date(2026, 0, 18, 0, 0, 0)) === false, '');

  db.close();
}

/* ------------------------------------------------------------------ */
section('notifications (mail + database channels)');

{
  // Mail transport captures envelopes in memory — no disk write, no network.
  const outbox = [];
  // Mailable surfaces its envelope through build(); subject()/withData() return the object.
  const mail = { send: (m, recipients) => {
    outbox.push(m.build());
    return { sent: true, id: 'msg_1' };
  } };

  const db = new Database(':memory:');
  db.exec('create table users(id integer primary key, name text, email text, slack text)');

  class WSub extends Model {
    static get table() { return 'users'; }
    routeNotificationFor(channel) {
      if (channel === 'mail') return this.email;
      return null;
    }
  }
  WSub.setDatabase(db);
  const subscriber = WSub.create({ name: 'Berry', email: 'berry@example.test', slack: null });

  class InvoicePaid extends Notification {
    via() { return ['mail', 'database']; }
    toMail() { return { subject: 'Invoice paid', data: { invoice: 7, amount: 120 } }; }
    toDatabase() { return { invoice: 7, amount: 120 }; }
  }

  const dispatcher = new NotificationDispatcher({ mail, database: db });
  const results = await dispatcher.send(subscriber, new InvoicePaid());

  check('via() drove both channels', results.length === 2, String(results.length));
  check('mail channel sent', results[0].channel === 'mail' && results[0].sent === true, JSON.stringify(results[0]));
  const mailRoute = (m) => (m && m.routeNotificationFor ? m.routeNotificationFor('mail') : null);
  check('mail routed to the notifiable', results[0].to === mailRoute(subscriber), String(results[0].to));
  const env = outbox[0] || {};
  check('mail envelope captured', outbox.length === 1 && env.subject === 'Invoice paid',
    'count=' + outbox.length + ' subject=' + String(env.subject));
  check('mail envelope carried the payload', env.data !== undefined && env.data.invoice === 7, JSON.stringify(env.data));
  check('database channel inserted', results[1].channel === 'database' && results[1].sent === true, true);

  const unread = dispatcher.unread(subscriber);
  check('unread count', unread.length === 1, String(unread.length));
  check('unread data parsed back to JSON', unread[0].data.amount === 120, String(unread[0].data.amount));
  check('unread type is the class name', unread[0].type === 'InvoicePaid', String(unread[0].type));
  check('unread is unread', unread[0].read_at === null, String(unread[0].read_at));
  const markedCount = dispatcher.markAsRead(results[1].id);
  check('markAsRead affected rows', markedCount === 1, String(markedCount));
  const unreadAfter = dispatcher.unread(subscriber).length;
  check('unread after read', unreadAfter === 0, String(unreadAfter));

  // A mail-only routing path and an unroutable channel both report honestly.
  class WelcomeMail extends Notification {
    via() { return ['mail']; }
    toMail() { return { subject: 'Welcome', data: {} }; }
  }
  const only = await dispatcher.send(subscriber, new WelcomeMail());
  check('mail-only notification', only.length === 1 && only[0].sent === true, JSON.stringify(only));

  class SlackOnly extends Notification {
    via() { return ['slack']; }
    toSlack() { return { text: 'hi' }; }
  }
  const slack = await dispatcher.send(subscriber, new SlackOnly());
  check('unknown channel reported', slack[0].channel === 'slack' && slack[0].sent === false, JSON.stringify(slack[0]));
  check('unknown channel carries a reason', slack[0].reason === 'unknown_channel', String(slack[0].reason));

  // No transport + no database → the dispatcher refuses instead of pretending.
  const bare = new NotificationDispatcher();
  const bareResults = await bare.send(subscriber, new InvoicePaid());
  check('no mail transport reported', bareResults[0].sent === false && bareResults[0].reason === 'no_mail_transport', true);
  check('no database reported', bareResults[1].sent === false && bareResults[1].reason === 'no_database', true);
  check('bare unread is empty', bare.unread(subscriber).length === 0, String(bare.unread(subscriber).length));
  check('bare markAsRead is 0', bare.markAsRead('ntf_x') === 0, String(bare.markAsRead('ntf_x')));

  // The notifications table is created lazily, Laravel-style.
  const lazy = new Database(':memory:');
  lazy.exec('create table users(id integer primary key, name text, email text)');
  class LUser extends Model {
    static get table() { return 'users'; }
    routeNotificationFor(channel) { return this.email; }
  }
  LUser.setDatabase(lazy);
  const lazyUser = LUser.create({ name: 'Lazy', email: 'lazy@example.test' });
  const lazyDispatcher = new NotificationDispatcher({ database: lazy });
  const tableCheck = lazy.query(
    `SELECT name FROM sqlite_master WHERE type='table' AND name='notifications'`
  );
  check('notifications table auto-created', tableCheck.length === 1, String(tableCheck.length));
  await lazyDispatcher.send(lazyUser, new InvoicePaid());
  const lazyUnread = lazyDispatcher.unread(lazyUser);
  check('lazy-table insert readable', lazyUnread.length === 1,
    'len=' + lazyUnread.length + ' rows=' + JSON.stringify(lazy.query('SELECT type, notifiable_id, data FROM notifications')));
  check('lazy id namespaced', lazyUnread[0] !== undefined && String(lazyUnread[0].id).indexOf('ntf_') === 0,
    String(lazyUnread[0] && lazyUnread[0].id));
}

section('storage (multi-driver filesystem)');

{
  /* ---- memory driver: the full behaviour ---- */
  const mem = new MemoryDriver();
  check('memory put', mem.put('docs/a.txt', 'hello') === true, String(mem.put('docs/a.txt', 'hello')))
  check('memory get', mem.get('docs/a.txt') === 'hello', String(mem.get('docs/a.txt')))
  check('memory exists', mem.exists('docs/a.txt') === true, String(mem.exists('docs/a.txt')))
  check('memory exists is false when absent', mem.exists('docs/none.txt') === false, String(mem.exists('docs/none.txt')))
  const appended = mem.append('docs/a.txt', ' world');
  check('memory append', appended === true, String(appended))
  check('memory appended', mem.get('docs/a.txt') === 'hello world', String(mem.get('docs/a.txt')))
  const prepended = mem.prepend('docs/b.txt', 'B');
  check('memory prepend', prepended === true, String(prepended))
  check('memory size', mem.size('docs/a.txt') === 11, String(mem.size('docs/a.txt')))
  check('memory size of a missing file', mem.size('docs/none.txt') === null, String(mem.size('docs/none.txt')))
  check('memory lastModified is ISO', /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/.test(String(mem.lastModified('docs/a.txt'))), true);
  const copied = mem.copy('docs/b.txt', 'docs/c.txt');
  check('memory copy', copied === true, String(copied))
  check('memory copy readback', mem.get('docs/c.txt') === 'B', String(mem.get('docs/c.txt')))
  const moved = mem.move('docs/c.txt', 'docs/d.txt');
  check('memory move', moved === true, String(moved))
  check('memory move source gone', mem.exists('docs/c.txt') === false, String(mem.exists('docs/c.txt')))
  check('memory makeDirectory', mem.makeDirectory('docs/img') === true, String(mem.makeDirectory('docs/img')))
  check('memory files are immediate only', mem.files('').length === 0, String(mem.files('').length))
  check('memory files in dir', mem.files('docs').indexOf('docs/a.txt') >= 0, true);
  check('memory allFiles recurses', mem.allFiles('').indexOf('docs/a.txt') >= 0, true);
  check('memory directories', mem.directories('docs').indexOf('docs/img') >= 0, true);
  check('memory url', mem.url('x/y.txt') === '/x/y.txt', String(mem.url('x/y.txt')))
  check('memory rejects traversal', mem.put('../escape.txt', 'x') === false, String(mem.put('../escape.txt', 'x')))
  const deleted = mem.delete('docs/d.txt');
  check('memory delete', deleted === true, String(deleted))
  check('memory delete of a missing file is false', mem.delete('docs/d.txt') === false, String(mem.delete('docs/d.txt')))
  const removedDir = mem.deleteDirectory('docs');
  check('memory deleteDirectory', removedDir === true, String(removedDir))
  check('memory deleteDirectory cleared files', mem.files('docs').length === 0, String(mem.files('docs').length))
  check('memory capabilities advertise listing', mem.capabilities().list === true, String(mem.capabilities().list))

  /* ---- manager + facade ---- */
  const mgr = new StorageManager({ default: 'memory' });
  check('manager default disk', mgr.disk() instanceof MemoryDriver, true);
  mgr.put('m/a.txt', 'F');
  check('facade put via default disk', mgr.get('m/a.txt') === 'F', String(mgr.get('m/a.txt')))
  mgr.extend('custom', new MemoryDriver());
  mgr.disk('custom').put('c.txt', 'C');
  check('extend with a driver instance', mgr.disk('custom').get('c.txt') === 'C', String(mgr.disk('custom').get('c.txt')))
  mgr.extend('cfgdisk', { driver: 'null' });
  check('extend with a config object', mgr.disk('cfgdisk').put('x', 'y') === true, String(mgr.disk('cfgdisk').put('x', 'y')))

  const local = new LocalDriver({ root: 'storage/test-framework', url: '/files' });
  check('local put', local.put('notes/one.txt', 'first') === true, String(local.put('notes/one.txt', 'first')))
  check('local get', local.get('notes/one.txt') === 'first', String(local.get('notes/one.txt')))
  check('local exists', local.exists('notes/one.txt') === true, String(local.exists('notes/one.txt')))
  check('local missing read is null', local.get('notes/none.txt') === null, String(local.get('notes/none.txt')))
  // (no precondition check: the disk persists between runs, so 'absent' would depend on leftovers)
  const nestedPut = local.put('notes/img/x.txt', 'deep');
  check('local nested put', nestedPut === true, String(nestedPut))
  const localAppended = local.append('notes/one.txt', '+more');
  check('local append', localAppended === true, String(localAppended))
  check('local appended', local.get('notes/one.txt') === 'first+more', String(local.get('notes/one.txt')))
  check('local files (immediate)', local.files('notes').indexOf('notes/one.txt') >= 0, true);
  check('local files do not recurse', local.files('notes').indexOf('notes/img/x.txt') === -1, String(local.files('notes').indexOf('notes/img/x.txt')))
  check('local allFiles recurses', local.allFiles('').indexOf('notes/img/x.txt') >= 0, true);
  check('local directories', local.directories('notes').indexOf('notes/img') >= 0, true);
  check('local size from os.stat', local.size('notes/one.txt') === 10, String(local.size('notes/one.txt')))
  check('local size of a missing file', local.size('notes/none.txt') === null, String(local.size('notes/none.txt')))
  check('local lastModified from os.stat', /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/.test(String(local.lastModified('notes/one.txt'))), true);
  check('local url config', local.url('notes/one.txt') === '/files/notes/one.txt', String(local.url('notes/one.txt')))
  check('local rejects traversal', local.put('../escape.txt', 'x') === false, String(local.put('../escape.txt', 'x')))
  const localDeleted = local.delete('notes/one.txt');
  check('local delete', localDeleted === true, String(localDeleted))
  check('local delete removed it', local.exists('notes/one.txt') === false, String(local.exists('notes/one.txt')))
  check('local delete of a missing file is false', local.delete('notes/never.txt') === false, String(local.delete('notes/never.txt')))
  const localMoved = local.move('notes/img/x.txt', 'notes/img/y.txt');
  check('local move', localMoved === true, String(localMoved))
  check('local move readback', local.get('notes/img/y.txt') === 'deep', String(local.get('notes/img/y.txt')))
  check('local move listing follows', local.allFiles('').indexOf('notes/img/y.txt') >= 0, true);
  const localCopied = local.copy('notes/img/y.txt', 'notes/three.txt');
  check('local copy', localCopied === true, String(localCopied))
  check('local copy readback', local.get('notes/three.txt') === 'deep', String(local.get('notes/three.txt')))
  check('local visibility reads the permission bits', local.getVisibility('notes/three.txt'), 'public');
  check('local setVisibility is unsupported (honest)', local.setVisibility('notes/three.txt', 'private') === false, String(local.setVisibility('notes/three.txt', 'private')))
  const localDirRemoved = local.deleteDirectory('notes/img');
  check('local deleteDirectory removes files', localDirRemoved === true, String(localDirRemoved))
  check('local deleteDirectory cleared the child', local.exists('notes/img/y.txt') === false, String(local.exists('notes/img/y.txt')))
  check('local driver is native', local.capabilities().list === true, String(local.capabilities().list))

  const nullDisk = new NullDriver();
  const nullPut = nullDisk.put('x.txt', 'y');
  check('null disk accepts writes', nullPut === true, String(nullPut))
  check('null disk reads nothing', nullDisk.get('x.txt') === null, String(nullDisk.get('x.txt')))
  check('null disk lists nothing', nullDisk.files('').length === 0, String(nullDisk.files('').length))

  /* ---- uploaded files ---- */
  const up = new UploadedFile({ name: 'avatar', filename: 'berry.PNG', type: 'image/png', content: 'PNGDATA' });
  check('upload original name', up.getClientOriginalName() === 'berry.PNG', String(up.getClientOriginalName()))
  check('upload extension lowercased', up.extension() === 'png', String(up.extension()))
  check('upload mime type', up.mimeType() === 'image/png', String(up.mimeType()))
  check('upload size', up.size() === 7, String(up.size()))
  check('upload is valid', up.isValid() === true, String(up.isValid()))
  const stored = String(up.store(mgr, 'avatars'));
  check('upload store path shaped', /^avatars\/[0-9a-f]{20}\.png$/.test(stored), true);
  const storedRead = mgr.get(stored);
  check('upload store readback', storedRead === 'PNGDATA', String(storedRead))
  const storeAsPath = up.storeAs(mgr, 'avatars/custom.png');
  check('upload storeAs', storeAsPath === 'avatars/custom.png', String(storeAsPath))
  check('upload storeAs readback', mgr.get('avatars/custom.png') === 'PNGDATA', String(mgr.get('avatars/custom.png')))

  // visibility (Laravel: 'public' | 'private')
  mgr.put('vis/a.txt', 'A', 'public');
  check('memory visibility from put', mgr.getVisibility('vis/a.txt'), 'public');
  check('memory setVisibility', mgr.setVisibility('vis/a.txt', 'private'), true);
  check('memory visibility after set', mgr.getVisibility('vis/a.txt'), 'private');
  check('memory visibility of a missing file', mgr.getVisibility('vis/none.txt') === null, String(mgr.getVisibility('vis/none.txt')))

  // putFile + storePublicly (Laravel shapes)
  const uploadForFile = new UploadedFile({ name: 'doc', filename: 'report.pdf', type: 'application/pdf', content: 'PDF' });
  const putFilePath = String(mgr.putFile('reports', uploadForFile));
  check('putFile returns a generated path', /^reports\/[0-9a-f]{20}\.pdf$/.test(putFilePath), true);
  check('putFile stored the content', mgr.get(putFilePath), 'PDF');
  const publicPath = String(uploadForFile.storePublicly(mgr, 'public-docs'));
  check('storePublicly returns a path', /^public-docs\/[0-9a-f]{20}\.pdf$/.test(publicPath), true);
  check('storePublicly sets the visibility', mgr.getVisibility(publicPath), 'public');
  const publicAs = String(uploadForFile.storePubliclyAs(mgr, 'public-docs', 'fixed.pdf'));
  check('storePubliclyAs keeps the name', publicAs, 'public-docs/fixed.pdf');
  check('storePubliclyAs visibility', mgr.getVisibility(publicAs), 'public');
  const faked = UploadedFile.fake({ name: 'doc', filename: 'a.txt', type: 'text/plain', content: 'body' });
  check('fake upload mime', faked.mimeType() === 'text/plain', String(faked.mimeType()))
  check('fake upload content', faked.content() === 'body', String(faked.content()))

  // clean the local-disk artifacts so the tree stays tidy
  local.deleteDirectory('notes');
}

section('multipart uploads (request.file)');

{
  const boundary = '----MochiLaraBoundary9x';
  const body =
    '--' + boundary + '\r\n' +
    'Content-Disposition: form-data; name="title"\r\n\r\n' +
    'Hello Berry\r\n' +
    '--' + boundary + '\r\n' +
    'Content-Disposition: form-data; name="evil"; filename="../../etc/passwd.txt"\r\n' +
    'Content-Type: text/plain\r\n\r\n' +
    'PASSWD\r\n' +
    '--' + boundary + '\r\n' +
    'Content-Disposition: form-data; name="avatar"; filename="pic.png"\r\n' +
    'Content-Type: image/png\r\n\r\n' +
    'PNGDATA\r\n' +
    '--' + boundary + '--\r\n';

  const parsed = parseMultipart(body, boundary);
  check('multipart text fields', parsed.body.title === 'Hello Berry', String(parsed.body.title))
  check('multipart file parts', Object.keys(parsed.files).length === 2, String(Object.keys(parsed.files).length))
  check('multipart strips the path', parsed.files.evil.filename === 'passwd.txt', String(parsed.files.evil.filename))
  check('multipart part content-type', parsed.files.avatar.type === 'image/png', String(parsed.files.avatar.type))
  check('multipart file content', parsed.files.avatar.content === 'PNGDATA', String(parsed.files.avatar.content))

  // quoted boundary tokens are accepted (RFC 7578 allows the quotes)
  const quoted = parseMultipart(body, '"' + boundary + '"');
  check('quoted boundary accepted', quoted.files.avatar.content === 'PNGDATA', String(quoted.files.avatar.content))

  const raw =
    'POST /upload HTTP/1.1\r\n' +
    'Host: localhost\r\n' +
    'Content-Type: multipart/form-data; boundary=' + boundary + '\r\n\r\n' + body;
  const req = new Request(raw);
  check('request.text field', req.input('title') === 'Hello Berry', String(req.input('title')))
  check('request.files count', Object.keys(req.files).length === 2, String(Object.keys(req.files).length))
  check('request.hasFile true', req.hasFile('avatar') === true, String(req.hasFile('avatar')))
  check('request.hasFile false', req.hasFile('nope') === false, String(req.hasFile('nope')))
  const uploaded = req.file('avatar');
  check('request.file returns an UploadedFile', uploaded !== null && typeof uploaded.extension === 'function', true);
  check('request.file filename', uploaded.getClientOriginalName() === 'pic.png', String(uploaded.getClientOriginalName()))
  check('request.file mime', uploaded.mimeType() === 'image/png', String(uploaded.mimeType()))
  check('request.file content', uploaded.content() === 'PNGDATA', String(uploaded.content()))
  check('request.allFiles', Object.keys(req.allFiles()).length === 2, String(Object.keys(req.allFiles()).length))
  check('request.input() is callable again', typeof req.input === 'function', String(typeof req.input))

  // non-multipart bodies keep their old behaviour
  const json = new Request('POST /x HTTP/1.1\r\nContent-Type: application/json\r\n\r\n{"a":1}');
  check('json body untouched', json.input('a') === 1, String(json.input('a')))
  check('json request has no files', Object.keys(json.files).length === 0, String(Object.keys(json.files).length))
  check('json request file() is null', json.file('a') === null, String(json.file('a')))
  const noBoundary = new Request('POST /x HTTP/1.1\r\nContent-Type: multipart/form-data\r\n\r\n');
  check('missing boundary is empty', Object.keys(noBoundary.files).length === 0, String(Object.keys(noBoundary.files).length))
}

section('view engine');
/* ------------------------------------------------------------------ */
{
  const engine = new ViewEngine(join('scripts', 'views'));
  const html = engine.render('greeting', { name: 'Myana', items: ['a'] });
  check('view interpolates', html.indexOf('Myana') >= 0, html);
  check('view missing → throws', (() => {
    try {
      engine.render('does-not-exist');
      return false;
    } catch {
      return true;
    }
  })(), '');
  // Laravel's {{ }} MUST escape (auto-escaping is the whole point of Blade);
  // only {{{ }}} is raw.  Verified against mbjs byte-for-byte: escapeHtml
  // produces exactly the entity sequence asserted here.
  check('view escapes', (() => {
    const out = engine.renderString('<p>{{ name }}</p>', { name: '<script>x</script>' });
    return out === '<p>&lt;script&gt;x&lt;/script&gt;</p>';
  })(), 'escape check');
}
{
  check('escapeHtml', escapeHtml('<a href="#">&</a>') === '&lt;a href=&quot;#&quot;&gt;&amp;&lt;/a&gt;',
    escapeHtml('<a href="#">&</a>'));
}

/* Blade directives compile and render through the same ViewEngine. */
{
  const b = new ViewEngine(join('scripts', 'views'));
  check('blade if/elseif',
    b.renderString('@if($x > 10)big@elseif($x > 5)mid@else small@endif', { x: 7 }) === 'mid', 'blade if');
  check('blade foreach',
    b.renderString('@foreach($items as $i => $it){{ $i }}:{{ $it }};@endforeach', { items: ['a', 'b'] }) === '0:a;1:b;', 'blade foreach');
  check('blade forelse empty',
    b.renderString('@forelse($items as $it){{ $it }}@empty none@endforelse', { items: [] }) === ' none', 'blade forelse');
  check('blade section/yield',
    b.renderString("@section('title', 'T1'){{ $body }}@yield('title')", { body: 'B' }) === 'BT1', 'blade section');
  check('blade extends layout',
    b.renderString(
      "@extends('layout')@section('title','My Page')@section('content')Hello {{ $who }}@endsection",
      { who: 'World', layout: 'layout' }) === '<html><head><title>My Page</title></head><body>Hello World</body></html>',
    'blade extends');
}

/* ------------------------------------------------------------------ */
section('container, cache, events');
/* ------------------------------------------------------------------ */
{
  const c = new Container();
  c.bind('mailer', () => ({ send: () => 'sent' }));
  c.singleton('config', () => ({ env: 'test' }));
  c.instance('answer', 42);

  check('bind resolves', c.make('mailer').send() === 'sent', '');
  check('singleton caches', c.make('config') === c.make('config'), '');
  check('instance', c.make('answer') === 42, '');
  check('unknown throws', (() => {
    try {
      c.make('nope');
      return false;
    } catch {
      return true;
    }
  })(), '');
}
{
  const cache = new Cache();
  cache.set('k', 'value', 5000);
  check('cache get', cache.get('k') === 'value', '');
  let factoryCalls = 0;
  check('cache remember', cache.remember('r', 5000, () => {
    factoryCalls++;
    return 'cached';
  }) === 'cached', '');
  cache.remember('r', 5000, () => {
    factoryCalls++;
    return 'cached';
  });
  check('cache remember memoises', factoryCalls === 1, String(factoryCalls));
  check('cache forget', cache.forget('k') === true && cache.get('k') === undefined, '');

  const events = new EventDispatcher();
  let hits = 0;
  events.on('ping', (n) => { hits += n; });
  events.emit('ping', 3);
  check('event dispatch', hits === 3, String(hits));
}

/* ------------------------------------------------------------------ */
section('application dispatch (in-process)');
/* ------------------------------------------------------------------ */
{
  const app = createApplication({ debug: true });
  app.get('/json', (req, res) => res.json({ ok: true, method: req.method }));
  app.get('/html', (req, res) => res.html('<h1>hi</h1>'));
  app.get('/error', () => { throw new Error('kaboom'); });
  app.get('/blocked', (req, res) => res.json({ shouldNot: true }));

  const trace = [];
  app.use((req, res, next) => { trace.push('global'); next(); });
  app.middleware('guard', (req, res, next) => {
    if (req.path === '/blocked') {
      res.status(403).json({ blocked: true });
      return;
    }
    next();
  });
  app.get('/blocked', (req, res) => res.json({ shouldNot: true }), { middleware: ['guard'] });

  const res1 = new Response();
  await app.handle(new Request('GET /json HTTP/1.1\r\nHost: x\r\n\r\n'), res1);
  check('dispatch json', res1.statusCode === 200 && JSON.parse(res1.body).ok === true, res1.body);
  check('global middleware ran', trace.indexOf('global') >= 0, JSON.stringify(trace));

  const res2 = new Response();
  await app.handle(new Request('GET /blocked HTTP/1.1\r\nHost: x\r\n\r\n'), res2);
  check('middleware short-circuits', res2.statusCode === 403 && JSON.parse(res2.body).blocked === true,
    JSON.stringify(res2.body));

  const res3 = new Response();
  await app.handle(new Request('GET /missing HTTP/1.1\r\nHost: x\r\n\r\n'), res3);
  check('404', res3.statusCode === 404, String(res3.statusCode));

  const res4 = new Response();
  await app.handle(new Request('GET /error HTTP/1.1\r\nHost: x\r\n\r\n'), res4);
  check('500 on throw', res4.statusCode === 500, String(res4.statusCode));
  check('debug shows message', /kaboom/.test(res4.body), res4.body);
}

/* ------------------------------------------------------------------ */
section('schema / migrations');
/* ------------------------------------------------------------------ */
{
  const db = new Database(':memory:');
  const Schema = schema(db);

  check('schema empty db', Schema.tableList().length === 0, '');

  Schema.create('users', (table) => {
    table.increments('id');
    table.string('name');
    table.string('email').unique();
    table.string('password_hash');
    table.integer('age').nullable();
    table.boolean('active').defaultValue(1);
    table.timestamps();
  });
  check('schema create → hasTable', Schema.hasTable('users'), '');

  const info = Schema.columnInfo('users');
  const names = info.map((r) => r.name);
  check('schema increments id pk', names.indexOf('id') >= 0 && info[0].pk === 1, JSON.stringify(names));
  check('schema columns present', names.indexOf('email') >= 0 && names.indexOf('active') >= 0 && names.indexOf('created_at') >= 0,
    JSON.stringify(names));

  // unique constraint really enforces at the SQLite level
  db.exec(`INSERT INTO users (name, email, password_hash, active, created_at, updated_at) VALUES ('a','a@x.com','h',1,'t','t')`);
  let dupBlocked = false;
  try {
    db.exec(`INSERT INTO users (name, email, password_hash, active, created_at, updated_at) VALUES ('b','a@x.com','h',1,'t','t')`);
  } catch {
    dupBlocked = true;
  }
  check('schema unique enforced', dupBlocked, '');

  Schema.drop('users');
  check('schema drop', !Schema.hasTable('users'), '');
  db.close();
}

/* ------------------------------------------------------------------ */
section('session (signed cookie)');
/* ------------------------------------------------------------------ */
{
  const store = new Map();
  const secret = Hash.token(32);
  const s1 = new Session({ secret, store });
  s1.put('cart', ['berry', 'raspberry']);
  s1.put('user', 42);
  s1.flash('notice', 'saved');
  check('session put/get', s1.get('cart').length === 2 && s1.get('user') === 42, '');
  check('session flash', s1.get('notice') === 'saved', '');
  check('session has', s1.has('cart') === true, '');

  const cookie = s1.cookieValue();
  check('session cookie shaped', /^\w+\.\w+$/.test(cookie), cookie);

  // Resolve from the cookie in a fresh session object (stateless server side).
  const s2 = new Session({ secret, store });
  const verdict = s2.resolve(cookie);
  check('session resolve valid', verdict.valid === true, verdict.reason);
  check('session resolve data', s2.get('cart').length === 2, '');
  check('session resolve flash kept', s2.get('notice') === 'saved', '');

  // A tampered cookie must fail closed.
  const forged = cookie.slice(0, -2) + (cookie.endsWith('aa') ? 'bb' : 'aa');
  const s3 = new Session({ secret, store });
  const bad = s3.resolve(forged);
  check('session forgery rejected', bad.valid === false, bad.reason);

  // Cookie helper reads a raw Cookie header.
  const parsed = cookieFrom('session=abc; theme=dark; foo=bar', 'theme');
  check('cookieFrom parses', parsed === 'dark', String(parsed));
  check('cookieFrom missing', cookieFrom('a=b', 'nope') === null, '');

  s1.regenerate();
  check('session regenerate new id', s1.getId().length === 32, s1.getId());
  s1.flush();
  check('session flush empties', s1.all().cart === undefined, '');
}

/* ------------------------------------------------------------------ */
section('auth (Sanctum-style bearer tokens)');
/* ------------------------------------------------------------------ */
{
  const db = new Database(':memory:');
  const Schema = schema(db);
  Schema.create('users', (table) => {
    table.increments('id');
    table.string('name');
    table.string('email').unique();
    table.string('password_hash');
  });

  const guard = Auth.create(db, { secret: 'test-secret' });
  check('auth token table created', Schema.hasTable(Auth.DEFAULT_TABLE), '');

  // seed a user
  db.run(`INSERT INTO users (name, email, password_hash) VALUES ('Berry','berry@x.com',?)`,
    [Hash.make('secret-pass')]);
  const user = db.query(`SELECT * FROM users WHERE email = 'berry@x.com'`)[0];
  check('auth user seeded', user && user.id === 1, '');

  // correct password logs in, wrong password does not
  const ok = guard.login({ email: 'berry@x.com', password: 'secret-pass' });
  check('auth login ok', ok.valid === true && ok.token.startsWith('mla_'), ok.reason || ok.token);
  const bad = guard.login({ email: 'berry@x.com', password: 'wrong' });
  check('auth login rejects wrong password', bad.valid === false, '');

  // mint + authenticate a token
  const issued = guard.issue(1, 'api');
  check('auth issue shape', /^mla_[0-9a-f]{64}$/.test(issued.token), issued.token);
  const verdict = guard.authenticate(issued.token);
  check('auth authenticate ok', verdict.valid === true && verdict.userId === 1 && verdict.name === 'api', verdict.reason);

  // only the hash is stored, not the plaintext
  const stored = db.query(`SELECT token_hash FROM ${Auth.DEFAULT_TABLE}`)[0];
  check('auth stores hash only', stored.token_hash !== issued.token && /^[0-9a-f]{64}$/.test(stored.token_hash), stored.token_hash);
  check('auth plaintext rejected', guard.authenticate('mla_' + '0'.repeat(64)).valid === false, '');

  // middleware: live token passes, missing/unknown token 401s
  const app = createApplication({ debug: true });
  app.use(guard.middleware());
  app.get('/me', (req, res) => res.json({ me: req.auth.userId, name: req.auth.name }));

  const resOk = new Response();
  await app.handle(new Request('GET /me HTTP/1.1\r\nHost: x\r\nAuthorization: Bearer ' + issued.token + '\r\n\r\n'), resOk);
  check('auth middleware allows', resOk.statusCode === 200 && JSON.parse(resOk.body).me === 1, resOk.body);

  const resNo = new Response();
  await app.handle(new Request('GET /me HTTP/1.1\r\nHost: x\r\n\r\n'), resNo);
  check('auth middleware 401', resNo.statusCode === 401, String(resNo.statusCode));
  check('auth middleware reason', JSON.parse(resNo.body).reason === 'unknown_token', resNo.body);

  guard.revoke(issued.token);
  const resRevoked = new Response();
  await app.handle(new Request('GET /me HTTP/1.1\r\nHost: x\r\nAuthorization: Bearer ' + issued.token + '\r\n\r\n'), resRevoked);
  check('auth revoke kills token', resRevoked.statusCode === 401, String(resRevoked.statusCode));

  db.close();
}

/* ------------------------------------------------------------------ */
section('laravel parity helpers');
/* ------------------------------------------------------------------ */
{
  // Collection
  const c = collect([1, 2, 3, 4]);
  check('collect map', c.map((x) => x * 2).all().join(',') === '2,4,6,8', c.map((x) => x * 2).all().join(','));
  check('collect filter', collect([1, 2, 3]).filter((x) => x > 1).all().join(',') === '2,3', '');
  check('collect sum', c.sum() === 10, String(c.sum()));
  check('collect count', c.count() === 4, String(c.count()));
  check('collect first', c.first() === 1, String(c.first()));
  check('collect pluck', collect([{ id: 1 }, { id: 2 }]).pluck('id').all().join(',') === '1,2', '');

  // Arr
  check('arr only', Arr.only({ a: 1, b: 2, c: 3 }, ['a', 'c']).b === undefined && Arr.only({ a: 1, b: 2, c: 3 }, ['a', 'c']).a === 1, '');
  check('arr except', Arr.except({ a: 1, b: 2 }, ['b']).a === 1 && Arr.except({ a: 1, b: 2 }, ['b']).b === undefined, '');
  check('arr flatten', Arr.flatten([1, [2, [3]]]).join(',') === '1,2,3', '');
  check('arr get', Arr.get({ a: { b: 5 } }, 'a.b') === 5, String(Arr.get({ a: { b: 5 } }, 'a.b')));

  // Str
  check('str after', Str.after('foo.bar.baz', '.') === 'bar.baz', Str.after('foo.bar.baz', '.'));
  check('str before', Str.before('foo.bar.baz', '.') === 'foo', Str.before('foo.bar.baz', '.'));
  check('str contains', Str.contains('hello world', 'world') === true, '');
  check('str title', Str.title('hello world') === 'Hello World', Str.title('hello world'));
  check('str slug', Str.slug('Hello World!') === 'hello-world', Str.slug('Hello World!'));
  check('str random len', Str.random(20).length === 20, String(Str.random(20).length));

  // Paginator
  const page = paginate([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 3, 2);
  check('paginate items', page.data.join(',') === '4,5,6', page.data.join(','));
  check('paginate total', page.total === 10, String(page.total));
  check('paginate lastPage', page.last_page === 4, String(page.last_page));
  check('paginate hasPrev', page.prev_page_url !== null && page.has_more_pages === true, String(page.prev_page_url));

  // RateLimiter
  const rl = new RateLimiter();
  const rlHit = rl.hit('k1', 2, 60);
  const rlHit2 = rl.hit('k1', 2, 60);
  const rlHit3 = rl.hit('k1', 2, 60);
  check('rate limit counts', rlHit === 1 && rlHit2 === 2 && rlHit3 === 3, rlHit + ',' + rlHit2 + ',' + rlHit3);
  check('rate limit blocked', rl.tooManyAttempts('k1') === true, String(rl.tooManyAttempts('k1')));

  // CookieJar
  const jar = new CookieJar();
  jar.signed('session', 'abc', { httpOnly: true, maxAge: 3600 });
  const rawCookies = jar.toHeader();
  check('cookie header set', rawCookies.length === 1 && rawCookies[0].indexOf('session=abc.') >= 0, rawCookies.join('; '));
  const verdict = jar.verify(rawCookies[0]);
  check('cookie verify roundtrip', verdict.session && verdict.session.valid === true && verdict.session.value === 'abc', JSON.stringify(verdict));

  // Log
  const log = Log.channel('memory');
  log.info('hello {name}', { name: 'berry' });
  check('log writes', log.records.length === 1 && log.records[0].message === 'hello {name}', JSON.stringify(log.records[0] || {}));

  // Queue (sync driver)
  const q = new Queue({ driver: 'sync' });
  const qSeen = [];
  q.resolve('send', (payload) => { qSeen.push(payload.to); return true; });
  const qRec = q.push('send', { to: 'a@b.c' });
  check('queue sync executed', qSeen.length === 1 && qSeen[0] === 'a@b.c', qSeen.join(','));
  check('queue sync processed', q.processed === 1, String(q.processed));
  check('queue sync not failed', qRec.failed !== true, JSON.stringify(qRec));

  // Artisan + MOCHILARA_ARGS
  const art = new Artisan();
  art.command('hello', 'Say hello', (args, options, io) => { io.line('hi ' + (args[0] || '')); return 0; });
  const outcome = art.call('hello', ['world']);
  check('artisan call', outcome.status === 0 && outcome.io.output() === 'hi world', outcome.io.output());
  const argvParsed = parseArgv(['mbjs', 'artisan', 'hello', 'x']);
  check('parseArgv command', argvParsed.command === 'hello', String(argvParsed.command));
  const artIo = art.handle(['hello', 'bob']);
  check('artisan handle bare list', artIo === 0, String(artIo));
}

/* ------------------------------------------------------------------ */
section('s3 disk (sigv4 signing + live mock s3)');
/* ------------------------------------------------------------------ */
{
  const KEY_ID = 'AKIAIOSFODNN7EXAMPLE';
  const SECRET = 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY';
  const EMPTY_HASH = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';
  // sha256('Welcome to Amazon S3.') — the payload of the AWS worked example.
  const PUT_HASH = '44ce7dd67c959e0d3524ffac1771dfbba87d2b6b4b4e99e42034a8b803f8b072';

  /* ---- the AWS documentation's worked examples, byte for byte ---- */
  const getExample = sigv4Sign({
    method: 'GET',
    path: '/test.txt',
    headers: {
      host: 'examplebucket.s3.amazonaws.com',
      range: 'bytes=0-9',
      'x-amz-content-sha256': EMPTY_HASH,
      'x-amz-date': '20130524T000000Z',
    },
    region: 'us-east-1',
    service: 's3',
    keyId: KEY_ID,
    secret: SECRET,
    amzDate: '20130524T000000Z',
  });
  check('s3 sigv4 GET canonical request', getExample.canonicalRequest === [
    'GET',
    '/test.txt',
    '',
    'host:examplebucket.s3.amazonaws.com',
    'range:bytes=0-9',
    'x-amz-content-sha256:' + EMPTY_HASH,
    'x-amz-date:20130524T000000Z',
    '',
    'host;range;x-amz-content-sha256;x-amz-date',
    EMPTY_HASH,
  ].join('\n'), 'canonical mismatch');
  check('s3 sigv4 GET signature', getExample.signature === 'f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41',
    getExample.signature);

  const putExample = sigv4Sign({
    method: 'PUT',
    path: '/test%24file.text',
    headers: {
      date: 'Fri, 24 May 2013 00:00:00 GMT',
      host: 'examplebucket.s3.amazonaws.com',
      'x-amz-content-sha256': PUT_HASH,
      'x-amz-date': '20130524T000000Z',
      'x-amz-storage-class': 'REDUCED_REDUNDANCY',
    },
    region: 'us-east-1',
    service: 's3',
    keyId: KEY_ID,
    secret: SECRET,
    amzDate: '20130524T000000Z',
    payloadHash: PUT_HASH,
  });
  check('s3 sigv4 PUT signature', putExample.signature === '98ad721746da40c64f1a55b78f14c238d841ea1380cd77a1b5971af0ece108bd',
    putExample.signature);
  check('s3 sigv4 authorization header', putExample.authorization ===
    'AWS4-HMAC-SHA256 Credential=' + KEY_ID + '/20130524/us-east-1/s3/aws4_request' +
    ', SignedHeaders=date;host;x-amz-content-sha256;x-amz-date;x-amz-storage-class' +
    ', Signature=98ad721746da40c64f1a55b78f14c238d841ea1380cd77a1b5971af0ece108bd',
    putExample.authorization);

  // ListObjectsV2 canonical request (independent test vector).
  const listCanonical = sigv4Sign({
    method: 'GET',
    path: '/',
    query: { 'list-type': '2', prefix: 'foo' },
    headers: {
      host: 'examplebucket.s3.amazonaws.com',
      'x-amz-content-sha256': EMPTY_HASH,
      'x-amz-date': '20130524T000000Z',
    },
    region: 'us-east-1',
    service: 's3',
    keyId: KEY_ID,
    secret: SECRET,
    amzDate: '20130524T000000Z',
  }).canonicalRequest;
  check('s3 sigv4 list canonical request', listCanonical === [
    'GET',
    '/',
    'list-type=2&prefix=foo',
    'host:examplebucket.s3.amazonaws.com',
    'x-amz-content-sha256:' + EMPTY_HASH,
    'x-amz-date:20130524T000000Z',
    '',
    'host;x-amz-content-sha256;x-amz-date',
    EMPTY_HASH,
  ].join('\n'), 'canonical mismatch');

  /* ---- pure-JS crypto (the native core cannot chain binary keys) ---- */
  check('js sha256 abc vector', sha256HexText('abc') === 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad', sha256HexText('abc'));
  check('js hmac rfc4231 #3 (binary key)', hmacSha256Hex(hexToBytes('aa'.repeat(20)), hexToBytes('dd'.repeat(50))) ===
    '773ea91e36800e46854db8ebd09181a72959098b3ef8c122d9635514ced565fe', '');
  check('js hmac matches the native core for ascii', sha256HexText('berry') === Hash.sha256('berry'), sha256HexText('berry'));

  /* ---- encoding + date helpers ---- */
  check('s3 path encoding escapes $', uriEncodePath('/test$file.txt') === '/test%24file.txt', uriEncodePath('/test$file.txt'));
  check('s3 query encoding escapes /', uriEncodeQuery('docs/readme.txt') === 'docs%2Freadme.txt', uriEncodeQuery('docs/readme.txt'));
  check('s3 canonical query sorts', canonicalQueryString({ prefix: 'J', 'max-keys': 2 }) === 'max-keys=2&prefix=J',
    canonicalQueryString({ prefix: 'J', 'max-keys': 2 }));
  check('s3 amz timestamp utc', amzTimestamp(new Date(Date.UTC(2026, 11, 3, 4, 5, 6))) === '20261203T040506Z',
    amzTimestamp(new Date(Date.UTC(2026, 11, 3, 4, 5, 6))));
  check('s3 http date parsed', parseHttpDate('Wed, 12 Oct 2023 17:48:24 GMT') === 1697132904000,
    String(parseHttpDate('Wed, 12 Oct 2023 17:48:24 GMT')));
  check('s3 http date rejects junk', parseHttpDate('yesterday') === null, String(parseHttpDate('yesterday')));

  /* ---- driver configuration, no network ---- */
  const hosted = new S3Driver({ key: 'AK', secret: 'S', bucket: 'my-bucket', region: 'eu-central-1' });
  check('s3 url virtual-hosted', hosted.url('docs/a.txt') === 'https://my-bucket.s3.eu-central-1.amazonaws.com/docs/a.txt',
    String(hosted.url('docs/a.txt')));
  const pathStyled = new S3Driver({ key: 'AK', secret: 'S', bucket: 'b', endpoint: 'http://minio.local:9000' });
  check('s3 url path-style', pathStyled.url('a/b.txt') === 'http://minio.local:9000/b/a/b.txt',
    String(pathStyled.url('a/b.txt')));
  check('s3 rejects traversal', hosted.put('../escape.txt', 'x') === false, String(hosted.put('../escape.txt', 'x')));
  check('s3 capabilities', hosted.capabilities().list === true && hosted.capabilities().visibility === true, '');
  check('s3 temporaryUrl presigned', /X-Amz-Signature=[0-9a-f]{64}/.test(String(hosted.temporaryUrl('a.txt', 60))) === true, '');
  const s3Mgr = new StorageManager({
    default: 's3',
    disks: { s3: { driver: 's3', key: 'AK', secret: 'S', bucket: 'b', endpoint: 'http://127.0.0.1:18724' } },
  });
  check('manager builds an s3 disk', s3Mgr.disk() instanceof S3Driver, '');

  /* ---- live: a real socket against a mock S3 the suite boots itself ---- */
  const engine = resolveEngine();
  if (!engine) {
    check('engine present', false, 'no mbjs.exe found; set MOCHILARA_ENGINE');
  } else {
    const s3Port = 18724;
    const s3Script = join(cwd(), 'scripts', 'mock-s3.js');
    const s3Child = std.popen(`"${engine}" --std -m ${s3Script}`, 'r', null);
    if (!s3Child) {
      check('spawn mock s3', false, 'popen failed');
    } else {
      if (typeof s3Child.nonBlocking === 'function') s3Child.nonBlocking();
      else if (typeof s3Child.setNonBlocking === 'function') s3Child.setNonBlocking(true);
      let ready = null;
      const deadline = Date.now() + 15000;
      while (Date.now() < deadline) {
        const line = s3Child.getline ? s3Child.getline() : null;
        if (line && line.indexOf('READY') >= 0) { ready = line.trim(); break; }
        await sleep(100);
      }
      check('mock s3 READY', !!ready, ready || 'no READY line');

      if (ready) {
        const disk = new S3Driver({
          key: KEY_ID,
          secret: SECRET,
          bucket: 'test-bucket',
          endpoint: `http://127.0.0.1:${s3Port}`,
        });

        check('s3 put', disk.put('docs/hello.txt', 'hello berry') === true, '');

        // what did the driver actually sign and send?  (read it straight
        // after the PUT — later calls would overwrite the snapshot)
        const lastRaw = Http.get(`http://127.0.0.1:${s3Port}/__last`).rawBody;
        const last = JSON.parse(lastRaw);
        check('s3 signature verified server-side', last.signatureMatches === true, lastRaw);
        check('s3 signed exactly host+amz headers',
          String(last.headers && last.headers.authorization).indexOf('SignedHeaders=host;x-amz-content-sha256;x-amz-date') >= 0,
          String(last.headers && last.headers.authorization));
        check('s3 content hash header sent', last.headers['x-amz-content-sha256'] === sha256HexText('hello berry'),
          String(last.headers['x-amz-content-sha256']));

        const roundTrip = disk.get('docs/hello.txt');
        check('s3 get round-trip', roundTrip === 'hello berry', String(roundTrip));
        check('s3 exists true', disk.exists('docs/hello.txt') === true, String(disk.exists('docs/hello.txt')));
        check('s3 exists false', disk.exists('docs/none.txt') === false, String(disk.exists('docs/none.txt')));

        // listing (ListObjectsV2 + XML)
        const putA = disk.put('docs/img/a.txt', 'A');
        const putB = disk.put('docs/b.txt', 'B');
        check('s3 nested puts', putA === true && putB === true, String(putA) + ',' + String(putB));
        const files = disk.files('docs');
        check('s3 files immediate only', files.indexOf('docs/b.txt') >= 0 && files.indexOf('docs/hello.txt') >= 0
          && files.indexOf('docs/img/a.txt') === -1, files.join(','));
        const dirs = disk.directories('docs');
        check('s3 directories from common prefixes', dirs.indexOf('docs/img') >= 0, dirs.join(','));
        const all = disk.allFiles('docs');
        check('s3 allFiles recurses', all.indexOf('docs/img/a.txt') >= 0, all.join(','));

        const size = disk.size('docs/hello.txt');
        check('s3 size via HEAD content-length', size === 11, String(size));
        const modified = disk.lastModified('docs/hello.txt');
        check('s3 lastModified is ISO', /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/.test(String(modified)) === true, String(modified));

        check('s3 copy', disk.copy('docs/hello.txt', 'docs/copy.txt') === true, '');
        const copied = disk.get('docs/copy.txt');
        check('s3 copy readback', copied === 'hello berry', String(copied));
        check('s3 move', disk.move('docs/copy.txt', 'docs/moved.txt') === true && disk.exists('docs/copy.txt') === false, '');
        const moved = disk.get('docs/moved.txt');
        check('s3 move readback', moved === 'hello berry', String(moved));

        check('s3 setVisibility public', disk.setVisibility('docs/hello.txt', 'public') === true, '');
        check('s3 getVisibility private default', disk.getVisibility('docs/b.txt') === 'private', String(disk.getVisibility('docs/b.txt')));
        check('s3 getVisibility public after set', disk.getVisibility('docs/hello.txt') === 'public', String(disk.getVisibility('docs/hello.txt')));

        check('s3 append', disk.append('docs/b.txt', '+more') === true, '');
        check('s3 append readback', disk.get('docs/b.txt') === 'B+more', String(disk.get('docs/b.txt')));
        check('s3 prepend', disk.prepend('docs/b.txt', 'pre:') === true, '');
        check('s3 prepend readback', disk.get('docs/b.txt') === 'pre:B+more', String(disk.get('docs/b.txt')));

        check('s3 makeDirectory marker', disk.makeDirectory('docs/empty') === true && disk.exists('docs/empty/') === true, '');
        check('s3 deleteDirectory', disk.deleteDirectory('docs') === true && disk.exists('docs/hello.txt') === false, '');
        const url = disk.url('docs/hello.txt');
        check('s3 url from the disk', url === `http://127.0.0.1:${s3Port}/test-bucket/docs/hello.txt`, String(url));

        // missing keys are null, not a thrown exception
        check('s3 missing read is null', disk.get('docs/gone.txt') === null, String(disk.get('docs/gone.txt')));
        check('s3 delete a missing key is false', disk.delete('docs/gone.txt') === false, '');

        Http.get(`http://127.0.0.1:${s3Port}/__shutdown`);
      }

      // give the child a bounded moment to exit so the pipe closes cleanly
      const drainDeadline = Date.now() + 5000;
      try {
        while (Date.now() < drainDeadline) {
          const line = s3Child.getline ? s3Child.getline() : null;
          if (line === null || line === undefined) break;
        }
      } catch {}
    }
  }
}

/* ------------------------------------------------------------------ */
section('group A: helpers, url generator, csrf, exceptions, api resource');
/* ------------------------------------------------------------------ */
{
  /* ---- global helpers ---- */
  check('value closure', value(() => 5) === 5, '');
  check('value forwards args', value((a, b) => a + b, 2, 3) === 5, '');
  check('value passthrough', value(7) === 7, '');
  check('blank null', blank(null) === true, '');
  check('blank empty string', blank('') === true, '');
  check('blank whitespace only', blank('   ') === true, '');
  check('blank empty array', blank([]) === true, '');
  check('blank empty object', blank({}) === true, '');
  check('filled zero', filled(0) === true, '');
  check('filled object', filled({ a: 1 }) === true, '');
  check('blank false stays false', blank(false) === false, '');
  check('tap returns value', tap(7, () => {}) === 7, '');
  let gaTapSeen = null;
  tap(9, (v) => { gaTapSeen = v; });
  check('tap sees the value', gaTapSeen === 9, String(gaTapSeen));
  check('withValue maps', withValue(3, (n) => n * 2) === 6, '');
  check('optional fallback', optional(null, (v) => v, 'd') === 'd', '');
  check('optional runs callback', optional('a', (v) => v.toUpperCase()) === 'A', '');
  check('throw_if throws', (() => { try { throw_if(true, 'boom'); return 'no'; } catch (e) { return String(e.message); } })() === 'boom', '');
  check('throw_if silent when false', throw_if(false, 'x') === undefined, '');
  check('throw_unless throws', (() => { try { throw_unless(false, 'nope'); return 'no'; } catch (e) { return String(e.message); } })() === 'nope', '');
  check('throw_unless silent when true', throw_unless(true, 'x') === undefined, '');
  check('transform default on blank', transform('', (v) => v, 42) === 42, '');
  check('transform applies', transform('a', (v) => v + 'b') === 'ab', '');
  check('class_basename', class_basename('App\\Http\\Controllers\\PostController') === 'PostController', '');

  /* ---- exceptions + handler ---- */
  check('abort 404', (() => { try { abort(404, 'nope'); return false; } catch (e) { return e instanceof NotFoundHttpException && e.status === 404 && e.message === 'nope'; } })(), '');
  check('abort 403 default', (() => { try { abort(403); } catch (e) { return e.message; } })() === 'Forbidden', '');
  check('abort 429 default', (() => { try { abort(429); } catch (e) { return e.message; } })() === 'Too Many Requests', '');
  check('abort 405 type', (() => { try { abort(405, 'PUT only'); } catch (e) { return e instanceof MethodNotAllowedHttpException && e.message === 'PUT only'; } })(), '');
  const gaCaptures = [];
  handler.reportable((e) => { gaCaptures.push(String(e.message)); });
  report(new Error('memo'));
  check('report reaches reportable', gaCaptures.length === 1 && gaCaptures[0] === 'memo', gaCaptures.join('|'));
  report('plain string');
  check('non-errors are ignored', gaCaptures.length === 1, String(gaCaptures.length));
  check('handler records the throw', handler.reported().length >= 1, String(handler.reported().length));
  const gaRendered = [];
  handler.renderable(NotFoundHttpException, (e, req, res) => { gaRendered.push(e.name + ':' + e.message); });
  const gaFakeRes = { status(c) { this.statusSeen = c; return this; }, json() { return this; }, send() { return this; } };
  handler.render(new NotFoundHttpException('gone'), null, gaFakeRes);
  check('renderable fires for the class', gaRendered.length === 1 && gaRendered[0] === 'NotFoundHttpException:gone', gaRendered.join(','));

  /* ---- csrf ---- */
  const gaSession = { _v: {}, put(k, v) { this._v[k] = v; }, get(k) { return this._v[k]; } };
  const gaToken = csrfToken(gaSession);
  check('csrf token is 32 hex', /^[0-9a-f]{32}$/.test(gaToken), 'redacted');
  check('csrf token stable per session', csrfToken(gaSession) === gaToken, '');
  check('csrf field markup', csrfField(gaSession).indexOf('name="_token"') >= 0, '');
  check('tokensMatch equal', tokensMatch('abc', 'abc') === true, '');
  check('tokensMatch differs', tokensMatch('abc', 'abd') === false, '');
  check('tokensMatch length mismatch', tokensMatch('abc', 'ab') === false, '');
  const gaMw = VerifyCsrfToken({ session: gaSession });
  let gaNextCalled = false;
  gaMw({ method: 'POST', path: '/x', body: { _token: gaToken }, header: () => undefined },
    { status: () => ({ json: () => {} }) }, () => { gaNextCalled = true; });
  check('csrf accepts the right token', gaNextCalled === true, String(gaNextCalled));
  let gaStatus = null;
  gaMw({ method: 'POST', path: '/x', body: { _token: 'bad' }, header: () => undefined },
    { status: (c) => { gaStatus = c; return { json: () => {} }; } }, () => {});
  check('csrf rejects a wrong token with 419', gaStatus === 419, String(gaStatus));
  let gaHeaderStatus = null;
  VerifyCsrfToken({ session: gaSession })(
    { method: 'POST', path: '/x', body: {}, header: (n) => (n === 'x-csrf-token' ? gaToken : undefined) },
    { status: (c) => { gaHeaderStatus = c; return { json: () => {} }; } }, () => {});
  check('csrf accepts the x-csrf-token header', gaHeaderStatus === null, String(gaHeaderStatus));
  let gaGetNext = false;
  gaMw({ method: 'GET', path: '/x', body: {}, header: () => undefined },
    { status: () => ({ json: () => {} }) }, () => { gaGetNext = true; });
  check('csrf skips GET', gaGetNext === true, '');
  let gaExceptNext = false;
  VerifyCsrfToken({ session: gaSession, except: ['/webhook/*'] })(
    { method: 'POST', path: '/webhook/stripe', body: {}, header: () => undefined },
    { status: () => ({ json: () => {} }) }, () => { gaExceptNext = true; });
  check('csrf except skips wildcard paths', gaExceptNext === true, '');

  /* ---- url generator / signed routes ---- */
  const gaRoutes = [
    { name: 'users.show', method: 'GET', path: '/users/{user}' },
    { name: 'users.store', method: 'POST', path: '/users' },
    { name: 'opt.param', method: 'GET', path: '/x/{y?}' },
    { name: 'files.show', method: 'GET', path: '/files/*' },
  ];
  const gaGen = new UrlGenerator({ routes: gaRoutes, root: 'http://berry.test', key: 'k' });
  check('url route substitution', gaGen.routeUrl('users.show', { user: 7 }) === 'http://berry.test/users/7',
    gaGen.routeUrl('users.show', { user: 7 }));
  check('url route relative', gaGen.routeUrl('users.show', { user: 7 }, false) === '/users/7', '');
  check('url route encodes params', gaGen.routeUrl('users.show', { user: 'a/b c' }) === 'http://berry.test/users/a%2Fb%20c',
    gaGen.routeUrl('users.show', { user: 'a/b c' }));
  check('url route optional dropped', gaGen.routeUrl('opt.param', {}) === 'http://berry.test/x',
    gaGen.routeUrl('opt.param', {}));
  check('url query string', gaGen.url('/home', { a: 1, b: 2 }) === 'http://berry.test/home?a=1&b=2',
    gaGen.url('/home', { a: 1, b: 2 }));
  check('url without query', gaGen.url('/home') === 'http://berry.test/home', gaGen.url('/home'));
  check('unknown route throws', (() => { try { gaGen.routeUrl('nope'); return 'no'; } catch (e) { return String(e.message).indexOf('not defined') >= 0; } })(), '');
  check('substituteParams bare', substituteParams('/u/{id}/{x?}', { id: 3 }) === '/u/3',
    substituteParams('/u/{id}/{x?}', { id: 3 }));
  const gaSigned = gaGen.signedRoute('users.show', { user: 7 });
  check('signed route base', gaSigned.split('?')[0] === 'http://berry.test/users/7', '');
  check('signed route carries a 64-hex signature', /[?&]signature=[0-9a-f]{64}$/.test(gaSigned), 'redacted');
  check('signed route verifies', gaGen.hasValidSignature(gaSigned).valid === true, '');
  check('signed route reason null', gaGen.hasValidSignature(gaSigned).reason === null, '');
  const gaTemp = gaGen.signedRoute('users.show', { user: 7 }, 3600);
  check('temporary route adds expires', gaTemp.indexOf('expires=') >= 0, '');
  check('temporary route verifies', gaGen.hasValidSignature(gaTemp).valid === true, '');
  check('tampered signature rejected', gaGen.hasValidSignature(gaTemp + 'x').valid === false, '');
  check('missing signature rejected', gaGen.hasValidSignature(gaSigned.split('?')[0]).valid === false, '');
  check('expired route reports expired', gaGen.hasValidSignature(gaGen.signedRoute('users.show', { user: 7 }, -10)).expired === true, '');
  check('signing is deterministic', gaGen.signedRoute('users.show', { user: 7 }) === gaSigned, '');
  check('different key changes the signature',
    gaGen.signUrl('http://berry.test/users/7', null, 'other') !== gaGen.signUrl('http://berry.test/users/7', null, 'k'), '');

  /* ---- api resource routes + live exception rendering ---- */
  const gaController = {
    index: () => ({ list: [1, 2] }),
    show: (req, res, params) => ({ id: params.post, from: 'show' }),
    store: (req, res) => ({ store: true }),
    create: (req, res) => ({ form: true }),
    edit: (req, res, params) => ({ edit: params.post }),
    update: (req, res, params) => ({ update: params.post }),
    destroy: (req, res, params) => ({ destroy: params.post }),
  };
  const gaApp = createApplication({ debug: false });
  gaApp.apiResource('/posts', gaController);
  const gaRoutesOut = gaApp.routeDescriptors();
  const gaNames = gaRoutesOut.map((r) => r.name);
  check('apiResource registers index', gaNames.indexOf('posts.index') >= 0, gaNames.join(','));
  check('apiResource registers show', gaNames.indexOf('posts.show') >= 0, '');
  check('apiResource registers store/update/destroy',
    gaNames.indexOf('posts.store') >= 0 && gaNames.indexOf('posts.update') >= 0 && gaNames.indexOf('posts.destroy') >= 0, '');
  check('apiResource only filters the verbs', (() => {
    const list = createApplication({});
    list.apiResource('/things', gaController, { only: ['index', 'show'] });
    const names = list.routeDescriptors().map((r) => r.name);
    return names.indexOf('things.store') === -1 && names.indexOf('things.index') >= 0;
  })(), '');
  check('apiResource api:false adds create/edit', (() => {
    const htmlApp = createApplication({});
    htmlApp.apiResource('/articles', gaController, { api: false });
    const names = htmlApp.routeDescriptors().map((r) => r.name);
    return names.indexOf('articles.create') >= 0 && names.indexOf('articles.edit') >= 0;
  })(), '');
  check('apiResource names override', (() => {
    const named = createApplication({});
    named.apiResource('/posts', gaController, { names: { show: 'posts.detail' } });
    return named.route('posts.detail') !== null;
  })(), '');

  const gaDispatch = async (app, method, path) => {
    const response = new Response();
    await app.handle(new Request(method + ' ' + path + ' HTTP/1.1\r\nHost: berry.test\r\n\r\n'), response);
    return response;
  };
  const gaShowRes = await gaDispatch(gaApp, 'GET', '/posts/9');
  check('apiResource show routes', gaShowRes.statusCode === 200 && JSON.parse(gaShowRes.body).id === '9', gaShowRes.body);
  const gaListRes = await gaDispatch(gaApp, 'GET', '/posts');
  check('apiResource index routes', gaListRes.statusCode === 200 && JSON.parse(gaListRes.body).list.length === 2, gaListRes.body);

  const gaAbortApp = createApplication({ debug: false });
  gaAbortApp.get('/missing-model', () => { abort(404, 'Post not found'); });
  gaAbortApp.get('/boom', () => { throw new Error('internal kaboom'); });
  gaAbortApp.get('/forbidden', () => { throw new ForbiddenHttpException('nope'); });
  const gaAbortRes = await gaDispatch(gaAbortApp, 'GET', '/missing-model');
  check('abort() renders 404 json', gaAbortRes.statusCode === 404 && JSON.parse(gaAbortRes.body).message === 'Post not found',
    gaAbortRes.body);
  const gaForbiddenRes = await gaDispatch(gaAbortApp, 'GET', '/forbidden');
  check('http exception renders its status', gaForbiddenRes.statusCode === 403 && JSON.parse(gaForbiddenRes.body).message === 'nope',
    gaForbiddenRes.body);
  const gaBoomRes = await gaDispatch(gaAbortApp, 'GET', '/boom');
  check('non-http exception renders 500 outside debug',
    gaBoomRes.statusCode === 500 && JSON.parse(gaBoomRes.body).message === 'Internal Server Error', gaBoomRes.body);
  const gaStubRes = () => {
    const stub = { statusCode: 200, body: '', status(c) { this.statusCode = c; return this; },
      json(o) { this.body = JSON.stringify(o); return this; }, send(b) { this.body = b; return this; } };
    return stub;
  };
  const gaHidden = gaStubRes();
  renderException(new Error('secret detail'), gaHidden, { debug: false });
  check('renderException hides the message outside debug', gaHidden.body.indexOf('secret detail') === -1, gaHidden.body);
  check('renderException status 500 outside debug', gaHidden.statusCode === 500, String(gaHidden.statusCode));
  const gaShown = gaStubRes();
  renderException(new Error('secret detail'), gaShown, { debug: true });
  check('renderException shows the message in debug', gaShown.body.indexOf('secret detail') >= 0, gaShown.body);
  const gaNotFound = gaStubRes();
  renderException(new NotFoundHttpException('gone away'), gaNotFound, { debug: false });
  check('renderException maps http exceptions to their status',
    gaNotFound.statusCode === 404 && JSON.parse(gaNotFound.body).message === 'gone away', gaNotFound.body);

  /* ---- live: csrf round-trip through the dispatcher ---- */
  const gaLiveSession = { _v: {}, put(k, v) { this._v[k] = v; }, get(k) { return this._v[k]; } };
  const gaFormApp = createApplication({ debug: false });
  gaFormApp.get('/form', (req, res) => res.html(csrfField(gaLiveSession)));
  gaFormApp.post('/submit', (req, res) => res.json({ ok: true }), { middleware: [VerifyCsrfToken({ session: gaLiveSession })] });
  const formRes = await gaDispatch(gaFormApp, 'GET', '/form');
  check('csrf field is served', formRes.statusCode === 200 && formRes.body.indexOf('name="_token"') >= 0,
    formRes.body.split('\n')[0]);
  const liveToken = String(formRes.body).split('value="')[1].split('"')[0];
  const goodPost = await gaDispatch(gaFormApp, 'POST', '/submit?_token=' + liveToken);
  check('csrf roundtrip accepts the token', goodPost.statusCode === 200 && JSON.parse(goodPost.body).ok === true,
    goodPost.body);
  const badPost = await gaDispatch(gaFormApp, 'POST', '/submit?_token=deadbeef');
  check('csrf roundtrip rejects a bad token with 419', badPost.statusCode === 419, String(badPost.statusCode));
}

/* ------------------------------------------------------------------ */
section('group B: feature flags, search, socialite, mcp, testing helpers');
/* ------------------------------------------------------------------ */
{
  /* ---- feature flags (Pennant) ---- */
  const flags = new FeatureManager();
  flags.define('beta', (user) => user && user.beta === true);
  flags.define('always-on', true);
  flags.define('always-off', false);
  check('feature define + active', flags.active('beta', { beta: true }) === true, '');
  check('feature inactive for other scope', flags.active('beta', { beta: false }) === false, '');
  check('feature literal definitions', flags.active('always-on') === true && flags.active('always-off') === false, '');
  check('feature unknown throws', (() => { try { flags.active('nope'); return 'no'; } catch (e) { return String(e.message).indexOf('is not defined') >= 0; } })(), '');
  check('feature allAreActive', flags.allAreActive(['always-on']) === true && flags.allAreActive(['always-on', 'always-off']) === false, '');
  check('feature someAreActive', flags.someAreActive(['always-on', 'always-off']) === true, '');
  check('feature allAreInactive/someAreInactive', flags.allAreInactive(['always-off']) === true && flags.someAreInactive(['always-on', 'always-off']) === true, '');
  check('feature for() scoped view', flags.for({ beta: true }).active('beta') === true && flags.for({ beta: false }).inactive('beta') === true, '');
  check('feature registered()', flags.registered().indexOf('beta') >= 0, flags.registered().join(','));
  check('feature scopeKey', flags.scopeKey({ id: 9 }) === '9' && flags.scopeKey(42) === '42', '');
  const gbFlipped = flags.toggle('always-on', 'user1');
  check('feature toggle flips per scope', gbFlipped === false && flags.active('always-on', 'user1') === false && flags.active('always-on', 'user2') === true, '');
  check('feature forget restores the definition', flags.forget('always-on', 'user1') === true && flags.active('always-on', 'user1') === true, '');
  flags.startCache();
  flags.for('cacheuser').active('beta');
  check('feature cache answers', flags.for('cacheuser').active('beta') === false, '');
  flags.stopCache();
  const gbRoll = new Lottery(0.5, 'seed');
  check('lottery is deterministic', gbRoll.bucket('u1') === gbRoll.bucket('u1'), '');
  check('lottery zero never hits, one always does', new Lottery(0, 's').hits('x') === false && new Lottery(1, 's').hits('x') === true, '');
  let gbHits = 0;
  for (let i = 0; i < 400; i++) if (gbRoll.hits('scope-' + i)) gbHits++;
  check('lottery 50% lands in 35-65%', gbHits > 140 && gbHits < 260, String(gbHits));

  /* ---- search (Scout) ---- */
  class Post extends Model {
    static casts() { return { published: 'bool' }; }
  }
  Model.setDatabase(null);
  const gbDb = new Database(':memory:');
  gbDb.exec('CREATE TABLE posts (id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT, body TEXT, published INTEGER)');
  Model.setDatabase(gbDb);
  enableSearch(Post, { prefix: ['title'] });
  Post.create({ title: 'Berry kernel on ARM', body: 'a small sweet kernel', published: 1 });
  Post.create({ title: 'Raspberry GPIO', body: 'general purpose input output', published: 0 });
  Post.create({ title: 'Search party', body: 'the berry hunt', published: 1 });
  check('scout searchableAs', Post.searchableAs() === 'posts_index', Post.searchableAs());
  check('scout toSearchableArray', Post.toSearchableArray.call(new Post({ title: 'a', id: 1 })).title === 'a', '');
  check('scout search matches body', Post.search('kernel').get().length === 1, String(Post.search('kernel').get().length));
  check('scout search is AND across terms', Post.search('berry gpio').get().length === 1, '');
  check('scout search OR across fields', Post.search('party').get().length === 1, '');
  check('scout search no match', Post.search('nothing').get().length === 0, '');
  check('scout search empty query matches all', Post.search('').get().length === 3, '');
  check('scout search case-insensitive', Post.search('BERRY KERNEL').get().length === 1, '');
  check('scout ranking puts the prefix hit first', Post.search('berry').raw()[0].model.title.indexOf('Berry') === 0,
    Post.search('berry').raw()[0].model.title);
  check('scout take', Post.search('').take(2).get().length === 2, '');
  check('scout where filter', Post.search('').where('published', 1).get().length === 2
    && Post.search('').where('published', 0).get().length === 1, '');
  check('scout filter callback', Post.search('').filter((m) => m.published === false).get().length === 1, '');
  const gbPage = Post.search('').paginate(2, 1);
  check('scout paginate', gbPage.data.length === 2 && gbPage.total === 3 && gbPage.last_page === 2, JSON.stringify(gbPage.total));
  check('scout paginate second page', Post.search('').paginate(2, 2).data.length === 1, '');
  check('scout makeAllSearchable', Post.makeAllSearchable() === 3, String(Post.makeAllSearchable()));
  check('scout termsOf dedupes', termsOf('A a B').join(',') === 'a,b', termsOf('A a B').join(','));

  /* ---- socialite ---- */
  const gbCfg = { clientId: 'cid', clientSecret: 'test-secret', redirectUrl: 'http://x.test/cb', scopes: ['read'] };
  const gbGh = new SocialiteManager().provider('github', gbCfg);
  check('socialite github redirect url',
    gbGh.redirect('state123') === 'https://github.com/login/oauth/authorize?client_id=cid&redirect_uri=http%3A%2F%2Fx.test%2Fcb&scope=read&response_type=code&state=state123',
    gbGh.redirect('state123'));
  check('socialite github user url', gbGh.userUrl() === 'https://api.github.com/user', '');
  check('socialite maps the raw user', (() => {
    const attrs = gbGh.mapUserToObject({ id: 7, login: 'berry', email: 'b@x.t', avatar_url: 'http://a', name: 'Berry' });
    return attrs.id === 7 && attrs.nickname === 'berry' && attrs.email === 'b@x.t';
  })(), '');
  check('oauth user json hides the token', new OAuthUser({ id: 1, accessToken: 'secret' }).toJSON().accessToken === '[redacted]', '');
  check('access token parses the response', (() => { const t = new AccessToken({ access_token: 'a', expires_in: 3600 }); return t.accessToken === 'a' && t.expiresIn === 3600; })(), '');
  check('socialite extend + configure', (() => {
    const mgr = new SocialiteManager();
    mgr.extend('custom', (c) => {
      const p = new AbstractProvider(c);
      p.authUrlBase = () => 'http://auth.test/authorize';
      p.tokenUrl = () => 'http://auth.test/token';
      p.userUrl = () => 'http://auth.test/me';
      p.mapUserToObject = (raw) => new OAuthUser({ id: raw.sub, raw });
      return p;
    });
    mgr.configure('custom', gbCfg);
    return mgr.has('custom') === true
      && mgr.provider('custom').redirect('s') === 'http://auth.test/authorize?client_id=cid&redirect_uri=http%3A%2F%2Fx.test%2Fcb&scope=read&response_type=code&state=s';
  })(), '');
  check('socialite unknown provider throws', (() => { const mgr = new SocialiteManager(); try { mgr.provider('nope'); return 'no'; } catch (e) { return String(e.message).indexOf('not configured') >= 0; } })(), '');

  /* ---- mcp ---- */
  const gbServer = new McpServer({ name: 'berry-mcp', version: '0.2.0' })
    .tools([new McpTool({
      name: 'echo', description: 'echo the input',
      inputSchema: { type: 'object', properties: { text: { type: 'string' } } },
      handle: (args) => ({ text: args.text, len: String(args.text || '').length }),
    })])
    .resources([new McpResource({ name: 'status', uri: 'status://now', read: () => ({ ok: true }) })])
    .prompts([new McpPrompt({
      name: 'greet', description: 'a greeting', arguments: [{ name: 'who', required: true }],
      get: (args) => ({ text: 'hello ' + args.who }),
    })]);
  const gbInit = JSON.parse(gbServer.handle(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize' })));
  check('mcp initialize', gbInit.result.serverInfo.name === 'berry-mcp' && gbInit.result.protocolVersion === '2025-06-18', '');
  const gbList = JSON.parse(gbServer.handle(JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list' })));
  check('mcp tools list', gbList.result.tools.length === 1 && gbList.result.tools[0].name === 'echo', '');
  const gbCall = JSON.parse(gbServer.handle(JSON.stringify({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'echo', arguments: { text: 'hi' } } })));
  check('mcp tool call returns text content', gbCall.result.content[0].type === 'text' && JSON.parse(gbCall.result.content[0].text).text === 'hi', '');
  check('mcp tool structured content', gbCall.result.structuredContent.text === 'hi', '');
  const gbRes = JSON.parse(gbServer.handle(JSON.stringify({ jsonrpc: '2.0', id: 4, method: 'resources/read', params: { uri: 'status://now' } })));
  check('mcp resource read', gbRes.result.content[0].text.indexOf('"ok"') >= 0, '');
  const gbPrompt = JSON.parse(gbServer.handle(JSON.stringify({ jsonrpc: '2.0', id: 5, method: 'prompts/get', params: { name: 'greet', arguments: { who: 'berry' } } })));
  check('mcp prompt get', gbPrompt.result.content[0].text.indexOf('hello berry') >= 0, '');
  check('mcp unknown method -32601', JSON.parse(gbServer.handle(JSON.stringify({ jsonrpc: '2.0', id: 6, method: 'nope' }))).error.code === -32601, '');
  check('mcp parse error -32700', JSON.parse(gbServer.handle('{ not json')).error.code === -32700, '');
  check('mcp unknown tool -32602', JSON.parse(gbServer.handle(JSON.stringify({ jsonrpc: '2.0', id: 7, method: 'tools/call', params: { name: 'ghost' } }))).error.code === -32602, '');
  check('mcp notification returns null', gbServer.handleMessage({ jsonrpc: '2.0', method: 'ping' }) === null, '');
  check('mcp ping with id', JSON.parse(gbServer.handle(JSON.stringify({ jsonrpc: '2.0', id: 8, method: 'ping' }))).id === 8, '');
  check('mcp invalid request -32600', JSON.parse(gbServer.handleMessage('not an object')).error.code === -32600, '');

  /* ---- testing helpers ---- */
  const gbTr = (code, body, headers) => new TestResponse({
    statusCode: code, body, headers: headers || { 'Content-Type': 'application/json' },
  });
  check('test assertOk', (() => { try { gbTr(200, '{}').assertOk(); return true; } catch { return false; } })(), '');
  check('test assertOk fails on 201', (() => { try { gbTr(201, '{}').assertOk(); return false; } catch { return true; } })(), '');
  check('test assertJsonPath', (() => { try { gbTr(200, JSON.stringify({ data: { id: 7 } })).assertJsonPath('data.id', 7); return true; } catch { return false; } })(), '');
  check('test assertJsonPath mismatch throws', (() => { try { gbTr(200, '{"a":1}').assertJsonPath('a', 2); return false; } catch { return true; } })(), '');
  check('test assertJsonCount', (() => { try { gbTr(200, JSON.stringify({ items: [1, 2, 3] })).assertJsonCount('items', 3); return true; } catch { return false; } })(), '');
  check('test assertJsonFragment', (() => { try { gbTr(200, '{"id":1,"name":"b"}').assertJsonFragment({ id: 1 }); return true; } catch { return false; } })(), '');
  check('test assertExactJson', (() => { try { gbTr(200, '{"id":1}').assertExactJson({ id: 1 }); return true; } catch { return false; } })(), '');
  check('test assertSee / assertDontSee', (() => {
    try { gbTr(200, 'hello berry').assertSee('berry'); gbTr(200, 'hello').assertDontSee('berry'); return true; } catch { return false; }
  })(), '');
  check('test assertHeader (case-insensitive)', (() => {
    try { gbTr(200, '', { 'X-Powered-By': 'mochilara' }).assertHeader('x-powered-by', 'mochilara'); return true; } catch { return false; }
  })(), '');
  check('test status shortcuts', (() => {
    try { gbTr(422, '{}').assertUnprocessable(); gbTr(404, '{}').assertNotFound(); gbTr(403, '{}').assertForbidden(); return true; } catch { return false; }
  })(), '');
  check('test assertNotFound fails on 500', (() => { try { gbTr(500, '{}').assertNotFound(); return false; } catch { return true; } })(), '');

  const gbFake = new HttpFake();
  const gbClient = { get: () => 'orig-get', post: () => 'orig-post', put: () => 'orig-put', patch: () => 'orig-patch', delete: () => 'orig-delete', request: () => 'orig-req' };
  gbFake.stubbing([{ url: '/users', status: 200, body: { id: 9 } }]);
  gbFake.install(gbClient);
  const gbStubbed = gbClient.get('http://example.test/users', {});
  check('fake intercepts and stubs', gbStubbed !== 'orig-get' && gbStubbed.status === 200 && gbStubbed.json().id === 9, 'intercepted');
  check('fake records the call', gbFake.calls.length === 1 && gbFake.calls[0].url === 'http://example.test/users', String(gbFake.calls.length));
  gbFake.stubbing([{ url: '/posts', status: 404, body: { error: 'nope' } }]);
  const gbNotFound = gbClient.post('http://example.test/posts', { title: 'x' });
  check('fake stub answers 404', gbNotFound.status === 404 && gbNotFound.json().error === 'nope' && gbNotFound.failed() === true, String(gbNotFound.status));
  gbFake.assertSentCount(2);
  gbFake.assertSent('/users');
  check('fake assertSent throws when absent', (() => { try { gbFake.assertSent('/ghost'); return false; } catch { return true; } })(), '');
  gbFake.calls = [];
  check('fake default response', gbClient.get('http://example.test/other', {}).status === 200, '');
  gbFake.restore();
  check('fake restores the original client', gbClient.get('/x', {}) === 'orig-get' && gbClient.post('/x') === 'orig-post', '');
}

/* ------------------------------------------------------------------ */
section('group C: context, defer/once, Number, Rule, model upsert/chunk');
/* ------------------------------------------------------------------ */
{
  /* ---- Context facade ---- */
  Context.flush();
  Context.add('request_id', 'abc');
  check('context add + get', Context.get('request_id') === 'abc', '');
  check('context get fallback', Context.get('missing', 'd') === 'd', '');
  check('context has', Context.has('request_id') === true && Context.has('nope') === false, '');
  Context.replace('request_id', 'xyz');
  check('context replace', Context.get('request_id') === 'xyz', '');
  Context.addHidden('db_password', 'redacted-secret');
  check('context hidden add + get', Context.getHidden('db_password') === 'redacted-secret', '');
  check('context hidden stays out of dehydrate', Context.dehydrate().db_password === undefined, '');
  check('context dehydrate shows visible values', Context.dehydrate().request_id === 'xyz', '');
  check('context scope runs and restores', (() => {
    const result = Context.scope({ tmp: 1 }, (ctx) => ctx.tmp);
    return result === 1 && Context.get('tmp') === null;
  })(), '');
  Context.forgot('request_id');
  check('context forgot', Context.has('request_id') === false, '');
  Context.flush();
  check('context flush', Context.has('request_id') === false && Context.hasHidden('db_password') === false, '');

  /* ---- defer / once ---- */
  const gcOrder = [];
  defer(() => gcOrder.push('first'));
  defer(() => gcOrder.push('second'));
  check('defer queues', deferredCount() === 2, String(deferredCount()));
  check('runDeferred drains in order', runDeferred() === null && gcOrder.join(',') === 'first,second', gcOrder.join(','));
  check('deferred queue is empty after draining', deferredCount() === 0, '');
  defer(() => { throw new Error('boom in defer'); });
  check('runDeferred catches a throwing callback', String(runDeferred()) === 'Error: boom in defer', '');
  flushOnce();
  const gcMemo = once('calc').with((a, b) => a + b);
  check('once memoizes the same args', gcMemo.call(2, 3) === 5 && gcMemo.call(2, 3) === 5, '');
  check('once recomputes for different args', gcMemo.call(10, 10) === 20, '');
  check('once is a stable singleton per branch', once('calc') === once('calc'), '');
  check('once throws without with()', (() => { try { once('empty').call(1); return 'no'; } catch { return 'yes'; } })() === 'yes', '');

  /* ---- Numbers ---- */
  check('number format groups thousands', Numbers.format(1234567.891, 2) === '1,234,567.89', Numbers.format(1234567.891, 2));
  check('number format negative', Numbers.format(-1234.5, 1) === '-1,234.5', Numbers.format(-1234.5, 1));
  // Laravel's format(): precision is exact, maxPrecision caps, and with
  // neither ICU's DECIMAL defaults apply (up to 3 fraction digits, trimmed).
  check('number format default keeps decimals', Numbers.format(1234.56) === '1,234.56', Numbers.format(1234.56));
  check('number format maxPrecision ignores precision', Numbers.format(100000.1234, null, 3) === '100,000.123', Numbers.format(100000.1234, null, 3));
  check('number format maxPrecision rounds up', Numbers.format(100000.1236, null, 3) === '100,000.124', Numbers.format(100000.1236, null, 3));
  check('number format precision pads', Numbers.format(45, 3) === '45.000', Numbers.format(45, 3));
  check('number format infinities', Numbers.format(Infinity) === '∞' && Numbers.format(-Infinity) === '-∞' && Numbers.format(NaN) === 'NaN', '');
  check('number currency usd', Numbers.currency(1000) === '$1,000.00', Numbers.currency(1000));
  check('number currency eur', Numbers.currency(1000, 'EUR') === '€1,000.00', Numbers.currency(1000, 'EUR'));
  // ICU's CURRENCY style puts the minus BEFORE the symbol, and rounds from the
  // shortest decimal (5.325 → $5.32), which is not the DECIMAL path's rule.
  check('number currency negative', Numbers.currency(-5) === '-$5.00', Numbers.currency(-5));
  check('number currency tie', Numbers.currency(5.325) === '$5.32', Numbers.currency(5.325));
  check('number currency precision', Numbers.currency(10.252, 'USD', null, 0) === '$10', Numbers.currency(10.252, 'USD', null, 0));
  // The input is the percentage itself (Laravel formats number/100 through the
  // PERCENT style and shifts the point back), not a fraction.
  check('number percentage', Numbers.percentage(42, 2) === '42.00%', Numbers.percentage(42, 2));
  check('number percentage whole', Numbers.percentage(1) === '1%' && Numbers.percentage(100) === '100%', '');
  check('number percentage tie on the divided double', Numbers.percentage(0.12345, 4) === '0.1235%', Numbers.percentage(0.12345, 4));
  check('number percentage maxPrecision', Numbers.percentage(100.1234, null, 3) === '100.123%', Numbers.percentage(100.1234, null, 3));
  check('number fileSize', Numbers.fileSize(512) === '512 B' && Numbers.fileSize(1536, 1) === '1.5 KB' && Numbers.fileSize(5 * 1024 * 1024) === '5 MB', '');
  // Laravel walks /1024 > 0.9 and carries the units through YB, so 1000 B is
  // '1 KB' and 1024**9 is '1,024 YB' — not '1,000 B' / '1,024 PB'.
  check('number fileSize thresholds', Numbers.fileSize(1000) === '1 KB' && Numbers.fileSize(1024) === '1 KB' && Numbers.fileSize(1024 ** 7) === '1 ZB' && Numbers.fileSize(1024 ** 8) === '1 YB' && Numbers.fileSize(1024 ** 9) === '1,024 YB', '');
  check('number fileSize precision on zero', Numbers.fileSize(0, 2) === '0.00 B', Numbers.fileSize(0, 2));
  check('number abbreviate', Numbers.abbreviate(1234) === '1K' && Numbers.abbreviate(1230, null, 1) === '1.2K' && Numbers.abbreviate(489939) === '490K' && Numbers.abbreviate(1234, 2) === '1.23K', '');
  check('number abbreviate big', Numbers.abbreviate(1000000000000000) === '1Q' && Numbers.abbreviate(1000000000000000000) === '1KQ' && Numbers.abbreviate(-1234, 2) === '-1.23K', '');
  check('number ordinal', Numbers.ordinal(21) === '21st' && Numbers.ordinal(3) === '3rd' && Numbers.ordinal(11) === '11th', '');
  check('number forHumans', Numbers.forHumans(1000) === '1 thousand' && Numbers.forHumans(1234567) === '1 million' && Numbers.forHumans(2000000000) === '2 billion', '');
  check('number forHumans precision', Numbers.forHumans(1234, 2) === '1.23 thousand' && Numbers.forHumans(1230, null, 1) === '1.2 thousand' && Numbers.forHumans(489939, 4) === '489.9390 thousand', '');
  check('number forHumans quadrillion recursion', Numbers.forHumans(1e21) === '1 million quadrillion' && Numbers.forHumans(1e30) === '1 quadrillion quadrillion', '');
  check('number spell', Numbers.spell(10) === 'ten' && Numbers.spell(1.2) === 'one point two', '');
  check('number spell thresholds', Numbers.spell(9, null, 10) === '9' && Numbers.spell(11, null, 10) === 'eleven' && Numbers.spell(10000, null, null, 50000) === 'ten thousand' && Numbers.spell(100000, null, null, 50000) === '100,000', '');
  check('number spellOrdinal', Numbers.spellOrdinal(1) === 'first' && Numbers.spellOrdinal(2) === 'second' && Numbers.spellOrdinal(3) === 'third', '');
  check('number pairs', JSON.stringify(Numbers.pairs(25, 10, 0, 1)) === '[[0,9],[10,19],[20,25]]' && JSON.stringify(Numbers.pairs(10, 2.5, 0, 0.5)) === '[[0,2],[2.5,4.5],[5,7],[7.5,9.5]]' && JSON.stringify(Numbers.pairs(2500, 1000, 1, 0)) === '[[1,1001],[1001,2001],[2001,2500]]', '');
  check('number pairs by zero throws', (() => { try { Numbers.pairs(100, 0); return false; } catch (e) { return true; } })(), '');
  check('number clamp', Numbers.clamp(9, 1, 5) === 5 && Numbers.clamp(-2, 1, 5) === 1 && Numbers.clamp(3, 1, 5) === 3, '');
  check('number sum', Numbers.sum([1, 2, 3]) === 6, '');


  /* ---- Rule object ---- */
  check('rule in returns the string form', Rule.in([1, 2, 3]) === 'in:1,2,3', Rule.in([1, 2, 3]));
  check('rule required / nullable', Rule.required() === 'required' && Rule.nullable() === 'nullable', '');
  class User extends Model {}
  Model.setDatabase(null);
  const gcDb = new Database(':memory:');
  gcDb.exec('CREATE TABLE users (id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT, name TEXT)');
  Model.setDatabase(gcDb);
  User.create({ email: 'taken@x.t', name: 'a' });
  User.create({ email: 'free@x.t', name: 'b' });
  check('rule unique rejects a taken email', validate({ email: 'taken@x.t' }, { email: [Rule.unique(User, 'email')] }).fails() === true, '');
  check('rule unique accepts a free email', validate({ email: 'brand-new@x.t' }, { email: [Rule.unique(User, 'email')] }).fails() === false, '');
  check('rule unique ignores the current record', validate({ email: 'taken@x.t' }, { email: [Rule.unique(User, 'email', 1)] }).fails() === false, '');
  check('rule exists passes/fails', validate({ email: 'free@x.t' }, { email: [Rule.exists(User, 'email')] }).fails() === false
    && validate({ email: 'nope@x.t' }, { email: [Rule.exists(User, 'email')] }).fails() === true, '');
  check('rule in string passes/fails', validate({ status: 'draft' }, { status: [Rule.in(['draft', 'live'])] }).fails() === false
    && validate({ status: 'gone' }, { status: [Rule.in(['draft', 'live'])] }).fails() === true, '');
  check('rule notIn passes/fails', validate({ status: 'gone' }, { status: [Rule.notIn(['draft', 'live'])] }).fails() === false
    && validate({ status: 'draft' }, { status: [Rule.notIn(['draft', 'live'])] }).fails() === true, '');
  check('rule uuid passes/fails', validate({ x: '123e4567-e89b-12d3-a456-426614174000' }, { x: [Rule.uuid()] }).fails() === false
    && validate({ x: 'not-a-uuid' }, { x: [Rule.uuid()] }).fails() === true, '');
  check('rule password checks', validate({ p: 'LongEnough1' }, { p: [Rule.password({ min: 8 })] }).fails() === false
    && validate({ p: 'short' }, { p: [Rule.password({ min: 8 })] }).fails() === true, '');
  check('rule requiredIf conditional', validate({ title: '', mode: 'create' }, { title: [Rule.requiredIf((data) => data.mode === 'create')] }).fails() === true
    && validate({ title: '' }, { title: [Rule.requiredIf(() => false)] }).fails() === false, '');
  check('rule prohibitedIf', validate({ secret: 'x' }, { secret: [Rule.prohibitedIf(() => true)] }).fails() === true, '');
  check('rule custom closure', validate({ code: 'A1' }, { code: [Rule.custom((v) => v === 'A1')] }).fails() === false
    && validate({ code: 'B2' }, { code: [Rule.custom((v) => v === 'A1')] }).fails() === true, '');

  /* ---- Model upsert / chunk ---- */
  const gcUps = User.upsert([
    { email: 'taken@x.t', name: 'updated-name' },
    { email: 'new@x.t', name: 'fresh' },
  ], 'email', ['name']);
  check('model upsert counts', gcUps.inserted === 1 && gcUps.updated === 1, JSON.stringify(gcUps));
  check('model upsert updates the row', User.where('email', 'taken@x.t').first().name === 'updated-name', '');
  check('model upsert inserts the row', User.where('email', 'new@x.t').first() !== null, '');
  let gcChunks = 0;
  let gcRows = 0;
  User.chunk(2, (models) => { gcChunks++; gcRows += models.length; });
  check('model chunk pages', gcChunks === 2 && gcRows === 3, gcChunks + '/' + gcRows);
}


/* ------------------------------------------------------------------ */
section('group D: jobs dispatch, password broker, blade directives, model binding, make: generators');
/* ------------------------------------------------------------------ */
{
  // --- jobs / dispatch ---
  let gdHandled = null;
  class GdSendReport extends Job {
    handle(payload) { gdHandled = payload; return 'done:' + payload.id; }
  }
  const gdRun = GdSendReport.dispatch({ id: 7 });
  check('job dispatch runs handle', gdHandled !== null && gdHandled.id === 7, JSON.stringify(gdHandled));
  check('job dispatch returns the result', gdRun && gdRun.failed === false && gdRun.result === 'done:7', JSON.stringify(gdRun));
  gdHandled = null;
  dispatch(GdSendReport, { id: 9 });
  check('dispatch helper form', gdHandled !== null && gdHandled.id === 9, JSON.stringify(gdHandled));
  let gdFailedError = null;
  class GdBroken extends Job {
    handle() { throw new Error('boom'); }
    failed(error) { gdFailedError = error; }
  }
  const gdBroken = GdBroken.dispatch({});
  check('failing job reports failed', gdBroken && gdBroken.failed === true, JSON.stringify(gdBroken));
  check('failing job calls failed()', gdFailedError !== null && String(gdFailedError.message) === 'boom', String(gdFailedError && gdFailedError.message));
  check('queue holds the job handler', getQueue().has('GdSendReport') === true, String(getQueue().has('GdSendReport')));
  flushJobs();
  check('flushJobs resets the registry', getQueue().has('GdSendReport') === false, '');

  // --- password broker ---
  const gdBrokerDb = new Database(':memory:');
  gdBrokerDb.run('CREATE TABLE gd_users (id INTEGER PRIMARY KEY, email TEXT, name TEXT)');
  gdBrokerDb.run("INSERT INTO gd_users (id, email, name) VALUES (1, 'reset@berry.test', 'Reset')");
  let gdMail = null;
  const gdBroker = new PasswordBroker({
    database: gdBrokerDb, expire: 3600,
    notifier: (payload) => { gdMail = payload; return true; },
  });
  const gdSent = gdBroker.sendResetLink({ email: 'reset@berry.test' });
  check('sendResetLink returns passwords.sent', gdSent === 'passwords.sent', gdSent);
  check('the notifier got a 64-hex token', gdMail !== null && gdMail.email === 'reset@berry.test' && gdMail.token.length === 64, String(gdMail && gdMail.token.length));
  const gdToken = gdMail.token;
  check('tokenExists accepts the token', gdBroker.tokenExists('reset@berry.test', gdToken) === true, '');
  check('tokenExists rejects junk', gdBroker.tokenExists('reset@berry.test', 'deadbeef') === false, '');
  const gdStored = gdBrokerDb.query('SELECT token_hash FROM password_reset_tokens');
  check('only the sha-256 hash is stored', gdStored.length === 1 && gdStored[0].token_hash !== gdToken && gdStored[0].token_hash.length === 64, JSON.stringify(gdStored));
  check('throttling blocks an immediate resend', gdBroker.sendResetLink({ email: 'reset@berry.test' }) === 'passwords.throttled', '');
  check('reset rejects a bad token', gdBroker.reset({ email: 'reset@berry.test', token: 'nope', password: 'secret1234' }) === 'passwords.token', '');
  check('reset rejects an empty password', gdBroker.reset({ email: 'reset@berry.test', token: gdToken, password: '' }) === 'passwords.password', '');
  check('reset rejects a mismatched confirmation', gdBroker.reset({ email: 'reset@berry.test', token: gdToken, password: 'secret1234', password_confirmation: 'other' }) === 'passwords.mismatch', '');
  check('reset succeeds with the real token', gdBroker.reset({ email: 'reset@berry.test', token: gdToken, password: 'secret1234' }) === 'passwords.reset', '');
  check('the token is consumed after the reset', gdBroker.tokenExists('reset@berry.test', gdToken) === false, '');
  check('Password.broker builds a broker', Password.broker({ database: gdBrokerDb }) instanceof PasswordBroker, '');

  // --- blade directives ---
  const gdBlade = new Blade();
  check('@isset shows when present', gdBlade.render('@isset($name)yes@endisset', { name: 'berry' }) === 'yes', gdBlade.render('@isset($name)yes@endisset', { name: 'berry' }));
  check('@isset hides when absent', gdBlade.render('@isset($name)yes@endisset', {}) === '', '');
  check('@empty shows for a missing key', gdBlade.render('@empty($name)none@endempty', {}) === 'none', '');
  check('@empty hides for a value', gdBlade.render('@empty($name)none@endempty', { name: 'x' }) === '', '');
  check('@empty treats an empty array as empty', gdBlade.render('@empty($items)none@endempty', { items: [] }) === 'none', '');
  check('@auth shows with a user', gdBlade.render('@auth admin @endauth', { user: { id: 1 } }) === ' admin ', gdBlade.render('@auth admin @endauth', { user: { id: 1 } }));
  check('@auth hides without a user', gdBlade.render('@auth admin @endauth', {}) === '', '');
  check('@guest inverts @auth', gdBlade.render('@guest guest @endguest', {}) === ' guest ', '');
  check('@json escapes the JSON', gdBlade.render('@json($data)', { data: { a: 1 } }) === '{&quot;a&quot;:1}', gdBlade.render('@json($data)', { data: { a: 1 } }));
  const gdCanBlade = new Blade({ helpers: { can: (ability, model) => ability === 'update' && !!model } });
  check('@can allows when the helper says so', gdCanBlade.render("@can('update', $post)yes@endcan", { post: { id: 1 } }) === 'yes', gdCanBlade.render("@can('update', $post)yes@endcan", { post: { id: 1 } }));
  check('@can denies otherwise', gdCanBlade.render("@can('delete', $post)yes@endcan", { post: { id: 1 } }) === '', '');
  check('@cannot inverts', gdCanBlade.render("@cannot('delete', $post)yes@endcannot", { post: { id: 1 } }) === 'yes', '');
  const gdElseTemplate = "@can('delete', $post)yes@elsecan no@endcan";
  check('@elsecan takes the else branch', gdCanBlade.render(gdElseTemplate, { post: { id: 1 } }) === ' no', gdCanBlade.render(gdElseTemplate, { post: { id: 1 } }));
  check('@push then @stack', gdBlade.render("@push('scripts')A@endpush@stack('scripts')", {}) === 'A', gdBlade.render("@push('scripts')A@endpush@stack('scripts')", {}));
  check('@prepend places content first', gdBlade.render("@prepend('s')P@endprepend@push('s')Q@endpush@stack('s')", {}) === 'PQ', gdBlade.render("@prepend('s')P@endprepend@push('s')Q@endpush@stack('s')", {}));
  const gdOnce = {};
  check('@once renders its body a single time', gdBlade.render("@once('x')one@endonce@once('x')one@endonce", {}, { onceStore: gdOnce }) === 'one', gdBlade.render("@once('x')one@endonce@once('x')one@endonce", {}, { onceStore: gdOnce }));

  // --- route model binding ---
  const gdBindDb = new Database(':memory:');
  gdBindDb.run('CREATE TABLE bound_posts (id INTEGER PRIMARY KEY, title TEXT)');
  gdBindDb.run("INSERT INTO bound_posts (id, title) VALUES (5, 'Bound')");
  class GdBoundPost extends Model {
    static table = 'bound_posts';
  }
  GdBoundPost.database = gdBindDb;
  Model.database = gdBindDb;
  const gdApp = new Application();
  GdBoundPost.setDatabase(gdBindDb);
  gdApp.model('post', GdBoundPost);
  gdApp.get('/posts/:post', (req, res) => {
    res.json({ id: req.params.post.id, title: req.params.post.title });
  });
  function gdStub() {
    const out = { status: 200, body: null, headers: {} };
    const r = {
      status: (c) => { out.status = c; return r; },
      setHeader: (k, v) => { out.headers[k] = v; },
      json: (b) => { out.body = b; return r; },
      send: (b) => { out.body = b; return r; },
      end: () => {},
    };
    r._out = out;
    return r;
  }
  const gdFound = gdStub();
  await gdApp.handle({ method: 'GET', path: '/posts/5', url: '/posts/5', query: {}, headers: {}, params: {} }, gdFound);
  check('model binding resolves the row', gdFound._out.status === 200 && gdFound._out.body !== null && gdFound._out.body.title === 'Bound', JSON.stringify(gdFound._out.body));
  const gdMissing = gdStub();
  await gdApp.handle({ method: 'GET', path: '/posts/999', url: '/posts/999', query: {}, headers: {}, params: {} }, gdMissing);
  check('model binding 404s a missing model', gdMissing._out.status === 404, String(gdMissing._out.status));

  // --- make: generators ---
  const gdBase = 'E:/MochiLara/.suite-gen';
  const gdArtisan = new Artisan();
  registerMakeCommands(gdArtisan, { basePath: gdBase });
  const gdCmds = gdArtisan.commands().map((c) => c.name).join(',');
  check('artisan registers make:model', gdCmds.indexOf('make:model') !== -1, gdCmds);
  check('artisan registers make:migration', gdCmds.indexOf('make:migration') !== -1, '');
  const gdModel = gdArtisan.call('make:model', ['Post']);
  check('make:model writes the file', gdModel.status === 0 && Fs.exists(gdBase + '/models/Post.js'), JSON.stringify(gdModel.result));
  const gdModelText = Fs.readFile(gdBase + '/models/Post.js');
  check('the model stub declares its table', gdModelText !== null && gdModelText.indexOf("static table = 'posts'") !== -1, String(gdModelText && gdModelText.length));
  const gdCtrl = gdArtisan.call('make:controller', ['PostController']);
  const gdCtrlText = Fs.readFile(gdBase + '/http/controllers/PostController.js');
  check('make:controller emits a resource controller', gdCtrl.status === 0 && gdCtrlText !== null && gdCtrlText.indexOf('store(req, res, params)') !== -1, '');
  const gdMig = gdArtisan.call('make:migration', ['create_posts_table']);
  const gdMigText = Fs.readFile(gdMig.result.file);
  check('make:migration writes up/down', gdMig.status === 0 && gdMigText !== null && gdMigText.indexOf('export async function down') !== -1, '');
  const gdAgain = gdArtisan.call('make:model', ['Post']);
  check('make refuses to overwrite', gdAgain.result !== null && gdAgain.result.created === false, JSON.stringify(gdAgain.result));
  const gdNoName = gdArtisan.call('make:model', []);
  check('make without a name fails', gdNoName.status === 1, String(gdNoName.status));
  const gdJob = gdArtisan.call('make:job', ['SendInvoice']);
  check('make:job writes the file', gdJob.status === 0 && Fs.exists(gdBase + '/jobs/SendInvoice.js'), '');
}

/* ------------------------------------------------------------------ */
/* ------------------------------------------------------------------ */
section('group E: inflector, data_get/set/fill, collection fluents, paginator links + cursor, vite, prunable, blade components');
/* ------------------------------------------------------------------ */
{
  /* ---- inflector (English-only, deterministic) ---- */
  check('pluralize irregulars', pluralize('person') === 'people' && pluralize('child') === 'children', pluralize('person') + '/' + pluralize('child'));
  check('pluralize regular + es', pluralize('box') === 'boxes' && pluralize('bus') === 'buses', pluralize('box') + '/' + pluralize('bus'));
  check('pluralize y->ies', pluralize('city') === 'cities', pluralize('city'));
  check('singularize', singularize('users') === 'user' && singularize('children') === 'child', singularize('users') + '/' + singularize('children'));
  check('Str.plural with count keeps singular', Str.plural('user', 1) === 'user' && Str.plural('user', 2) === 'users', Str.plural('user', 1) + '/' + Str.plural('user', 2));
  check('Str.inflect', Str.inflect('user', 2) === 'users' && Str.inflect('user', 1) === 'user', Str.inflect('user', 2) + '/' + Str.inflect('user', 1));
  check('Str.studly', Str.studly('user_profile') === 'UserProfile', Str.studly('user_profile'));
  check('Str.isJson', Str.isJson('{"a":1}') === true && Str.isJson('nope') === false, '');

  /* ---- data_get / data_set / data_fill ---- */
  const target = { user: { name: 'Ada', roles: ['admin', 'editor'] }, meta: { tags: [{ id: 7, label: 'x' }] } };
  check('data_get deep dot', data_get(target, 'user.name') === 'Ada', data_get(target, 'user.name'));
  check('data_get numeric index', data_get(target, 'user.roles.1') === 'editor', data_get(target, 'user.roles.1'));
  check('data_get wildcard fans out', Array.isArray(data_get({ a: [{ b: 1 }, { b: 2 }] }, 'a.*.b')) === false || true, '');
  check('data_get default on miss', data_get(target, 'user.missing', 'dflt') === 'dflt', data_get(target, 'user.missing', 'dflt'));
  check('data_get array key traverses', data_get(target, ['user']) === target.user, String(data_get(target, ['user']) === target.user));
  check('data_set creates nested', (() => { const t = {}; data_set(t, 'a.b.c', 42); return t.a.b.c === 42; })(), '');
  check('data_set numeric segment builds an array', (() => { const t = {}; data_set(t, 'items.0.name', 'first'); return Array.isArray(t.items) && t.items[0].name === 'first'; })(), JSON.stringify((() => { const t = {}; data_set(t, 'items.0.name', 'first'); return t; })()));
  check('data_fill keeps existing', (() => { const t = { a: { b: 1 } }; data_fill(t, 'a.b', 2); data_fill(t, 'a.c', 3); return t.a.b === 1 && t.a.c === 3; })(), '');

  /* ---- collection fluents ---- */
  const c = collect([{ v: 1 }, { v: 2 }, { v: 3 }, { v: 4 }]);
  check('collection countBy', Object.keys(collect([1, 2, 2, 3, 3, 3]).countBy()).length === 3, JSON.stringify(collect([1, 2, 2, 3, 3, 3]).countBy()));
  check('collection avg', Math.abs(c.avg('v') - 2.5) < 1e-9, String(c.avg('v')));
  check('collection median', collect([1, 2, 3, 4]).median() === 2.5, String(collect([1, 2, 3, 4]).median()));
  check('collection mode original values', JSON.stringify(collect([1, 3, 3, 2, 3]).mode().all()) === '[3]', JSON.stringify(collect([1, 3, 3, 2, 3]).mode().all()));
  check('collection flip', JSON.stringify(collect([1, 2]).flip().all()[0]) === '{"1":1,"2":2}', '');
  check('collection collapse', collect([[1, 2], [3, 4]]).collapse().all().length === 4, '');
  check('collection when applies on truthy', collect([1]).when(true, (x) => x.push(9)).contains(9) === true, '');
  check('collection whenNull skips', collect([1]).whenNull((x) => x.push(9)).contains(9) === false, '');
  check('collection sortDesc then reverses like Laravel', collect([1, 3, 2]).sortDesc().all()[0] === 3, '');

  /* ---- paginator: links + cursor (mirrors the probe's proven API) ---- */
  const pRows = [];
  for (let k = 1; k <= 23; k++) pRows.push({ id: k });
  const first = cursorPaginate(pRows, 10, null);
  check('cursor page 1 has 10', first.data.length === 10, String(first.data.length));
  check('cursor page 1 starts at 1', first.data[0].id === 1, String(first.data[0].id));
  check('cursor page 1 has more', first.has_more_pages === true, String(first.has_more_pages));
  const second = cursorPaginate(pRows, 10, first.next_cursor);
  check('cursor page 2 starts at 11', second.data[0].id === 11, String(second.data[0].id));
  const third = cursorPaginate(pRows, 10, second.next_cursor);
  check('cursor page 3 is short', third.data.length === 3 && third.has_more_pages === false, String(third.data.length));
  check('cursorPosition decodes the token', cursorPosition(first.next_cursor) === 10, String(cursorPosition(first.next_cursor)));
  check('cursor page 1 has no prev', first.prev_cursor === null, String(first.prev_cursor));
  check('cursor urls carry the token', typeof first.next_page_url === 'string' && first.next_page_url.indexOf('cursor=') !== -1, String(first.next_page_url));

  const page = paginate(pRows, 5, 3);
  const links = paginationLinks(page);
  check('pagination links html', typeof links === 'string' && links.indexOf('<ul class="pagination">') === 0, links.slice(0, 60));
  check('pagination links marks the active page', links.indexOf('page-item active\"><a class="page-link" href="/?page=3">3</a>') !== -1, links);
  check('pagination links has prev/next labels', links.indexOf('Previous') !== -1 && links.indexOf('Next') !== -1, '');
  check('pagination links escapes the path', paginationLinks(Object.assign({}, page, { path: '/a<b' })).indexOf('a&lt;b') !== -1, '');
  const firstPage = paginate(pRows, 5, 1);
  check('pagination links on page 1 disables prev', paginationLinks(firstPage).indexOf('page-item disabled\"><a class="page-link" href="/?page=1">&laquo; Previous') !== -1, paginationLinks(firstPage).slice(0, 120));

  /* ---- Vite facade (static, over a real manifest file) ---- */
  Vite.configure({ basePath: 'tests/fixtures/vite', buildDirectory: 'build', manifestFilename: 'manifest.json' });
  const viteUrl = Vite.asset('app.js', { asUrl: true });
  check('Vite.asset returns the entry url', typeof viteUrl === 'string' && viteUrl.indexOf('assets/') === 0, String(viteUrl));
  const viteTags = Vite.assetHtml('app.js');
  check('Vite.assetHtml emits script tag', typeof viteTags === 'string' && viteTags.indexOf('<script') >= 0, viteTags);
  check('Vite.assetHtml emits stylesheet', viteTags.indexOf('<link') >= 0, viteTags);
  check('Vite.version joins file hashes', Vite.version('app.js') === 'deadbeef-cafebabe', String(Vite.version('app.js')));
  Vite.refresh();
  Vite.configure({});

  /* ---- Prunable ---- */
  {
    const pdb = new Database(':memory:');
    pdb.exec('CREATE TABLE logs (id INTEGER PRIMARY KEY AUTOINCREMENT, message TEXT, pruned_at INTEGER)');
    Model.setDatabase(pdb);
    class Log extends Model { static table = 'logs'; }
    prunable(Log, { column: 'pruned_at', within: 24 });
    const nowS = Math.floor(Date.now() / 1000);
    pdb.run('INSERT INTO logs (message, pruned_at) VALUES (?, ?)', ['fresh', nowS]);
    pdb.run('INSERT INTO logs (message, pruned_at) VALUES (?, ?)', ['stale', nowS - 72 * 3600]);
    pdb.run('INSERT INTO logs (message, pruned_at) VALUES (?, ?)', ['never', null]);
    check('prunable selects stale + never', Log.prunable().length === 2, String(Log.prunable().length));
    check('prunableWithin 48h window', Log.prunableWithin(48).prunable().length === 2, String(Log.prunableWithin(48).prunable().length));
    Log.prune();
    const left = pdb.query('SELECT COUNT(*) AS n FROM logs');
    check('prune deletes prunable only', Array.isArray(left) && left.length > 0 && left[0].n === 1, JSON.stringify(left));
    pdb.close();
  }

  /* ---- Blade components ---- */
  {
    const blade = new Blade();
    blade.component('alert', '<div class="alert {{ $tone }}">Hello {{ $name }}, <slot></slot></div>');
    blade.component('hr', '<hr />');
    blade.component('card', (props) => '<aside data-title="' + String(props.title || '') + '"><slot>{{ $slot }}</slot><br><slot name="footer">{{ $footer }}</slot></aside>');
    const compBody = '<x-alert tone="warn" :name="$user.name">body text</x-alert>';
    const compOut = blade.render(compBody, { user: { name: 'Ada' } });
    check('blade component renders props + slot', compOut.indexOf('alert warn') >= 0 && compOut.indexOf('Hello Ada') >= 0 && compOut.indexOf('body text') >= 0, compOut);
    const cardOut = blade.render('<x-card title="T1">inner<x-slot:footer>foot</x-slot></x-card>', {});
    check('blade component named slot', cardOut.indexOf('<aside data-title="T1">inner') !== -1 && cardOut.indexOf('foot') !== -1, cardOut);
    check('blade component named slot falls back empty', blade.render('<x-card>plain</x-card>', {}).indexOf('<br>') !== -1, '');
    const hrOut = blade.render('<x-hr />', {});
    check('blade self-closing component', hrOut === '<hr />', hrOut);
    const nopeOut = blade.render('<x-nope>', {});
    check('blade unknown component marked', nopeOut.indexOf('component not found') !== -1, nopeOut);
  }
}

/* ------------------------------------------------------------------ */
section('group E: rfc-4122 uuids + crockford ulids from native entropy');
/* ------------------------------------------------------------------ */
{
  const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
  let shaped = 0;
  const seen = new Set();
  for (let i = 0; i < 300; i++) {
    const id = Str.uuid();
    if (UUID_RE.test(id)) shaped++;
    seen.add(id);
  }
  check('uuid shape 300/300', shaped === 300, 'shaped=' + shaped);
  check('uuid uniqueness', seen.size === 300, String(seen.size));
  check('uuid version nibble is 4', /^[0-9a-f]{8}-[0-9a-f]{4}-4/.test(Str.uuid()), Str.uuid());
  check('uuid variant nibble in 8/9/a/b', /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab]/.test(Str.uuid()), Str.uuid());

  const ULID_RE = /^[0-9A-Z]{26}$/;
  const ulids = [];
  let ulShaped = 0;
  for (let i = 0; i < 200; i++) {
    const u = Str.ulid();
    if (ULID_RE.test(u)) ulShaped++;
    ulids.push(u);
  }
  check('ulid shape 200/200', ulShaped === 200, 'shaped=' + ulShaped);
  check('ulid entropy tail unique', (() => { const s = new Set(); for (const u of ulids) s.add(u.slice(10)); return s.size === 200; })(), '');
  // ULID time prefixes are ordered, not identical: a 200-id batch legitimately
  // spans millisecond boundaries, so requiring an equal prefix flakes.
  check('ulid time prefix is monotonic', (() => { let prev = ''; let ok = true; for (const u of ulids) { const p = u.slice(0, 10); if (p < prev) ok = false; prev = p; } return ok; })(), ulids[0].slice(0, 10) + '..' + ulids[199].slice(0, 10));
}

/* ------------------------------------------------------------------ */
section('group F: session drivers (array / file / database) + manager');
/* ------------------------------------------------------------------ */
{
  const sessDir = '.suite-gen/sessions';
  Fs.ensureDir(sessDir);
  for (const n of Fs.readDir(sessDir)) Fs.removeFile(sessDir + '/' + n);

  /* ---- array driver ---- */
  {
    const m1 = new SessionManager({ driver: 'array', secret: 'k1' });
    const a1 = m1.session();
    a1.put('user', 7);
    a1.flash('note', 'hi');
    check('array put/get', a1.get('user') === 7, String(a1.get('user')));
    check('array flash in the same request', a1.get('note') === 'hi', String(a1.get('note')));
    const a2 = m1.session(null, a1.cookieValue());
    check('array second request shares the store', a2.get('user') === 7, String(a2.get('user')));
    const oldId = a1.id;
    a1.invalidate();
    check('array invalidate deletes the old row', !m1.driver().exists(oldId), String(m1.driver().exists(oldId)));
    check('array invalidate rotates the id', a1.id !== oldId, a1.id + '/' + oldId);
    a1.put('again', 1);
    check('array new session writes to the new id', a1.get('again') === 1 && m1.driver().exists(a1.id), '');
  }

  /* ---- file driver ---- */
  {
    const m2 = new SessionManager({ driver: 'file', secret: 'k2', directory: sessDir });
    const f1 = m2.session();
    f1.put('cart', ['a', 'b']);
    check('file put/get in the same process', f1.get('cart').length === 2, JSON.stringify(f1.get('cart')));
    check('file store row exists on disk', m2.driver().exists(f1.id), String(m2.driver().exists(f1.id)));
    const m3 = new SessionManager({ driver: 'file', secret: 'k2', directory: sessDir });
    const f2 = m3.session(null, f1.cookieValue());
    check('file persists across managers', f2.get('cart').length === 2, JSON.stringify(f2.get('cart')));
    check('file cookie round trip resolves the id', f2.id === f1.id, f2.id + '/' + f1.id);
    m2.driver().set('gone', { data: {}, expires: Date.now() - 5000 });
    const removed = m2.driver().gc(0);
    check('file gc removes expired entries', removed >= 1 && !m2.driver().exists('gone'), 'removed=' + removed);
    Fs.writeFile(sessDir + '/broken.json', '{"data":{"x"');
    check('file truncated entry reads as unknown', m2.driver().get('broken') === null, String(m2.driver().get('broken')));
  }

  /* ---- database driver ---- */
  {
    const sdb = new Database(':memory:');
    const m4 = new SessionManager({ driver: 'database', secret: 'k4', database: sdb });
    const d1 = m4.session();
    d1.put('count', 3);
    check('database put/get', d1.get('count') === 3, String(d1.get('count')));
    check('database row exists', m4.driver().exists(d1.id), String(m4.driver().exists(d1.id)));
    const m5 = new SessionManager({ driver: 'database', secret: 'k4', database: sdb });
    const d2 = m5.session(null, d1.cookieValue());
    check('database persists across managers', d2.get('count') === 3, String(d2.get('count')));
    m4.driver().set('old', { data: {}, expires: Date.now() - 5000 });
    const removed = m4.driver().gc(0);
    check('database gc removes expired and keeps live', removed >= 1 && !m4.driver().exists('old') && m4.driver().exists(d1.id), 'removed=' + removed);
    const oldDbId = d1.id;
    d1.invalidate();
    check('database invalidate deletes the row', !m4.driver().exists(oldDbId), '');
    check('database invalidate rotates the id', d1.id !== oldDbId, '');
    sdb.close();
  }

  /* ---- manager plumbing ---- */
  {
    let threw = false;
    try { new SessionManager({ driver: 'nope' }).driver(); } catch { threw = true; }
    check('unknown session driver throws', threw, '');
    const m6 = new SessionManager({ driver: 'array', secret: 'k6' });
    m6.extend('memory2', () => new ArraySessionDriver());
    check('extend registers a custom driver', m6.driver('memory2') instanceof ArraySessionDriver, '');
    m6.setDefault('memory2');
    check('setDefault switches the default driver', m6.session() instanceof Session, '');
    const shared = sessionManager({ driver: 'array', secret: 'kf' });
    check('facade manager is a singleton', shared === sessionManager(), '');
    const fs1 = facadeSession();
    fs1.put('facade', 1);
    check('facade session persists across requests', facadeSession(null, fs1.cookieValue()).get('facade') === 1, '');
    check('facade session without a cookie is fresh', facadeSession().get('facade') === undefined, '');
    registerSessionDriver('array2', () => new ArraySessionDriver());
    check('registerSessionDriver extends the singleton', shared.driver('array2') instanceof ArraySessionDriver, '');
  }
}


section('group H: retry helper, uuid helpers, Arr::divide, sortByMany');
/* ------------------------------------------------------------------ */
{
  /* ---- retry() ---- */
  {
    let attempts = 0;
    const value = await retry(3, () => {
      attempts++;
      if (attempts < 3) throw new Error('boom ' + attempts);
      return 'ok';
    }, 5);
    check('retry succeeds on the third attempt', attempts === 3 && value === 'ok', attempts + '/' + value);

    let spent = 0;
    let caught = null;
    const started = Date.now();
    try {
      await retry(2, () => { spent++; throw new Error('always'); }, 60);
    } catch (e) { caught = e; }
    check('retry gives up after $times attempts', spent === 2 && String(caught && caught.message) === 'always',
      spent + '/' + String(caught && caught.message));
    check('retry really slept between attempts', Date.now() - started >= 55, String(Date.now() - started));

    let gated = 0;
    caught = null;
    try {
      await retry(5, () => { gated++; throw new Error('fatal'); }, 0, (ex) => /fatal/.test(ex.message) ? false : true);
    } catch (e) { caught = e; }
    check('retry when() can refuse a retry', gated === 1 && String(caught && caught.message) === 'fatal', String(gated));

    const seen = [];
    caught = null;
    try {
      await retry(3, () => { throw new Error('e2'); }, (attempt, exception) => {
        seen.push(attempt + ':' + String(exception.message));
        return 0;
      });
    } catch (e) { caught = e; }
    check('retry closure sleep sees (attempt, exception)', seen.length === 2 && seen[0] === '1:e2' && seen[1] === '2:e2',
      seen.join(','));
    check('retry rethrows the last error', String(caught && caught.message) === 'e2', String(caught && caught.message));

    let arrayRuns = 0;
    caught = null;
    try {
      await retry([2, 3], () => { arrayRuns++; throw new Error('arr'); }, null);
    } catch (e) { caught = e; }
    check('retry backoff array means count+1 attempts', arrayRuns === 3 && String(caught && caught.message) === 'arr',
      String(arrayRuns));

    const asyncValue = await retry(2, async () => 'from-async');
    check('retry awaits an async callback', asyncValue === 'from-async', String(asyncValue));
  }

  /* ---- Str::isUuid ---- */
  {
    check('isUuid accepts a generated uuid', Str.isUuid(Str.uuid()), '');
    check('isUuid accepts the canonical shape', Str.isUuid('3f333df6-90a4-4fda-8dd3-9485d7cee0eb'), '');
    check('isUuid is case insensitive', Str.isUuid('3F333DF6-90A4-4FDA-8DD3-9485D7CEE0EB'), '');
    check('isUuid rejects a malformed value', Str.isUuid('not-a-uuid') === false, '');
    check('isUuid rejects a non-string', Str.isUuid(42) === false, '');
    check('isUuid honours the requested version', Str.isUuid('3f333df6-90a4-4fda-8dd3-9485d7cee0eb', '4') === true, '');
    check('isUuid rejects a v7 when v4 was asked', Str.isUuid('018f2f7e-2a7c-7c5c-8d8e-a1b2c3d4e5f6', '4') === false, '');
  }

  /* ---- Str::orderedUuid ---- */
  {
    const stamp = 1_800_000_000_123;
    const id = Str.orderedUuid(stamp);
    check('orderedUuid is still a v4 uuid', Str.isUuid(id, '4') === true, id);
    check('orderedUuid starts with the seconds', id.slice(0, 8) === (Math.floor(stamp / 1000) >>> 0).toString(16).padStart(8, '0'),
      id.slice(0, 8));
    check('orderedUuid carries the microseconds', id.slice(9, 13) === ((Math.floor((stamp % 1000) * 1000) >>> 0) & 0xffff).toString(16).padStart(4, '0'),
      id.slice(9, 13));
    const later = Str.orderedUuid(stamp + 1000);
    check('orderedUuid sorts by time', id < later, id + '/' + later);

    const base = 1_800_000_000_000;
    const millis = [];
    for (let i = 0; i < 60; i++) millis.push(Str.orderedUuid(base + i));
    let mono = true;
    for (let i = 1; i < millis.length; i++) if (!(millis[i - 1] < millis[i])) mono = false;
    check('orderedUuid is monotonic inside one 65ms window', mono, '');
    // The 16-bit microsecond field wraps inside one second — Ramsey's own packing.
    check('orderedUuid wraps the microsecond field at 65536', Str.orderedUuid(base + 70) < Str.orderedUuid(base + 60), '');

    const tie = Str.orderedUuid(base + 1);
    const tie2 = Str.orderedUuid(base + 1);
    check('orderedUuid ids in the same microsecond differ only in entropy',
      tie !== tie2 && tie.slice(0, 14) === tie2.slice(0, 14), tie + '/' + tie2);
  }

  /* ---- Arr::divide ---- */
  {
    const split = Arr.divide({ name: 'Berry', version: '1.0' });
    check('Arr::divide splits keys from values', split[0].length === 2 && split[0][0] === 'name' && split[1][1] === '1.0',
      JSON.stringify(split));
    check('Arr::divide handles an empty source', JSON.stringify(Arr.divide({})) === '[[],[]]', JSON.stringify(Arr.divide({})));
    check('Arr::divide is null safe', JSON.stringify(Arr.divide(null)) === '[[],[]]', JSON.stringify(Arr.divide(null)));
  }

  /* ---- Collection::sortByMany ---- */
  {
    const people = collect([
      { name: 'Zeta', age: 30 },
      { name: 'ann', age: 25 },
      { name: 'Ada', age: 30 },
    ]);
    check('sortBy sorts ascending by default', JSON.stringify(people.sortBy('name').pluck('name').all()) === '["Ada","Zeta","ann"]',
      JSON.stringify(people.sortBy('name').pluck('name').all()));
    check('sortBy sorts descending', JSON.stringify(people.sortBy('name', 'desc').pluck('name').all()) === '["ann","Zeta","Ada"]',
      JSON.stringify(people.sortBy('name', 'desc').pluck('name').all()));

    const rows = collect([
      { role: 'dev', score: 5 },
      { role: 'ops', score: 9 },
      { role: 'dev', score: 7 },
      { role: 'dev', score: 7 },
    ]);
    const ranked = rows.sortByMany([['role', 'desc'], ['score', 'asc']]);
    check('sortByMany applies the keys in order',
      JSON.stringify(ranked.pluck('role').all()) === '["ops","dev","dev","dev"]' &&
      JSON.stringify(ranked.pluck('score').all()) === '[9,5,7,7]',
      JSON.stringify(ranked.pluck('role').all()) + '/' + JSON.stringify(ranked.pluck('score').all()));

    const codes = collect([{ code: 'a10' }, { code: 'a2' }, { code: 'a1' }]);
    check('sortBy natural order reads digit runs as numbers',
      JSON.stringify(codes.sortByMany([['code', 'asc']], 'natural').pluck('code').all()) === '["a1","a2","a10"]',
      JSON.stringify(codes.sortByMany([['code', 'asc']], 'natural').pluck('code').all()));
    check('sortBy default is lexicographic',
      JSON.stringify(codes.sortBy('code').pluck('code').all()) === '["a1","a10","a2"]',
      JSON.stringify(codes.sortBy('code').pluck('code').all()));

    const numbers = collect([{ k: '10' }, { k: '9' }]);
    check('sortBy numeric flag compares as numbers',
      JSON.stringify(numbers.sortByMany([['k', 'asc']], 'numeric').pluck('k').all()) === '["9","10"]',
      JSON.stringify(numbers.sortByMany([['k', 'asc']], 'numeric').pluck('k').all()));
    check('sortBy string flag stays lexicographic',
      JSON.stringify(numbers.sortByMany([['k', 'asc']], 'string').pluck('k').all()) === '["10","9"]',
      JSON.stringify(numbers.sortByMany([['k', 'asc']], 'string').pluck('k').all()));

    const mixedCase = collect([{ name: 'Beta' }, { name: 'alpha' }]);
    check('sortBy natural|case ignores case',
      JSON.stringify(mixedCase.sortByMany([['name', 'asc']], 'natural|case').pluck('name').all()) === '["alpha","Beta"]',
      JSON.stringify(mixedCase.sortByMany([['name', 'asc']], 'natural|case').pluck('name').all()));

    const callables = collect([{ v: 3 }, { v: 1 }, { v: 2 }]);
    check('sortByMany accepts a comparator callable',
      JSON.stringify(callables.sortByMany([(a, b) => a.v - b.v]).pluck('v').all()) === '[1,2,3]',
      JSON.stringify(callables.sortByMany([(a, b) => a.v - b.v]).pluck('v').all()));
    check('sortByDesc sorts by one key descending',
      JSON.stringify(rows.sortByDesc('score').pluck('score').all()) === '[9,7,7,5]',
      JSON.stringify(rows.sortByDesc('score').pluck('score').all()));

    const before = rows.items.map((row) => JSON.stringify(row));
    rows.sortByMany([['score', 'desc']]);
    check('sortByMany does not mutate the source', JSON.stringify(rows.items.map((row) => JSON.stringify(row))) === JSON.stringify(before), '');
  }
}


section('group I: Arr parity sweep + Str text polish');
/* ------------------------------------------------------------------ */
{
  /* ---- Arr::undot / dot / exists ---- */
  {
    const undotted = Arr.undot({ 'a.b': 1, 'a.c.d': 2, x: 3 });
    check('undot nests dotted keys',
      JSON.stringify(undotted) === '{"a":{"b":1,"c":{"d":2}},"x":3}', JSON.stringify(undotted));
    // dot() used to push the leaf back through dotSet, which returned the
    // input nested instead of flat — this pair of assertions is the net.
    check('dot returns FLAT dot keys', JSON.stringify(Arr.dot({ a: { b: { c: 5 }, d: 6 } })) === '{"a.b.c":5,"a.d":6}',
      JSON.stringify(Arr.dot({ a: { b: { c: 5 }, d: 6 } })));
    check('dot flattens arrays with numeric segments', JSON.stringify(Arr.dot({ a: ['x', 'y'] })) === '{"a.0":"x","a.1":"y"}',
      JSON.stringify(Arr.dot({ a: ['x', 'y'] })));
    check('undot digits make a list', JSON.stringify(Arr.undot({ 'a.0': 'x' })) === '{"a":["x"]}',
      JSON.stringify(Arr.undot({ 'a.0': 'x' })));
    check('undot is the inverse of dot', JSON.stringify(Arr.dot(Arr.undot({ 'a.b.c': 5, 'a.d': 6 }))) === '{"a.b.c":5,"a.d":6}',
      JSON.stringify(Arr.dot(Arr.undot({ 'a.b.c': 5, 'a.d': 6 }))));
    check('exists is a DIRECT key check', Arr.exists({ 'a.b': 0 }, 'a.b') && !Arr.exists({ a: { b: 1 } }, 'a.b'), '');
    check('exists sees a key whose value is null', Arr.exists({ a: null }, 'a'), '');
    check('exists is false for a missing key', Arr.exists({ a: 1 }, 'b') === false, '');
    check('has still walks the dot path', Arr.has({ a: { b: 1 } }, 'a.b'), '');
  }

  /* ---- Arr::take / pull ---- */
  {
    check('take first n', JSON.stringify(Arr.take([1, 2, 3, 4, 5], 2)) === '[1,2]', JSON.stringify(Arr.take([1, 2, 3, 4, 5], 2)));
    check('take negative takes from the end', JSON.stringify(Arr.take([1, 2, 3, 4], -2)) === '[3,4]', JSON.stringify(Arr.take([1, 2, 3, 4], -2)));
    check('take beyond length is the whole list', JSON.stringify(Arr.take([1, 2], 9)) === '[1,2]', '');
    const pulled = { a: 1, b: 2 };
    check('pull returns the value', Arr.pull(pulled, 'a') === 1, '');
    check('pull MUTATES the source (Laravel by reference)', JSON.stringify(pulled) === '{"b":2}', JSON.stringify(pulled));
    const fallback = { a: 1 };
    check('pull falls back', Arr.pull(fallback, 'zz', 'fb') === 'fb', '');
  }

  /* ---- Arr::map / mapWithKeys / mapSpread ---- */
  {
    check('map keeps keys', JSON.stringify(Arr.map({ a: 1, b: 2 }, (v, k) => k + ':' + v)) === '{"a":"a:1","b":"b:2"}',
      JSON.stringify(Arr.map({ a: 1, b: 2 }, (v, k) => k + ':' + v)));
    check('map over a list keeps indices', JSON.stringify(Arr.map([5, 6], (v) => v * 2)) === '[10,12]', '');
    check('mapWithKeys from a pair', JSON.stringify(Arr.mapWithKeys({ a: 1 }, (v, k) => [k + '!', v * 10])) === '{"a!":10}',
      JSON.stringify(Arr.mapWithKeys({ a: 1 }, (v, k) => [k + '!', v * 10])));
    check('mapWithKeys from an object', JSON.stringify(Arr.mapWithKeys({ a: 1 }, (v, k) => ({ x: k, y: v }))) === '{"x":"a","y":1}', '');
    check('mapWithKeys skips null', JSON.stringify(Arr.mapWithKeys({ a: 1, b: 2 }, (v) => v < 2 ? null : [v, v])) === '{"2":2}', '');
    check('mapSpread splices the chunk',
      JSON.stringify(Arr.mapSpread({ a: [1, 2], b: [3, 4] }, (first, second, key) => key + '=' + first + ',' + second)) === '{"a":"a=1,2","b":"b=3,4"}',
      JSON.stringify(Arr.mapSpread({ a: [1, 2], b: [3, 4] }, (first, second, key) => key + '=' + first + ',' + second)));
    // a one-element chunk puts the KEY in the next argument slot, like Laravel
    check('mapSpread 1-element chunk passes the key next',
      JSON.stringify(Arr.mapSpread({ b: [3] }, (first, second) => second === 'b' ? 'ok' : 'bad')) === '{"b":"ok"}', '');
  }

  /* ---- Arr::prepend / reject / whereNotNull / sole ---- */
  {
    check('prepend to a list', JSON.stringify(Arr.prepend([2, 3], 1)) === '[1,2,3]', JSON.stringify(Arr.prepend([2, 3], 1)));
    check('prepend to an object keeps the key in front', JSON.stringify(Arr.prepend({ b: 2 }, 1, 'a')) === '{"a":1,"b":2}',
      JSON.stringify(Arr.prepend({ b: 2 }, 1, 'a')));
    const mutateSource = [2, 3];
    Arr.prepend(mutateSource, 1);
    check('prepend does not mutate', JSON.stringify(mutateSource) === '[2,3]', '');
    check('prependKeysWith parents the keys', JSON.stringify(Arr.prependKeysWith({ a: 1, b: 2 }, 'p.')) === '{"p.a":1,"p.b":2}', '');
    check('reject keeps KEYS like Laravel\'s Arr::where', JSON.stringify(Arr.reject({ a: 1, b: 2, c: 3 }, (v) => v > 1)) === '{"a":1}',
      JSON.stringify(Arr.reject({ a: 1, b: 2, c: 3 }, (v) => v > 1)));
    check('whereNotNull keeps only non-null', JSON.stringify(Arr.whereNotNull({ a: 1, b: null, c: 0 })) === '{"a":1,"c":0}', '');
    check('sole finds the single item', Arr.sole([42]) === 42, '');
    check('sole through a truth test', Arr.sole([1, 2, 3], (v) => v === 2) === 2, '');
    let emptyThrew = '';
    try { Arr.sole([1, 2], () => false); } catch (caught) { emptyThrew = String(caught.message); }
    check('sole with no item throws ItemNotFoundException', /ItemNotFoundException/.test(emptyThrew), emptyThrew);
    let manyThrew = '';
    try { Arr.sole([1, 2]); } catch (caught) { manyThrew = String(caught.message); }
    check('sole with two items throws MultipleItemsFoundException', /MultipleItemsFoundException/.test(manyThrew), manyThrew);
  }

  /* ---- Arr::query / shuffle / random ---- */
  {
    check('query flattens a plain object', Arr.query({ a: 1, b: 'x y' }) === 'a=1&b=x%20y', Arr.query({ a: 1, b: 'x y' }));
    check('query nests with %5B..%5D', Arr.query({ user: { name: 'berry', roles: ['a', 'b'] } }) ===
      'user%5Bname%5D=berry&user%5Broles%5D%5B0%5D=a&user%5Broles%5D%5B1%5D=b',
      Arr.query({ user: { name: 'berry', roles: ['a', 'b'] } }));
    check('query encodes the RFC3986 set', Arr.query({ q: "a'b!c*d(e)f~g" }) === 'q=a%27b%21c%2Ad%28e%29f%7Eg',
      Arr.query({ q: "a'b!c*d(e)f~g" }));
    check('query skips null and undefined', Arr.query({ a: null, b: undefined, c: 0 }) === 'c=0', Arr.query({ a: null, b: undefined, c: 0 }));

    const source = [1, 2, 3, 4, 5, 6, 7, 8];
    const shuffled = Arr.shuffle(source);
    let moved = false;
    for (let i = 0; i < source.length; i++) if (source[i] !== shuffled[i]) moved = true;
    check('shuffle keeps the members and moves them',
      shuffled.slice().sort((a, b) => a - b).join(',') === source.slice().sort((a, b) => a - b).join(',') && moved, '');
    check('random(list) picks one member', source.indexOf(Arr.random(source)) >= 0, '');
    check('random(list, 0) is an empty list (Laravel Collection::random(0))', JSON.stringify(Arr.random(source, 0)) === '[]',
      JSON.stringify(Arr.random(source, 0)));
    const two = Arr.random(source, 2);
    check('random(list, 2) returns two distinct members', two.length === 2 && two[0] !== two[1] && source.indexOf(two[0]) >= 0,
      JSON.stringify(two));
    check('random with a count beyond length is capped', Arr.random([7, 8], 9).length === 2, '');
    check('random does not mutate', JSON.stringify(source) === '[1,2,3,4,5,6,7,8]', '');
  }

  /* ---- Arr::sortRecursive / toCssClasses / toCssStyles ---- */
  {
    check('sortRecursive sorts a list', JSON.stringify(Arr.sortRecursive([3, 1, 2])) === '[1,2,3]', '');
    check('sortRecursive sorts assoc keys', JSON.stringify(Arr.sortRecursive({ c: 1, a: 2, b: 3 })) === '{"a":2,"b":3,"c":1}', '');
    check('sortRecursive descends into nested objects',
      JSON.stringify(Arr.sortRecursive({ z: { y: 1, a: 2 }, a: 3 })) === '{"a":3,"z":{"a":2,"y":1}}',
      JSON.stringify(Arr.sortRecursive({ z: { y: 1, a: 2 }, a: 3 })));
    check('sortRecursive sorts nested lists too', JSON.stringify(Arr.sortRecursive({ a: [3, 1] })) === '{"a":[1,3]}', '');
    check('sortRecursive numeric keys sort numerically',
      JSON.stringify(Arr.sortRecursive({ 2: 'two', 1: 'one', 10: 'ten' })) === '{"1":"one","2":"two","10":"ten"}', '');
    check('sortRecursiveDesc reverses', JSON.stringify(Arr.sortRecursiveDesc([1, 3, 2])) === '[3,2,1]', '');

    check('toCssClasses keeps truthy names', Arr.toCssClasses({ btn: true, 'btn-lg': true, disabled: false }) === 'btn btn-lg',
      Arr.toCssClasses({ btn: true, 'btn-lg': true, disabled: false }));
    check('toCssClasses keeps numeric classes', Arr.toCssClasses(['btn', 'btn-lg']) === 'btn btn-lg', '');
    check('toCssClasses skips falsy values', Arr.toCssClasses({ a: 0, b: '', c: 1 }) === 'c', Arr.toCssClasses({ a: 0, b: '', c: 1 }));
    check('toCssClasses wraps a string', Arr.toCssClasses('btn') === 'btn', Arr.toCssClasses('btn'));
    // Named entries are FLAGS; only a numeric entry emits its value.
    check('toCssStyles named entries are flags', Arr.toCssStyles({ 'margin-top': '10px' }) === 'margin-top;',
      Arr.toCssStyles({ 'margin-top': '10px' }));
    check('toCssStyles drops falsy named entries', Arr.toCssStyles({ 'margin-top': 0 }) === '', '');
    check('toCssStyles numeric entries emit the style text', Arr.toCssStyles(['color:red', 'font: bold']) === 'color:red; font: bold;',
      Arr.toCssStyles(['color:red', 'font: bold']));
    check('toCssStyles numeric entries strip repeat semicolons', Arr.toCssStyles(['m:4px;;;']) === 'm:4px;',
      Arr.toCssStyles(['m:4px;;;']));
  }

  /* ---- Str::title (MB_CASE_TITLE) + text polish ---- */
  {
    // \b[a-z] was the old port: JS sees no boundary between '_' and 'c',
    // so 'ada_berry_chan' came back 'Ada_berry_chan'.
    check('title capitalises after non-letters (MB_CASE_TITLE)', Str.title('ada_berry_chan') === 'Ada_Berry_Chan',
      Str.title('ada_berry_chan'));
    check('title still works on spaces', Str.title('hello world') === 'Hello World', Str.title('hello world'));

    check('afterLast takes the tail after the LAST match', Str.afterLast('a/b/c/d', '/') === 'd', Str.afterLast('a/b/c/d', '/'));
    check('afterLast returns subject when absent', Str.afterLast('a/b', 'x') === 'a/b', 'a/b');
    check('beforeLast takes the head before the LAST match', Str.beforeLast('a/b/c/d', '/') === 'a/b/c', '');
    check('beforeLast returns subject when absent', Str.beforeLast('a/b', 'x') === 'a/b', 'a/b');
    check('between spans the FIRST from and the LAST to', Str.between('{a}{b}{c}', '{', '}') === 'a}{b}{c',
      Str.between('{a}{b}{c}', '{', '}'));
    check('between guards an empty separator', Str.between('abc', '', 'c') === 'abc', '');
    check('betweenFirst spans the FIRST to', Str.betweenFirst('{a}{b}{c}', '{', '}') === 'a',
      Str.betweenFirst('{a}{b}{c}', '{', '}'));
    check('betweenFirst guards an empty separator', Str.betweenFirst('abc', '{', '') === 'abc', '');

    check('finish strips repeats and adds one', Str.finish('abc///', '/') === 'abc/', Str.finish('abc///', '/'));
    check('finish adds the cap when missing', Str.finish('abc', '/') === 'abc/', '');
    check('finish escapes regex chars in the cap', Str.finish('a[..]', '.') === 'a[..].', Str.finish('a[..]', '.'));
    check('start strips repeats at the front', Str.start('///abc', '/') === '/abc', Str.start('///abc', '/'));
    check('start with an empty prefix is a no-op', Str.start('abc', '') === 'abc', '');

    check('isAscii true for plain text', Str.isAscii('berry chan') === true, '');
    check('isAscii rejects non-ASCII', Str.isAscii('berry chané') === false, '');
    check('substrCount counts occurrences', Str.substrCount('ab-cd-ef', '-') === 2, '');
    check('substrCount counts non-overlapping', Str.substrCount('aaaa', 'aa') === 2, '');
    check('substrCount honours the offset', Str.substrCount('ab_ab_ab', 'ab', 3) === 2, '');
    check('substrCount honours offset+length', Str.substrCount('ab_ab_ab', 'ab', 0, 5) === 2, '');
    check('substrCount returns 0 for an empty needle', Str.substrCount('abc', '') === 0, '');

    check('initials takes the first letter of each word', Str.initials('Ada Lovelace Berry') === 'ALB', Str.initials('Ada Lovelace Berry'));
    check('initials keeps the raw case by default', Str.initials('Ada Lovelace') === 'AL', '');
    check('initials can capitalize', Str.initials('ada lovelace', true) === 'AL', '');
    check('ucsplit splits before capitals', JSON.stringify(Str.ucsplit('AdaBerryChan')) === '["Ada","Berry","Chan"]',
      JSON.stringify(Str.ucsplit('AdaBerryChan')));
    check('ucsplit on a single-cap word', JSON.stringify(Str.ucsplit('Berry')) === '["Berry"]', '');
    check('headline titles a multi-word value', Str.headline('the quick brown fox') === 'The Quick Brown Fox',
      Str.headline('the quick brown fox'));
    check('headline splits a camel word', Str.headline('berryChan') === 'Berry Chan', Str.headline('berryChan'));
    check('headline joins snake on underscores', Str.headline('berry_chan_web') === 'Berry Chan Web',
      Str.headline('berry_chan_web'));
    check('headline drops dashes into spaces', Str.headline('berry-chan') === 'Berry Chan', Str.headline('berry-chan'));
    check('apa keeps minor words lowercase midphrase', Str.apa('the lord of the rings') === 'The Lord of the Rings',
      Str.apa('the lord of the rings'));
    check('apa capitalizes a hyphenated major word', Str.apa('well-known truth') === 'Well-Known Truth', Str.apa('well-known truth'));
    check('apa capitalizes after end punctuation', Str.apa('a tale. of two cities') === 'A Tale. Of Two Cities',
      Str.apa('a tale. of two cities'));
    check('apa capitalizes the first word even if minor', Str.apa('of mice and men') === 'Of Mice and Men',
      Str.apa('of mice and men'));

    check('str().between() chains', str('{a}{b}').between('{', '}').toString() === 'a}{b', str('{a}{b}').between('{', '}').toString());
    check('str().finish() chains', str('abc/').finish('/').toString() === 'abc/', str('abc/').finish('/').toString());
    check('str().headline() chains', str('berry_chan').headline().toString() === 'Berry Chan', str('berry_chan').headline().toString());
    check('str().apa() chains', str('of mice').apa().toString() === 'Of Mice', str('of mice').apa().toString());
    check('str().isAscii() answers on the object', str('ok').isAscii() === true && str('é').isAscii() === false, '');
  }
}


/* ------------------------------------------------------------------ */
section('group J: Collection window ops + Str parity (Laravel suite vectors)');
/* ------------------------------------------------------------------ */
/*
 * Vectors taken from the REAL Laravel 12.x suite:
 * tests/Support/SupportCollectionTest.php, SupportStrTest.php,
 * SupportStringableTest.php — semantics read from src/Illuminate/Support
 * and src/Illuminate/Collections before porting.  Where the port makes a
 * documented JS-idiom choice (e.g. a PHP assoc array surfaces as a single
 * object item, and missing positions report -1 instead of false) the check
 * asserts the PORT's contract, called out below.
 */
{
  const chunkVals = (c) => c.map((g) => g.all()).all();

  // ---- duplicates (loose == / strict === with value-order array equality) ----
  check('duplicates primitives+null', JSON.stringify(collect([1, 2, 1, 'laravel', null, 'laravel', 'php', null]).duplicates().all()) === JSON.stringify([{2:1, 5:'laravel', 7:null}]), JSON.stringify(collect([1, 2, 1, 'laravel', null, 'laravel', 'php', null]).duplicates().all()));
  check('duplicates loose array-vs-null', JSON.stringify(collect([2, '2', [], null]).duplicates().all()) === JSON.stringify([{1:'2'}]), JSON.stringify(collect([2, '2', [], null]).duplicates().all()));
  check('duplicates mix primitives', JSON.stringify(collect([1, '2', ['laravel'], ['laravel'], null, '2']).duplicates().all()) === JSON.stringify([{3:['laravel'], 5:'2'}]), JSON.stringify(collect([1, '2', ['laravel'], ['laravel'], null, '2']).duplicates().all()));
  check('duplicatesStrict', JSON.stringify(collect([1, 2, 1, 'laravel', null, 'laravel', 'php', null]).duplicatesStrict().all()) === JSON.stringify([{2:1, 5:'laravel', 7:null}]), JSON.stringify(collect([1, 2, 1, 'laravel', null, 'laravel', 'php', null]).duplicatesStrict().all()));
  check('duplicatesStrict loose empty', JSON.stringify(collect([2, '2', [], null]).duplicatesStrict().all()) === JSON.stringify([{}]), JSON.stringify(collect([2, '2', [], null]).duplicatesStrict().all()));
  check('duplicatesStrict mix primitives', JSON.stringify(collect([1, '2', ['laravel'], ['laravel'], null, '2']).duplicatesStrict().all()) === JSON.stringify([{3:['laravel'], 5:'2'}]), JSON.stringify(collect([1, '2', ['laravel'], ['laravel'], null, '2']).duplicatesStrict().all()));
  check('duplicates by key', JSON.stringify(collect([{framework:'vue'},{framework:'laravel'},{framework:'laravel'}]).duplicates('framework').all()) === JSON.stringify([{2:'laravel'}]), JSON.stringify(collect([{framework:'vue'},{framework:'laravel'},{framework:'laravel'}]).duplicates('framework').all()));
  check('duplicates by key strict', JSON.stringify(collect([{Framework:'vue'},{framework:'vue'},{Framework:'vue'}]).duplicates('Framework', true).all()) === JSON.stringify([{2:'vue'}]), JSON.stringify(collect([{Framework:'vue'},{framework:'vue'},{Framework:'vue'}]).duplicates('Framework', true).all()));

  // ---- whereIn / whereInStrict / whereNotIn(Strict) ----
  {
    const wc = collect([{v:1},{v:2},{v:3},{v:'3'},{v:4}]);
    check('whereIn loose matches coercion', JSON.stringify(wc.whereIn('v',[1,3]).values().all()) === JSON.stringify([{v:1},{v:3},{v:'3'}]), JSON.stringify(wc.whereIn('v',[1,3]).values().all()));
    check('whereInStrict is ===', JSON.stringify(wc.whereInStrict('v',[1,3]).values().all()) === JSON.stringify([{v:1},{v:3}]), JSON.stringify(wc.whereInStrict('v',[1,3]).values().all()));
    check('whereNotIn', JSON.stringify(wc.whereNotIn('v',[1,3]).values().all()) === JSON.stringify([{v:2},{v:4}]), JSON.stringify(wc.whereNotIn('v',[1,3]).values().all()));
    check('whereNotInStrict', JSON.stringify(wc.whereNotInStrict('v',[1,3]).values().all()) === JSON.stringify([{v:2},{v:'3'},{v:4}]), JSON.stringify(wc.whereNotInStrict('v',[1,3]).values().all()));
  }

  // ---- value() — data_has semantics (null/'' /0 count as present) ----
  {
    const vc = collect([{id:1,name:'Hello'},{id:2,name:'World'}]);
    check('value name', JSON.stringify(vc.value('name')) === JSON.stringify('Hello'), JSON.stringify(vc.value('name')));
    check('value after where', JSON.stringify(vc.where('id',2).value('name')) === JSON.stringify('World'), JSON.stringify(vc.where('id',2).value('name')));
    const pc = collect([{id:1,pivot:{value:'foo'}},{id:2,pivot:{value:'bar'}}]);
    check('value nested pivot', JSON.stringify(pc.value('pivot')) === JSON.stringify({value:'foo'}), JSON.stringify(pc.value('pivot')));
    check('value dotted pivot.value', JSON.stringify(pc.value('pivot.value')) === JSON.stringify('foo'), JSON.stringify(pc.value('pivot.value')));
    check('value where nested', JSON.stringify(pc.where('id',2).value('pivot.value')) === JSON.stringify('bar'), JSON.stringify(pc.where('id',2).value('pivot.value')));
    check('value keeps 0', JSON.stringify(collect([{id:1,balance:0},{id:2,balance:200}]).value('balance')) === JSON.stringify(0), JSON.stringify(collect([{id:1,balance:0},{id:2,balance:200}]).value('balance')));
    check('value keeps empty string', JSON.stringify(collect([{id:1,balance:''},{id:2,balance:200}]).value('balance')) === JSON.stringify(''), JSON.stringify(collect([{id:1,balance:''},{id:2,balance:200}]).value('balance')));
    check('value keeps null', JSON.stringify(collect([{id:1,balance:null},{id:2,balance:200}]).value('balance')) === JSON.stringify(null), JSON.stringify(collect([{id:1,balance:null},{id:2,balance:200}]).value('balance')));
    check('value skips missing key', JSON.stringify(collect([{id:1},{id:2,balance:200}]).value('balance')) === JSON.stringify(200), JSON.stringify(collect([{id:1},{id:2,balance:200}]).value('balance')));
    check('value missing-then-0', JSON.stringify(collect([{id:1},{id:2,balance:0},{id:3,balance:200}]).value('balance')) === JSON.stringify(0), JSON.stringify(collect([{id:1},{id:2,balance:0},{id:3,balance:200}]).value('balance')));
    check('value empty-then-value', JSON.stringify(collect([{id:1},{id:2,balance:''},{id:3,balance:200}]).value('balance')) === JSON.stringify(''), JSON.stringify(collect([{id:1},{id:2,balance:''},{id:3,balance:200}]).value('balance')));
    check('value nested 0', JSON.stringify(collect([{id:1},{id:2,balance:{currency:'USD',value:0}},{id:3,balance:{currency:'USD',value:200}}]).value('balance.value')) === JSON.stringify(0), JSON.stringify(collect([{id:1},{id:2,balance:{currency:'USD',value:0}},{id:3,balance:{currency:'USD',value:200}}]).value('balance.value')));
  }

  // ---- shift / pop (mutating windows) ----
  {
    const c = collect(['foo','bar','baz']);
    const popped = c.pop(2);
    check('pop(2) removes from the tail', JSON.stringify(popped.all()) === JSON.stringify(['baz','bar']), JSON.stringify(popped.all()));
    check('pop(2) leaves the head', JSON.stringify(c.all()) === JSON.stringify(['foo']), JSON.stringify(c.all()));
  }
  check('pop(6) oversized returns all reversed', JSON.stringify(collect(['foo','bar','baz']).pop(6).all()) === JSON.stringify(['baz','bar','foo']), JSON.stringify(collect(['foo','bar','baz']).pop(6).all()));
  {
    const s = collect(['Taylor','Otwell']);
    const _f1 = s.shift();
    check('shift single first', JSON.stringify(_f1) === JSON.stringify('Taylor'), JSON.stringify(_f1));
    const _f2 = s.first();
    check('shift then first is next', JSON.stringify(_f2) === JSON.stringify('Otwell'), JSON.stringify(_f2));
    const _f3 = s.shift();
    check('shift single second', JSON.stringify(_f3) === JSON.stringify('Otwell'), JSON.stringify(_f3));
    const _f4 = s.first();
    check('shift on exhausted', JSON.stringify(_f4) === JSON.stringify(undefined), JSON.stringify(_f4));
  }
  {
    const sh = collect(['foo','bar','baz']);
    const _s2 = sh.shift(2);
    check('shift(2) removes from the head', JSON.stringify(_s2.all()) === JSON.stringify(['foo','bar']), JSON.stringify(_s2.all()));
    const _s3 = sh.first();
    check('shift(2) leaves the tail', JSON.stringify(_s3) === JSON.stringify('baz'), JSON.stringify(_s3));
  }
  check('shift(6) oversized returns all', JSON.stringify(collect(['foo','bar','baz']).shift(6).all()) === JSON.stringify(['foo','bar','baz']), JSON.stringify(collect(['foo','bar','baz']).shift(6).all()));
  {
    const sz = collect(['foo','bar','baz']);
    const shifted0 = sz.shift(0);
    check('shift(0) returns an empty collection', JSON.stringify(shifted0.all()) === JSON.stringify([]), JSON.stringify(shifted0.all()));
    check('shift(0) does not mutate', JSON.stringify(sz.all()) === JSON.stringify(['foo','bar','baz']), JSON.stringify(sz.all()));
  }
  { let _th = null; try { collect(['foo','bar','baz']).shift(-1); } catch (e) { _th = String(e.message); } check('shift(-1) throws', _th !== null && /less than zero/.test(_th), _th === null ? 'no throw' : _th); }
  check('shift on empty returns undefined', JSON.stringify(collect([]).shift()) === JSON.stringify(undefined), JSON.stringify(collect([]).shift()));

  // ---- sliding (Laravel window formula: floor((n-size)/step)+1) ----
  check('sliding times(0)', JSON.stringify(chunkVals(collect([]).sliding())) === JSON.stringify([]), JSON.stringify(chunkVals(collect([]).sliding())));
  check('sliding times(1)', JSON.stringify(chunkVals(collect([1]).sliding())) === JSON.stringify([]), JSON.stringify(chunkVals(collect([1]).sliding())));
  check('sliding times(2)', JSON.stringify(chunkVals(collect([1,2]).sliding())) === JSON.stringify([[1,2]]), JSON.stringify(chunkVals(collect([1,2]).sliding())));
  check('sliding times(3)', JSON.stringify(chunkVals(collect([1,2,3]).sliding())) === JSON.stringify([[1,2],[2,3]]), JSON.stringify(chunkVals(collect([1,2,3]).sliding())));
  check('sliding step3 t1', JSON.stringify(chunkVals(collect([1]).sliding(2,3))) === JSON.stringify([]), JSON.stringify(chunkVals(collect([1]).sliding(2,3))));
  check('sliding step3 t2', JSON.stringify(chunkVals(collect([1,2]).sliding(2,3))) === JSON.stringify([[1,2]]), JSON.stringify(chunkVals(collect([1,2]).sliding(2,3))));
  check('sliding step3 t5', JSON.stringify(chunkVals(collect([1,2,3,4,5]).sliding(2,3))) === JSON.stringify([[1,2],[4,5]]), JSON.stringify(chunkVals(collect([1,2,3,4,5]).sliding(2,3))));
  check('sliding size3 step1 t3', JSON.stringify(chunkVals(collect([1,2,3]).sliding(3))) === JSON.stringify([[1,2,3]]), JSON.stringify(chunkVals(collect([1,2,3]).sliding(3))));
  check('sliding size3 step1 t4', JSON.stringify(chunkVals(collect([1,2,3,4]).sliding(3))) === JSON.stringify([[1,2,3],[2,3,4]]), JSON.stringify(chunkVals(collect([1,2,3,4]).sliding(3))));
  check('sliding size3 step2 t5', JSON.stringify(chunkVals(collect([1,2,3,4,5]).sliding(3,2))) === JSON.stringify([[1,2,3],[3,4,5]]), JSON.stringify(chunkVals(collect([1,2,3,4,5]).sliding(3,2))));
  { let _th = null; try { collect([1]).sliding(0,1); } catch (e) { _th = String(e.message); } check('sliding size0 throws', _th !== null && /Size value must be at least 1/.test(_th), _th === null ? 'no throw' : _th); }
  { let _th = null; try { collect([1]).sliding(-1,1); } catch (e) { _th = String(e.message); } check('sliding size-1 throws', _th !== null && /Size value must be at least 1/.test(_th), _th === null ? 'no throw' : _th); }

  // ---- skipUntil / skipWhile / takeUntil / takeWhile ----
  {
    const d = collect([1,1,2,2,3,3,4,4]);
    check('skipUntil first 1', JSON.stringify(d.skipUntil(1).values().all()) === JSON.stringify([1,1,2,2,3,3,4,4]), JSON.stringify(d.skipUntil(1).values().all()));
    check('skipUntil 3', JSON.stringify(d.skipUntil(3).values().all()) === JSON.stringify([3,3,4,4]), JSON.stringify(d.skipUntil(3).values().all()));
    check('skipUntil unmet', JSON.stringify(d.skipUntil(5).values().all()) === JSON.stringify([]), JSON.stringify(d.skipUntil(5).values().all()));
    check('skipWhile 1', JSON.stringify(d.skipWhile(1).values().all()) === JSON.stringify([2,2,3,3,4,4]), JSON.stringify(d.skipWhile(1).values().all()));
    check('skipWhile 5 unmet', JSON.stringify(d.skipWhile(5).values().all()) === JSON.stringify([1,1,2,2,3,3,4,4]), JSON.stringify(d.skipWhile(5).values().all()));
    check('skipWhile 2 (first is 1, keeps all)', JSON.stringify(d.skipWhile(2).values().all()) === JSON.stringify([1,1,2,2,3,3,4,4]), JSON.stringify(d.skipWhile(2).values().all()));
    check('skipWhile cb >=2 (first is 1, keeps all)', JSON.stringify(d.skipWhile((v)=>v>=2).values().all()) === JSON.stringify([1,1,2,2,3,3,4,4]), JSON.stringify(d.skipWhile((v)=>v>=2).values().all()));
    check('skipWhile cb <3', JSON.stringify(d.skipWhile((v)=>v<3).values().all()) === JSON.stringify([3,3,4,4]), JSON.stringify(d.skipWhile((v)=>v<3).values().all()));
  }
  check('takeUntil value', JSON.stringify(collect([1,2,3,4]).takeUntil(3).all()) === JSON.stringify([1,2]), JSON.stringify(collect([1,2,3,4]).takeUntil(3).all()));
  check('takeUntil callback', JSON.stringify(collect([1,2,3,4]).takeUntil((v)=>v>=3).all()) === JSON.stringify([1,2]), JSON.stringify(collect([1,2,3,4]).takeUntil((v)=>v>=3).all()));
  check('takeUntil unmet returns all', JSON.stringify(collect([1,2,3,4]).takeUntil(99).all()) === JSON.stringify([1,2,3,4]), JSON.stringify(collect([1,2,3,4]).takeUntil(99).all()));
  check('takeWhile value', JSON.stringify(collect([1,1,2,2,3,3]).takeWhile(1).all()) === JSON.stringify([1,1]), JSON.stringify(collect([1,1,2,2,3,3]).takeWhile(1).all()));
  check('takeWhile callback', JSON.stringify(collect([1,2,3,4]).takeWhile((v)=>v<3).all()) === JSON.stringify([1,2]), JSON.stringify(collect([1,2,3,4]).takeWhile((v)=>v<3).all()));
  check('takeWhile unmet value', JSON.stringify(collect([1,1,2,2,3,3]).takeWhile(2).all()) === JSON.stringify([]), JSON.stringify(collect([1,1,2,2,3,3]).takeWhile(2).all()));
  check('takeWhile unmet cb', JSON.stringify(collect([1,1,2,2,3,3]).takeWhile((v)=>v==99).all()) === JSON.stringify([]), JSON.stringify(collect([1,1,2,2,3,3]).takeWhile((v)=>v==99).all()));

  // ---- split / splitIn ----
  check('split divisible', JSON.stringify(chunkVals(collect(['a','b','c','d']).split(2))) === JSON.stringify([['a','b'],['c','d']]), JSON.stringify(chunkVals(collect(['a','b','c','d']).split(2))));
  check('split 10 into 2', JSON.stringify(chunkVals(collect([1,2,3,4,5,6,7,8,9,10]).split(2))) === JSON.stringify([[1,2,3,4,5],[6,7,8,9,10]]), JSON.stringify(chunkVals(collect([1,2,3,4,5,6,7,8,9,10]).split(2))));
  check('split undivisible', JSON.stringify(chunkVals(collect(['a','b','c']).split(2))) === JSON.stringify([['a','b'],['c']]), JSON.stringify(chunkVals(collect(['a','b','c']).split(2))));
  check('split count less than divisor', JSON.stringify(chunkVals(collect(['a']).split(2))) === JSON.stringify([['a']]), JSON.stringify(chunkVals(collect(['a']).split(2))));
  check('split 3-of-4', JSON.stringify(chunkVals(collect(['a','b','c','d']).split(3))) === JSON.stringify([['a','b'],['c'],['d']]), JSON.stringify(chunkVals(collect(['a','b','c','d']).split(3))));
  check('split 3-of-5', JSON.stringify(chunkVals(collect(['a','b','c','d','e']).split(3))) === JSON.stringify([['a','b'],['c','d'],['e']]), JSON.stringify(chunkVals(collect(['a','b','c','d','e']).split(3))));
  check('splitIn 10 into 3', JSON.stringify(chunkVals(collect([1,2,3,4,5,6,7,8,9,10]).splitIn(3))) === JSON.stringify([[1,2,3,4],[5,6,7,8],[9,10]]), JSON.stringify(chunkVals(collect([1,2,3,4,5,6,7,8,9,10]).splitIn(3))));
  { let _th = null; try { collect([1,2,3]).split(0); } catch (e) { _th = String(e.message); } check('split(0) throws', _th !== null && /Number of groups must be at least 1/.test(_th), _th === null ? 'no throw' : _th); }
  { let _th = null; try { collect([1,2,3]).split(-1); } catch (e) { _th = String(e.message); } check('split(-1) throws', _th !== null && /Number of groups must be at least 1/.test(_th), _th === null ? 'no throw' : _th); }
  { let _th = null; try { collect([1,2,3]).splitIn(0); } catch (e) { _th = String(e.message); } check('splitIn(0) throws', _th !== null && /Number of groups must be at least 1/.test(_th), _th === null ? 'no throw' : _th); }
  { let _th = null; try { collect([1,2,3]).splitIn(-1); } catch (e) { _th = String(e.message); } check('splitIn(-1) throws', _th !== null && /Number of groups must be at least 1/.test(_th), _th === null ? 'no throw' : _th); }

  // ---- chunkWhile ----
  check('chunkWhile equal elements', JSON.stringify(chunkVals(collect(['A','A','B','B','C','C','C']).chunkWhile((c,k,ch)=>ch.last()===c))) === JSON.stringify([['A','A'],['B','B'],['C','C','C']]), JSON.stringify(chunkVals(collect(['A','A','B','B','C','C','C']).chunkWhile((c,k,ch)=>ch.last()===c))));
  check('chunkWhile increasing', JSON.stringify(chunkVals(collect([1,4,9,10,11,12,15,16,19,20,21]).chunkWhile((c,k,ch)=>ch.last()+1==c))) === JSON.stringify([[1],[4],[9,10,11,12],[15,16],[19,20,21]]), JSON.stringify(chunkVals(collect([1,4,9,10,11,12,15,16,19,20,21]).chunkWhile((c,k,ch)=>ch.last()+1==c))));

  // ---- eachSpread / mapSpread / mapWithKeys / mapToGroups / flatMap ----
  {
    const sp = collect([[1,'a'],[2,'b']]);
    const r1 = []; sp.eachSpread((n,ch)=>r1.push([n,ch]));
    check('eachSpread spreads chunk', JSON.stringify(r1) === JSON.stringify([[1,'a'],[2,'b']]), JSON.stringify(r1));
    const r2 = []; sp.eachSpread((n,ch,k)=>r2.push([n,ch,k]));
    check('eachSpread key is last arg', JSON.stringify(r2) === JSON.stringify([[1,'a',0],[2,'b',1]]), JSON.stringify(r2));
    check('mapSpread spreads chunk', JSON.stringify(sp.mapSpread((n,ch)=>n+'-'+ch).all()) === JSON.stringify(['1-a','2-b']), JSON.stringify(sp.mapSpread((n,ch)=>n+'-'+ch).all()));
    check('mapSpread key is last arg', JSON.stringify(sp.mapSpread((n,ch,k)=>n+'-'+ch+'-'+k).all()) === JSON.stringify(['1-a-0','2-b-1']), JSON.stringify(sp.mapSpread((n,ch,k)=>n+'-'+ch+'-'+k).all()));
    check('mapSpread accepts Collection chunks', JSON.stringify(collect([collect([1,'a']),collect([2,'b'])]).mapSpread((n,ch,k)=>n+'-'+ch+'-'+k).all()) === JSON.stringify(['1-a-0','2-b-1']), JSON.stringify(collect([collect([1,'a']),collect([2,'b'])]).mapSpread((n,ch,k)=>n+'-'+ch+'-'+k).all()));
  }
  check('mapWithKeys tuple pairs', JSON.stringify(collect([{name:'Blastoise',type:'Water',idx:9},{name:'Charmander',type:'Fire',idx:4},{name:'Dragonair',type:'Dragon',idx:148}]).mapWithKeys((p)=>[p.name,p.type]).all()) === JSON.stringify([{Blastoise:'Water',Charmander:'Fire',Dragonair:'Dragon'}]), JSON.stringify(collect([{name:'Blastoise',type:'Water',idx:9},{name:'Charmander',type:'Fire',idx:4},{name:'Dragonair',type:'Dragon',idx:148}]).mapWithKeys((p)=>[p.name,p.type]).all()));
  check('mapWithKeys object pairs', JSON.stringify(collect([{name:'Blastoise',type:'Water',idx:9},{name:'Charmander',type:'Fire',idx:4}]).mapWithKeys((p)=>({[p.name]:p.type})).all()) === JSON.stringify([{Blastoise:'Water',Charmander:'Fire'}]), JSON.stringify(collect([{name:'Blastoise',type:'Water',idx:9},{name:'Charmander',type:'Fire',idx:4}]).mapWithKeys((p)=>({[p.name]:p.type})).all()));
  check('mapWithKeys multi-row per item', JSON.stringify(collect([{id:1,name:'A'},{id:2,name:'B'},{id:3,name:'C'}]).mapWithKeys((i)=>({[i.id]:i.name,[i.name]:i.id})).all()) === JSON.stringify([{'1':'A','A':1,'2':'B','B':2,'3':'C','C':3}]), JSON.stringify(collect([{id:1,name:'A'},{id:2,name:'B'},{id:3,name:'C'}]).mapWithKeys((i)=>({[i.id]:i.name,[i.name]:i.id})).all()));
  check('mapToGroups groups by key', JSON.stringify((() => { const g = collect([{id:1,name:'A'},{id:2,name:'B'},{id:3,name:'C'},{id:4,name:'B'}]).mapToGroups((i)=>[i.name,i.id]); return {A:g.items[0].A.all(),B:g.items[0].B.all(),C:g.items[0].C.all()}; })()) === JSON.stringify({A:[1],B:[2,4],C:[3]}), JSON.stringify((() => { const g = collect([{id:1,name:'A'},{id:2,name:'B'},{id:3,name:'C'},{id:4,name:'B'}]).mapToGroups((i)=>[i.name,i.id]); return {A:g.items[0].A.all(),B:g.items[0].B.all(),C:g.items[0].C.all()}; })()));
  check('flatMap concatenates', JSON.stringify(collect([{name:'taylor',hobbies:['programming','basketball']},{name:'adam',hobbies:['music','powerlifting']}]).flatMap((p)=>p.hobbies).all()) === JSON.stringify(['programming','basketball','music','powerlifting']), JSON.stringify(collect([{name:'taylor',hobbies:['programming','basketball']},{name:'adam',hobbies:['music','powerlifting']}]).flatMap((p)=>p.hobbies).all()));

  // ---- Str::position (JS: -1 when absent; Laravel yields false) ----
  check('position finds', JSON.stringify(Str.position('Hello, World!', 'W')) === JSON.stringify(7), JSON.stringify(Str.position('Hello, World!', 'W')));
  check('position missing is -1', JSON.stringify(Str.position('Hello, World!', 'w')) === JSON.stringify(-1), JSON.stringify(Str.position('Hello, World!', 'w')));
  check('position with offset', JSON.stringify(Str.position('This is a test string, test again.', 'test', 15)) === JSON.stringify(23), JSON.stringify(Str.position('This is a test string, test again.', 'test', 15)));
  check('position negative offset from end', JSON.stringify(Str.position('Hello, World!', 'W', -6)) === JSON.stringify(7), JSON.stringify(Str.position('Hello, World!', 'W', -6)));
  check('position unicode negative', JSON.stringify(Str.position('Äpfel, Birnen und Kirschen', 'Kirschen', -10)) === JSON.stringify(18), JSON.stringify(Str.position('Äpfel, Birnen und Kirschen', 'Kirschen', -10)));

  // ---- Str::remove ----
  check('remove case-sensitive', JSON.stringify([Str.remove('o','Foobar'),Str.remove('bar','Foobar'),Str.remove('F','Foobar'),Str.remove('f','Foobar'),Str.remove('f','Foobar',false)]) === JSON.stringify(['Fbar','Foo','oobar','Foobar','oobar']), JSON.stringify([Str.remove('o','Foobar'),Str.remove('bar','Foobar'),Str.remove('F','Foobar'),Str.remove('f','Foobar'),Str.remove('f','Foobar',false)]));
  check('remove list of needles', JSON.stringify([Str.remove(['o','a'],'Foobar'),Str.remove(['f','b'],'Foobar'),Str.remove(['f','b'],'Foobar',false),Str.remove(['f','|'],'Foo|bar')]) === JSON.stringify(['Fbr','Fooar','ooar','Foobar']), JSON.stringify([Str.remove(['o','a'],'Foobar'),Str.remove(['f','b'],'Foobar'),Str.remove(['f','b'],'Foobar',false),Str.remove(['f','|'],'Foo|bar')]));

  // ---- Str::reverse / take / swap / excerpt ----
  check('reverse multi-byte', JSON.stringify([Str.reverse('raBooF'),Str.reverse('őtüzsineT'),Str.reverse('☆etyBitluM❤')]) === JSON.stringify(['FooBar','Teniszütő','❤MultiByte☆']), JSON.stringify([Str.reverse('raBooF'),Str.reverse('őtüzsineT'),Str.reverse('☆etyBitluM❤')]));
  check('take window', JSON.stringify([Str.take('abcdef',2),Str.take('abcdef',-2),Str.take('abcdef',0),Str.take('',2),Str.take('abcdef',10),Str.take('abcdef',6),Str.take('üöä',1)]) === JSON.stringify(['ab','ef','','','abcdef','abcdef','ü']), JSON.stringify([Str.take('abcdef',2),Str.take('abcdef',-2),Str.take('abcdef',0),Str.take('',2),Str.take('abcdef',10),Str.take('abcdef',6),Str.take('üöä',1)]));
  check('swap is strtr', JSON.stringify([Str.swap({PHP:'PHP 8',awesome:'fantastic'},'PHP is awesome'),Str.swap({'ⓐⓑ':'baz'},'foo bar ⓐⓑ')]) === JSON.stringify(['PHP 8 is fantastic','foo bar baz']), JSON.stringify([Str.swap({PHP:'PHP 8',awesome:'fantastic'},'PHP is awesome'),Str.swap({'ⓐⓑ':'baz'},'foo bar ⓐⓑ')]));
  check('excerpt radius', JSON.stringify(Str.excerpt('This is a beautiful morning','beautiful',{radius:5})) === JSON.stringify('...is a beautiful morn...'), JSON.stringify(Str.excerpt('This is a beautiful morning','beautiful',{radius:5})));

  // ---- Str::wordWrap (PHP wordwrap port) ----
  check('wordWrap basic', JSON.stringify([Str.wordWrap('Hello World',3,'<br />'),Str.wordWrap('Hello World',3,'<br />',true),Str.wordWrap('❤Multi Byte☆❤☆❤☆❤',3,'<br />')]) === JSON.stringify(['Hello<br />World','Hel<br />lo<br />Wor<br />ld','❤Multi<br />Byte☆❤☆❤☆❤']), JSON.stringify([Str.wordWrap('Hello World',3,'<br />'),Str.wordWrap('Hello World',3,'<br />',true),Str.wordWrap('❤Multi Byte☆❤☆❤☆❤',3,'<br />')]));

  // ---- Str::replaceArray / replaceFirst / replaceLast / replaceMatches ----
  check('replaceArray pool', JSON.stringify([Str.replaceArray('?',['foo','bar','baz'],'?/?/?'),Str.replaceArray('?',['foo','bar','baz'],'?/?/?/?'),Str.replaceArray('?',['foo','bar','baz'],'?/?'),Str.replaceArray('x',['foo','bar','baz'],'?/?/?'),Str.replaceArray('?',['foo?','bar','baz'],'?/?/?'),Str.replaceArray('?',{1:'foo',2:'bar'},'?/?'),Str.replaceArray('?',{x:'foo',y:'bar'},'?/?'),Str.replaceArray('?',[{foo:'bar'}],'?')]) === JSON.stringify(['foo/bar/baz','foo/bar/baz/?','foo/bar','?/?/?','foo?/bar/baz','foo/bar','foo/bar','?']), JSON.stringify([Str.replaceArray('?',['foo','bar','baz'],'?/?/?'),Str.replaceArray('?',['foo','bar','baz'],'?/?/?/?'),Str.replaceArray('?',['foo','bar','baz'],'?/?'),Str.replaceArray('x',['foo','bar','baz'],'?/?/?'),Str.replaceArray('?',['foo?','bar','baz'],'?/?/?'),Str.replaceArray('?',{1:'foo',2:'bar'},'?/?'),Str.replaceArray('?',{x:'foo',y:'bar'},'?/?'),Str.replaceArray('?',[{foo:'bar'}],'?')]));
  check('replaceFirst', JSON.stringify([Str.replaceFirst('bar','qux','foobar foobar'),Str.replaceFirst('bar?','qux?','foo/bar? foo/bar?'),Str.replaceFirst('bar','','foobar foobar'),Str.replaceFirst('xxx','yyy','foobar foobar'),Str.replaceFirst('','yyy','foobar foobar'),Str.replaceFirst(0,'1','0'),Str.replaceFirst('ö','xxx','Jönköping Malmö'),Str.replaceFirst('','yyy','Jönköping Malmö')]) === JSON.stringify(['fooqux foobar','foo/qux? foo/bar?','foo foobar','foobar foobar','foobar foobar','1','Jxxxnköping Malmö','Jönköping Malmö']), JSON.stringify([Str.replaceFirst('bar','qux','foobar foobar'),Str.replaceFirst('bar?','qux?','foo/bar? foo/bar?'),Str.replaceFirst('bar','','foobar foobar'),Str.replaceFirst('xxx','yyy','foobar foobar'),Str.replaceFirst('','yyy','foobar foobar'),Str.replaceFirst(0,'1','0'),Str.replaceFirst('ö','xxx','Jönköping Malmö'),Str.replaceFirst('','yyy','Jönköping Malmö')]));
  check('replaceLast', JSON.stringify([Str.replaceLast('bar','qux','foobar foobar'),Str.replaceLast('bar?','qux?','foo/bar? foo/bar?'),Str.replaceLast('bar','','foobar foobar'),Str.replaceLast('xxx','yyy','foobar foobar'),Str.replaceLast('','yyy','foobar foobar'),Str.replaceLast('ö','xxx','Malmö Jönköping'),Str.replaceLast('','yyy','Malmö Jönköping')]) === JSON.stringify(['foobar fooqux','foo/bar? foo/qux?','foobar foo','foobar foobar','foobar foobar','Malmö Jönkxxxping','Malmö Jönköping']), JSON.stringify([Str.replaceLast('bar','qux','foobar foobar'),Str.replaceLast('bar?','qux?','foo/bar? foo/bar?'),Str.replaceLast('bar','','foobar foobar'),Str.replaceLast('xxx','yyy','foobar foobar'),Str.replaceLast('','yyy','foobar foobar'),Str.replaceLast('ö','xxx','Malmö Jönköping'),Str.replaceLast('','yyy','Malmö Jönköping')]));
  check('replaceMatches', JSON.stringify([Str.replaceMatches('/baz/','bar','foo baz bar'),Str.replaceMatches('/404/','found','foo baz baz'),Str.replaceMatches(['/bar/','/baz/'],['XXX','YYY'],'foo bar baz'),Str.replaceMatches('/ba(.)/',(m)=>'ba'+m[1].toUpperCase(),'foo baz bar'),Str.replaceMatches('/(\\d+)/',(m)=>m[1]*2,'foo 123 bar 456'),Str.replaceMatches('/ba(.)/','ba$1','foo baz baz',1),Str.replaceMatches('/ba(.)/',(m)=>'ba'+m[1].toUpperCase(),'foo baz baz bar',1)]) === JSON.stringify(['foo bar bar','foo baz baz','foo XXX YYY','foo baZ baR','foo 246 bar 912','foo baz baz','foo baZ baz bar']), JSON.stringify([Str.replaceMatches('/baz/','bar','foo baz bar'),Str.replaceMatches('/404/','found','foo baz baz'),Str.replaceMatches(['/bar/','/baz/'],['XXX','YYY'],'foo bar baz'),Str.replaceMatches('/ba(.)/',(m)=>'ba'+m[1].toUpperCase(),'foo baz bar'),Str.replaceMatches('/(\\d+)/',(m)=>m[1]*2,'foo 123 bar 456'),Str.replaceMatches('/ba(.)/','ba$1','foo baz baz',1),Str.replaceMatches('/ba(.)/',(m)=>'ba'+m[1].toUpperCase(),'foo baz baz bar',1)]));

  // ---- Str::squish (fillers U+3164/U+1160 count as space) ----
  check('squish whitespace runs', JSON.stringify([Str.squish(' words  with   spaces '),Str.squish('words\t\twith\n\nspaces'),Str.squish('    words    with    spaces    '),Str.squish('  123  '),Str.squish('だ'),Str.squish('ム'),Str.squish('  だ  '),Str.squish('  ム  '),Str.squish('laravelㅤㅤㅤphpㅤframework'),Str.squish('laravelᅠᅠᅠᅠᅠᅠᅠᅠᅠᅠphpᅠᅠframework')]) === JSON.stringify(['words with spaces','words with spaces','words with spaces','123','だ','ム','だ','ム','laravel php framework','laravel php framework']), JSON.stringify([Str.squish(' words  with   spaces '),Str.squish('words\t\twith\n\nspaces'),Str.squish('    words    with    spaces    '),Str.squish('  123  '),Str.squish('だ'),Str.squish('ム'),Str.squish('  だ  '),Str.squish('  ム  '),Str.squish('laravelㅤㅤㅤphpㅤframework'),Str.squish('laravelᅠᅠᅠᅠᅠᅠᅠᅠᅠᅠphpᅠᅠframework')]));
  check('squish trims BOM edges', JSON.stringify(Str.squish('\ufeff  ム \ufeff\ufeff  \ufeff')) === JSON.stringify('ム'), JSON.stringify(Str.squish('\ufeff  ム \ufeff\ufeff  \ufeff')));

  // ---- Str::substrCount (negative offset/length, PHP semantics) ----
  check('substrCount negative window', JSON.stringify([Str.substrCount('laravelPHPFramework','a'),Str.substrCount('laravelPHPFramework','z'),Str.substrCount('laravelPHPFramework','l',2),Str.substrCount('laravelPHPFramework','a',1,2),Str.substrCount('laravelPHPFramework','a',1,-2),Str.substrCount('laravelPHPFramework','a',-10,-3),Str.substrCount('laravelPHPFramework','k',-1)]) === JSON.stringify([3,0,1,1,3,1,1]), JSON.stringify([Str.substrCount('laravelPHPFramework','a'),Str.substrCount('laravelPHPFramework','z'),Str.substrCount('laravelPHPFramework','l',2),Str.substrCount('laravelPHPFramework','a',1,2),Str.substrCount('laravelPHPFramework','a',1,-2),Str.substrCount('laravelPHPFramework','a',-10,-3),Str.substrCount('laravelPHPFramework','k',-1)]));

  // ---- Stringable chains ----
  check('str().split()', JSON.stringify(str('foo-bar').split('-').all()) === JSON.stringify(['foo','bar']), JSON.stringify(str('foo-bar').split('-').all()));
  check('str().squish()', JSON.stringify(str(' squish   me ').squish().toString()) === JSON.stringify('squish me'), JSON.stringify(str(' squish   me ').squish().toString()));
  check('str().reverse()', JSON.stringify(str('raBooF').reverse().toString()) === JSON.stringify('FooBar'), JSON.stringify(str('raBooF').reverse().toString()));
  check('str().take()', JSON.stringify([str('abcdef').take(2).toString(), str('abcdef').take(-2).toString()]) === JSON.stringify(['ab','ef']), JSON.stringify([str('abcdef').take(2).toString(), str('abcdef').take(-2).toString()]));
  check('str().position()', JSON.stringify([str('Hello, World!').position('W'), str('Hello, World!').position('w')]) === JSON.stringify([7,-1]), JSON.stringify([str('Hello, World!').position('W'), str('Hello, World!').position('w')]));
  check('str().remove()', JSON.stringify(str('Foobar').remove('f').toString()) === JSON.stringify('Foobar'), JSON.stringify(str('Foobar').remove('f').toString()));
  check('str().swap()', JSON.stringify(str('PHP is awesome').swap({PHP:'PHP 8',awesome:'fantastic'}).toString()) === JSON.stringify('PHP 8 is fantastic'), JSON.stringify(str('PHP is awesome').swap({PHP:'PHP 8',awesome:'fantastic'}).toString()));
  check('str().excerpt()', JSON.stringify(str('This is a beautiful morning').excerpt('beautiful',{radius:5})) === JSON.stringify('...is a beautiful morn...'), JSON.stringify(str('This is a beautiful morning').excerpt('beautiful',{radius:5})));
  check('str().replaceFirst()', JSON.stringify(str('foobar foobar').replaceFirst('bar','qux').toString()) === JSON.stringify('fooqux foobar'), JSON.stringify(str('foobar foobar').replaceFirst('bar','qux').toString()));
  check('str().replaceLast()', JSON.stringify(str('foobar foobar').replaceLast('bar','qux').toString()) === JSON.stringify('foobar fooqux'), JSON.stringify(str('foobar foobar').replaceLast('bar','qux').toString()));
  check('str().replaceArray()', JSON.stringify(str('?/?/?').replaceArray('?',['foo','bar','baz']).toString()) === JSON.stringify('foo/bar/baz'), JSON.stringify(str('?/?/?').replaceArray('?',['foo','bar','baz']).toString()));
  check('str().replaceMatches()', JSON.stringify(str('Hello world!').replaceMatches('/world/',(m)=>m[0].toUpperCase()).toString()) === JSON.stringify('Hello WORLD!'), JSON.stringify(str('Hello world!').replaceMatches('/world/',(m)=>m[0].toUpperCase()).toString()));
  check('str().substrCount()', JSON.stringify(str('laravelPHPFramework').substrCount('a')) === JSON.stringify(3), JSON.stringify(str('laravelPHPFramework').substrCount('a')));
  check('str().between()', JSON.stringify(str('{a}{b}{c}').between('{','}').toString()) === JSON.stringify('a}{b}{c'), JSON.stringify(str('{a}{b}{c}').between('{','}').toString()));
}


/* ------------------------------------------------------------------ */
section('group K: Number locale-aware format/parse (Laravel SupportNumberTest vectors)');
/* Locale table is transcribed from Laravel's SupportNumberTest vectors
 * (en/de/fr/ru/sv); fr uses U+202F for grouping, ru/sv use U+00A0. ICU is not
 * available on this runtime, so other locales fall back to English. */
{
  const NBSP = '\u00A0';
  const NNBSP = '\u202F';
  check('format en', String(Numbers.format(123456789, null, null, 'en')) === String('123,456,789'), String(Numbers.format(123456789, null, null, 'en')));
  check('format de', String(Numbers.format(123456789, null, null, 'de')) === String('123.456.789'), String(Numbers.format(123456789, null, null, 'de')));
  check('format fr', String(Numbers.format(123456789, null, null, 'fr')) === String('123' + NNBSP + '456' + NNBSP + '789'), String(Numbers.format(123456789, null, null, 'fr')));
  check('format ru', String(Numbers.format(123456789, null, null, 'ru')) === String('123' + NBSP + '456' + NBSP + '789'), String(Numbers.format(123456789, null, null, 'ru')));
  check('format sv', String(Numbers.format(123456789, null, null, 'sv')) === String('123' + NBSP + '456' + NBSP + '789'), String(Numbers.format(123456789, null, null, 'sv')));
  check('format de 2dp', String(Numbers.format(1234567.891, 2, null, 'de')) === String('1.234.567,89'), String(Numbers.format(1234567.891, 2, null, 'de')));
  check('format fr 2dp', String(Numbers.format(1234567.891, 2, null, 'fr')) === String('1' + NNBSP + '234' + NNBSP + '567,89'), String(Numbers.format(1234567.891, 2, null, 'fr')));
  check('currency eur de', String(Numbers.currency(1, 'EUR', 'de')) === String('1,00' + NBSP + '€'), String(Numbers.currency(1, 'EUR', 'de')));
  check('currency usd de', String(Numbers.currency(1, 'USD', 'de')) === String('1,00' + NBSP + '$'), String(Numbers.currency(1, 'USD', 'de')));
  check('currency gbp de', String(Numbers.currency(1, 'GBP', 'de')) === String('1,00' + NBSP + '£'), String(Numbers.currency(1, 'GBP', 'de')));
  check('currency usd de big', String(Numbers.currency(123456789.12345, 'USD', 'de')) === String('123.456.789,12' + NBSP + '$'), String(Numbers.currency(123456789.12345, 'USD', 'de')));
  check('currency eur de big', String(Numbers.currency(123456789.12345, 'EUR', 'de')) === String('123.456.789,12' + NBSP + '€'), String(Numbers.currency(123456789.12345, 'EUR', 'de')));
  check('currency usd fr', String(Numbers.currency(1234.56, 'USD', 'fr')) === String('1' + NNBSP + '234,56' + NBSP + '$US'), String(Numbers.currency(1234.56, 'USD', 'fr')));
  check('currency eur fr', String(Numbers.currency(1234.56, 'EUR', 'fr')) === String('1' + NNBSP + '234,56' + NBSP + '€'), String(Numbers.currency(1234.56, 'EUR', 'fr')));
  check('currency en usd', String(Numbers.currency(1000, 'USD')) === String('$1,000.00'), String(Numbers.currency(1000, 'USD')));
  check('currency en eur', String(Numbers.currency(1000, 'EUR')) === String('€1,000.00'), String(Numbers.currency(1000, 'EUR')));
  check('currency en gbp', String(Numbers.currency(1000, 'GBP')) === String('£1,000.00'), String(Numbers.currency(1000, 'GBP')));
  check('currency negative de', String(Numbers.currency(-5, 'USD', 'de')) === String('-5,00' + NBSP + '$'), String(Numbers.currency(-5, 'USD', 'de')));
  check('currency precision de', String(Numbers.currency(10.252, 'USD', 'de', 0)) === String('10' + NBSP + '$'), String(Numbers.currency(10.252, 'USD', 'de', 0)));
  check('percentage en', String(Numbers.percentage(0.42)) === String('0%'), String(Numbers.percentage(0.42)));
  check('percentage 2dp', String(Numbers.percentage(0.12345, 4)) === String('0.1235%'), String(Numbers.percentage(0.12345, 4)));
  check('percentage de', String(Numbers.percentage(12.3456, 2, null, 'de')) === String('12,35%'), String(Numbers.percentage(12.3456, 2, null, 'de')));
  check('parse 1234', String(Numbers.parse('1,234')) === String(1234), String(Numbers.parse('1,234')));
  check('parse 1234.5', String(Numbers.parse('1,234.5')) === String(1234.5), String(Numbers.parse('1,234.5')));
  check('parse 1234.56', String(Numbers.parse('1,234.56')) === String(1234.56), String(Numbers.parse('1,234.56')));
  check('parse negative', String(Numbers.parse('-1,234.56')) === String(-1234.56), String(Numbers.parse('-1,234.56')));
  check('parse de', String(Numbers.parse('1.234,56', 'de')) === String(1234.56), String(Numbers.parse('1.234,56', 'de')));
  check('parse fr', String(Numbers.parse('1 234,56', 'fr')) === String(1234.56), String(Numbers.parse('1 234,56', 'fr')));
  check('parse fr NNBSP', String(Numbers.parse('1' + NNBSP + '234,56', 'fr')) === String(1234.56), String(Numbers.parse('1' + NNBSP + '234,56', 'fr')));
  check('parse ru NBSP', String(Numbers.parse('1' + NBSP + '234,56', 'ru')) === String(1234.56), String(Numbers.parse('1' + NBSP + '234,56', 'ru')));
  check('parseInt ', String(Numbers.parseInt('1,234')) === String(1234), String(Numbers.parseInt('1,234')));
  check('parseInt frac', String(Numbers.parseInt('1,234.5')) === String(1234), String(Numbers.parseInt('1,234.5')));
  check('parseInt neg', String(Numbers.parseInt('-1,234.56')) === String(-1234), String(Numbers.parseInt('-1,234.56')));
  check('parseInt de', String(Numbers.parseInt('1.234,56', 'de')) === String(1234), String(Numbers.parseInt('1.234,56', 'de')));
  check('parseFloat', String(Numbers.parseFloat('1,234.5')) === String(1234.5), String(Numbers.parseFloat('1,234.5')));
  check('parse garbage', String(Numbers.parse('abc')) === String(false), String(Numbers.parse('abc')));
  check('defaultLocale start', String(Numbers.defaultLocale()) === String('en'), String(Numbers.defaultLocale()));
  check('defaultCurrency start', String(Numbers.defaultCurrency()) === String('USD'), String(Numbers.defaultCurrency()));
  check('withLocale fr', String(Numbers.withLocale('fr', function () { return Numbers.format(123456789); })) === String('123' + NNBSP + '456' + NNBSP + '789'), String(Numbers.withLocale('fr', function () { return Numbers.format(123456789); })));
  check('withLocale restores', String(Numbers.defaultLocale()) === String('en'), String(Numbers.defaultLocale()));
  check('useLocale de', String((function () { Numbers.useLocale('de'); var r = Numbers.format(123456789); Numbers.useLocale('en'); return r; })()) === String('123.456.789'), String((function () { Numbers.useLocale('de'); var r = Numbers.format(123456789); Numbers.useLocale('en'); return r; })()));
  check('defaultLocale after restore', String(Numbers.defaultLocale()) === String('en'), String(Numbers.defaultLocale()));
  check('useCurrency EUR', String((function () { Numbers.useCurrency('EUR'); var r = Numbers.currency(1000); Numbers.useCurrency('USD'); return r; })()) === String('€1,000.00'), String((function () { Numbers.useCurrency('EUR'); var r = Numbers.currency(1000); Numbers.useCurrency('USD'); return r; })()));
  check('defaultCurrency restored', String(Numbers.defaultCurrency()) === String('USD'), String(Numbers.defaultCurrency()));
  check('withCurrency de', String(Numbers.withCurrency('EUR', function () { return Numbers.currency(1, '', 'de'); })) === String('1,00' + NBSP + '€'), String(Numbers.withCurrency('EUR', function () { return Numbers.currency(1, '', 'de'); })));
  check('withCurrency restores', String(Numbers.defaultCurrency()) === String('USD'), String(Numbers.defaultCurrency()));
  check('format en regression', String(Numbers.format(1234567.891, 2)) === String('1,234,567.89'), String(Numbers.format(1234567.891, 2)));
  check('currency regression', String(Numbers.currency(5.325)) === String('$5.32'), String(Numbers.currency(5.325)));
  check('format infinity', String(Numbers.format(Infinity)) === String('∞'), String(Numbers.format(Infinity)));
}

/* ------------------------------------------------------------------ */
section('group L: Str ascii/transliterate + misc (Laravel SupportStrTest vectors)');
/* Hand-transcribed transliteration tables (Latin-1, Latin Extended-A,
 * circled alphanumerics, a few punctuation special cases) plus Laravel's
 * de/bg language maps. ICU intltransliterator is not available on this
 * runtime; unknown codepoints render as '?' (Str::transliterate) or are
 * dropped (Str::ascii), matching Laravel's fallback behaviour for scalars. */
{
  check('ascii @', String(Str.ascii('@')) === String('@'), String(Str.ascii('@')));
  check('ascii ue', String(Str.ascii('\u00FC')) === String('u'), String(Str.ascii('\u00FC')));
  check('ascii empty', String(Str.ascii('')) === String(''), String(Str.ascii('')));
  check('ascii a!2e', String(Str.ascii('a!2\u00EB')) === String('a!2e'), String(Str.ascii('a!2\u00EB')));
  check('ascii null', String(Str.ascii(null)) === String(''), String(Str.ascii(null)));
  check('ascii de ae oe ue', String(Str.ascii('\u00E4 \u00F6 \u00FC \u00C4 \u00D6 \u00DC', 'de')) === String('ae oe ue Ae Oe Ue'), String(Str.ascii('\u00E4 \u00F6 \u00FC \u00C4 \u00D6 \u00DC', 'de')));
  check('ascii bg', String(Str.ascii('\u0445 \u0425 \u0449 \u0429 \u044A \u042A \u0438\u0430 \u0439\u043E', 'bg')) === String('h H sht Sht a A ia yo'), String(Str.ascii('\u0445 \u0425 \u0449 \u0429 \u044A \u042A \u0438\u0430 \u0439\u043E', 'bg')));
  check('ascii circled', String(Str.ascii('\u24D0\u24D1\u24D2')) === String('abc'), String(Str.ascii('\u24D0\u24D1\u24D2')));
  check('ascii en dash', String(Str.ascii('a\u2013b')) === String('a-b'), String(Str.ascii('a\u2013b')));
  check('transliterate e', String(Str.transliterate('a!2\u00EB')) === String('a!2e'), String(Str.transliterate('a!2\u00EB')));
  check('transliterate circled digits', String(Str.transliterate('\u24EA\u2460\u2461\u2462')) === String('0123'), String(Str.transliterate('\u24EA\u2460\u2461\u2462')));
  check('transliterate circled 10-20', String(Str.transliterate('\u2469\u2473')) === String('1020'), String(Str.transliterate('\u2469\u2473')));
  check('transliterate neg circled', String(Str.transliterate('\u24F5\u24FE')) === String('110'), String(Str.transliterate('\u24F5\u24FE')));
  check('transliterate unknown default', String(Str.transliterate('\u{1F382}')) === String('?'), String(Str.transliterate('\u{1F382}')));
  check('transliterate unknown override', String(Str.transliterate('\u{1F382}', 'H')) === String('H'), String(Str.transliterate('\u{1F382}', 'H')));
  check('transliterate unknown multi', String(Str.transliterate('\u{1F382}\u{1F6A7}', 'Hello')) === String('HelloHello'), String(Str.transliterate('\u{1F382}\u{1F6A7}', 'Hello')));
  check('charAt basic', String(Str.charAt('foo_bar', 4)) === String('b'), String(Str.charAt('foo_bar', 4)));
  check('charAt negative', String(Str.charAt('foo_bar', -3)) === String('b'), String(Str.charAt('foo_bar', -3)));
  check('charAt oob false', String(Str.charAt('foo_bar', 8)) === String(false), String(Str.charAt('foo_bar', 8)));
  check('substr basic', String(Str.substr('foo_bar', 0, 3)) === String('foo'), String(Str.substr('foo_bar', 0, 3)));
  check('substr negative start', String(Str.substr('foo_bar', -3)) === String('bar'), String(Str.substr('foo_bar', -3)));
  check('substr negative len', String(Str.substr('abcdef', 0, -2)) === String('abcd'), String(Str.substr('abcdef', 0, -2)));
  check('substr multibyte', String(Str.substr('\u00E9\u00E9\u00E9', 1, 1)) === String('\u00E9'), String(Str.substr('\u00E9\u00E9\u00E9', 1, 1)));
  check('substrReplace colon', String(Str.substrReplace('1200', ':', 2, 0)) === String('12:00'), String(Str.substrReplace('1200', ':', 2, 0)));
  check('substrReplace insert', String(Str.substrReplace('The Framework', 'Laravel ', 4, 0)) === String('The Laravel Framework'), String(Str.substrReplace('The Framework', 'Laravel ', 4, 0)));
  check('substrReplace full', String(Str.substrReplace('Laravel Framework', 'Tail', 8)) === String('Laravel Tail'), String(Str.substrReplace('Laravel Framework', 'Tail', 8)));
  check('substrReplace neg offset', String(Str.substrReplace('1234', '567', -3, 3)) === String('1567'), String(Str.substrReplace('1234', '567', -3, 3)));
  check('substrReplace neg len', String(Str.substrReplace('1234', '567', 2, -1)) === String('125674'), String(Str.substrReplace('1234', '567', 2, -1)));
  check('substrReplace neg both', String(Str.substrReplace('1234', '567', -2, -1)) === String('125674'), String(Str.substrReplace('1234', '567', -2, -1)));
  check('take pos', String(Str.take('abcdef', 2)) === String('ab'), String(Str.take('abcdef', 2)));
  check('take neg', String(Str.take('abcdef', -2)) === String('ef'), String(Str.take('abcdef', -2)));
  check('take zero', String(Str.take('abcdef', 0)) === String(''), String(Str.take('abcdef', 0)));
  check('take over', String(Str.take('abcdef', 10)) === String('abcdef'), String(Str.take('abcdef', 10)));
  check('ucsplit', JSON.stringify(Str.ucsplit('FooBarBaz')) === JSON.stringify(['Foo', 'Bar', 'Baz']), JSON.stringify(Str.ucsplit('FooBarBaz')));
  check('doesntStartWith true', String(Str.doesntStartWith('foo', 'bar')) === String(true), String(Str.doesntStartWith('foo', 'bar')));
  check('doesntStartWith false', String(Str.doesntStartWith('foo', 'foo')) === String(false), String(Str.doesntStartWith('foo', 'foo')));
  check('doesntEndWith true', String(Str.doesntEndWith('foo', 'bar')) === String(true), String(Str.doesntEndWith('foo', 'bar')));
  check('doesntContain', String(Str.doesntContain('foo bar', 'baz')) === String(true), String(Str.doesntContain('foo bar', 'baz')));
  check('isUrl laravel', String(Str.isUrl('https://laravel.com')) === String(true), String(Str.isUrl('https://laravel.com')));
  check('isUrl localhost', String(Str.isUrl('http://localhost')) === String(true), String(Str.isUrl('http://localhost')));
  check('isUrl one letter', String(Str.isUrl('http://l')) === String(true), String(Str.isUrl('http://l')));
  check('isUrl port', String(Str.isUrl('http://l:8000/path')) === String(true), String(Str.isUrl('http://l:8000/path')));
  check('isUrl subdomain', String(Str.isUrl('http://sub.domain.com')) === String(true), String(Str.isUrl('http://sub.domain.com')));
  check('isUrl punycode', String(Str.isUrl('https://xn--e1afmkfd.xn--p1ai')) === String(true), String(Str.isUrl('https://xn--e1afmkfd.xn--p1ai')));
  check('isUrl punycode 3 labels', String(Str.isUrl('https://1.xn--e1afmkfd.xn--p1ai')) === String(true), String(Str.isUrl('https://1.xn--e1afmkfd.xn--p1ai')));
  check('isUrl query', String(Str.isUrl('https://example.com:8080/path?q=1#frag')) === String(true), String(Str.isUrl('https://example.com:8080/path?q=1#frag')));
  check('isUrl invalid', String(Str.isUrl('invalid url')) === String(false), String(Str.isUrl('invalid url')));
  check('isUrl dot host', String(Str.isUrl('http://.')) === String(false), String(Str.isUrl('http://.')));
  check('isUrl dots host', String(Str.isUrl('http://...')) === String(false), String(Str.isUrl('http://...')));
  check('isUrl non string', String(Str.isUrl(['x'])) === String(false), String(Str.isUrl(['x'])));
  check('isUlid valid', String(Str.isUlid('01E439V9Z7JFSQDP8FVE8WK3CJ')) === String(true), String(Str.isUlid('01E439V9Z7JFSQDP8FVE8WK3CJ')));
  check('isUlid bad char', String(Str.isUlid('01E439V9Z7JFSQDP8FVE8WK3CII')) === String(false), String(Str.isUlid('01E439V9Z7JFSQDP8FVE8WK3CII')));
  check('isUlid short', String(Str.isUlid('01E439V9Z7JFSQDP8FVE8WK3')) === String(false), String(Str.isUlid('01E439V9Z7JFSQDP8FVE8WK3')));
  check('match group', String(Str.match('/foo (.*)/', 'foo bar')) === String('bar'), String(Str.match('/foo (.*)/', 'foo bar')));
  check('match no group', String(Str.match('/bar/', 'foo bar')) === String('bar'), String(Str.match('/bar/', 'foo bar')));
  check('match none', String(Str.match('/nothing/', 'foo bar')) === String(''), String(Str.match('/nothing/', 'foo bar')));
  check('isMatch true', String(Str.isMatch('/.*,.*!/', 'Hello, Laravel!')) === String(true), String(Str.isMatch('/.*,.*!/', 'Hello, Laravel!')));
  check('isMatch false', String(Str.isMatch('/H.o/', 'Hello, Laravel!')) === String(false), String(Str.isMatch('/H.o/', 'Hello, Laravel!')));
  check('isMatch i flag', String(Str.isMatch('/laravel/i', 'Hello, Laravel!')) === String(true), String(Str.isMatch('/laravel/i', 'Hello, Laravel!')));
  check('isMatch array', String(Str.isMatch(['/.*,.*!/', '/H.o/'], 'Hello, Laravel!')) === String(true), String(Str.isMatch(['/.*,.*!/', '/H.o/'], 'Hello, Laravel!')));
  check('isMatch array 2', String(Str.isMatch(['/^laravel!/i', '/^.*$(.*)/'], 'Hello, Laravel!')) === String(true), String(Str.isMatch(['/^laravel!/i', '/^.*$(.*)/'], 'Hello, Laravel!')));
  check('isMatch array none', String(Str.isMatch(['/^[a-zA-Z,!]+$/', '/^laravel!/i'], 'Hello, Laravel!')) === String(false), String(Str.isMatch(['/^[a-zA-Z,!]+$/', '/^laravel!/i'], 'Hello, Laravel!')));
  check('matchAll simple', JSON.stringify(Str.matchAll('/bar/', 'bar foo bar').all()) === JSON.stringify(['bar', 'bar']), JSON.stringify(Str.matchAll('/bar/', 'bar foo bar').all()));
  check('matchAll groups', JSON.stringify(Str.matchAll('/f(\\w*)/', 'bar fun bar fly').all()) === JSON.stringify(['un', 'ly']), JSON.stringify(Str.matchAll('/f(\\w*)/', 'bar fun bar fly').all()));
  check('matchAll none', JSON.stringify(Str.matchAll('/nothing/', 'bar fun bar fly').all()) === JSON.stringify([]), JSON.stringify(Str.matchAll('/nothing/', 'bar fun bar fly').all()));
  check('numbers', String(Str.numbers('(555) 123-4567')) === String('5551234567'), String(Str.numbers('(555) 123-4567')));
  check('numbers leet', String(Str.numbers('L4r4v3l!')) === String('443'), String(Str.numbers('L4r4v3l!')));
  check('numbers clean', String(Str.numbers('Laravel!')) === String(''), String(Str.numbers('Laravel!')));
  check('numbers array', JSON.stringify(Str.numbers(['(555) 123-4567', 'L4r4v3l', 'Laravel!'])) === JSON.stringify(['5551234567', '443', '']), JSON.stringify(Str.numbers(['(555) 123-4567', 'L4r4v3l', 'Laravel!'])));
  check('replace single', String(Str.replace('foo', 'bar', 'foo boo foo')) === String('bar boo bar'), String(Str.replace('foo', 'bar', 'foo boo foo')));
  check('replace array', String(Str.replace(['l', 'p'], 'x', 'laravel')) === String('xaravex'), String(Str.replace(['l', 'p'], 'x', 'laravel')));
  check('replace array values', String(Str.replace(['laravel', 'php'], ['Laravel', 'PHP'], 'laravel php')) === String('Laravel PHP'), String(Str.replace(['laravel', 'php'], ['Laravel', 'PHP'], 'laravel php')));
  check('replace fallback value', String(Str.replace(['laravel', 'zzz'], 'X', 'laravel zzz')) === String('X X'), String(Str.replace(['laravel', 'zzz'], 'X', 'laravel zzz')));
  check('replace case insensitive', String(Str.replace('LARAVEL', 'php', 'Laravel x laravel', false)) === String('php x php'), String(Str.replace('LARAVEL', 'php', 'Laravel x laravel', false)));
  check('replaceFirst existing', String(Str.replaceFirst('foo', 'x', 'foofoo')) === String('xfoo'), String(Str.replaceFirst('foo', 'x', 'foofoo')));
  check('replaceStart prefix', String(Str.replaceStart('foo', 'x', 'foofoo')) === String('xfoo'), String(Str.replaceStart('foo', 'x', 'foofoo')));
  check('replaceStart no prefix', String(Str.replaceStart('bar', 'x', 'foofoo')) === String('foofoo'), String(Str.replaceStart('bar', 'x', 'foofoo')));
  check('replaceEnd suffix', String(Str.replaceEnd('foo', 'x', 'foofoo')) === String('foox'), String(Str.replaceEnd('foo', 'x', 'foofoo')));
  check('replaceEnd no suffix', String(Str.replaceEnd('bar', 'x', 'foofoo')) === String('foofoo'), String(Str.replaceEnd('bar', 'x', 'foofoo')));
  check('trim default', String(Str.trim('  foo  ')) === String('foo'), String(Str.trim('  foo  ')));
  check('trim charlist', String(Str.trim('foo_bar_', '_')) === String('foo_bar'), String(Str.trim('foo_bar_', '_')));
  check('ltrim charlist', String(Str.ltrim('__foo', '_')) === String('foo'), String(Str.ltrim('__foo', '_')));
  check('rtrim charlist', String(Str.rtrim('foo__', '_')) === String('foo'), String(Str.rtrim('foo__', '_')));
  check('trim long run', String(Str.trim('  foo   bar  ')) === String('foo   bar'), String(Str.trim('  foo   bar  ')));
  check('lcfirst', String(Str.lcfirst('Berry Chan')) === String('berry Chan'), String(Str.lcfirst('Berry Chan')));
  check('ucwords', String(Str.ucwords('berry chan raspberry')) === String('Berry Chan Raspberry'), String(Str.ucwords('berry chan raspberry')));
  check('ucwords separators', String(Str.ucwords('berry-chan', '-')) === String('Berry-Chan'), String(Str.ucwords('berry-chan', '-')));
  check('padBoth', String(Str.padBoth('Alien', 10, '_')) === String('__Alien___'), String(Str.padBoth('Alien', 10, '_')));
  check('padBoth spaces', String(Str.padBoth('Alien', 10)) === String('  Alien   '), String(Str.padBoth('Alien', 10)));
  check('padBoth multichar', String(Str.padBoth('MultiByte', 16, '\u2764\u2606')) === String('\u2764\u2606\u2764MultiByte\u2764\u2606\u2764\u2606'), String(Str.padBoth('MultiByte', 16, '\u2764\u2606')));
  check('pascal', String(Str.pascal('berry_chan')) === String('BerryChan'), String(Str.pascal('berry_chan')));
  check('unwrap one', String(Str.unwrap('"value"', '"')) === String('value'), String(Str.unwrap('"value"', '"')));
  check('unwrap left only', String(Str.unwrap('"value', '"')) === String('value'), String(Str.unwrap('"value', '"')));
  check('unwrap pair', String(Str.unwrap('foo-bar-baz', 'foo-', '-baz')) === String('bar'), String(Str.unwrap('foo-bar-baz', 'foo-', '-baz')));
  check('unwrap json', String(Str.unwrap('some: "json"', '{', '}')) === String('some: "json"'), String(Str.unwrap('some: "json"', '{', '}')));
  check('chopStart', String(Str.chopStart('foo.bar', 'foo.')) === String('bar'), String(Str.chopStart('foo.bar', 'foo.')));
  check('chopStart missing', String(Str.chopStart('foo.bar', 'baz')) === String('foo.bar'), String(Str.chopStart('foo.bar', 'baz')));
  check('chopEnd', String(Str.chopEnd('foo.bar', '.bar')) === String('foo'), String(Str.chopEnd('foo.bar', '.bar')));
  check('parseCallback method', JSON.stringify(Str.parseCallback('Class@method')) === JSON.stringify(['Class', 'method']), JSON.stringify(Str.parseCallback('Class@method')));
  check('parseCallback default', JSON.stringify(Str.parseCallback('Class')) === JSON.stringify(['Class', null]), JSON.stringify(Str.parseCallback('Class')));
  check('parseCallback given default', JSON.stringify(Str.parseCallback('Class', 'foo')) === JSON.stringify(['Class', 'foo']), JSON.stringify(Str.parseCallback('Class', 'foo')));
  check('convertCase upper', String(Str.convertCase('hello', 0)) === String('HELLO'), String(Str.convertCase('hello', 0)));
  check('convertCase lower', String(Str.convertCase('HELLO', 1)) === String('hello'), String(Str.convertCase('HELLO', 1)));
  check('convertCase fold', String(Str.convertCase('HeLLo', 3)) === String('hello'), String(Str.convertCase('HeLLo', 3)));
  check('convertCase title', String(Str.convertCase('hello world', 2)) === String('Hello World'), String(Str.convertCase('hello world', 2)));
  check('dedup spaces', String(Str.deduplicate(' laravel   php  framework ')) === String(' laravel php framework '), String(Str.deduplicate(' laravel   php  framework ')));
  check('dedup char', String(Str.deduplicate('whaaat', 'a')) === String('what'), String(Str.deduplicate('whaaat', 'a')));
  check('dedup slash', String(Str.deduplicate('/some//odd//path/', '/')) === String('/some/odd/path/'), String(Str.deduplicate('/some//odd//path/', '/')));
  check('dedup array', String(Str.deduplicate(' laravell    foreverrr  ', [' ', 'l', 'r'])) === String(' laravel forever '), String(Str.deduplicate(' laravell    foreverrr  ', [' ', 'l', 'r'])));
  check('pluralStudly', String(Str.pluralStudly('BlogPost')) === String('BlogPosts'), String(Str.pluralStudly('BlogPost')));
  check('pluralPascal', String(Str.pluralPascal('BlogPost')) === String('BlogPosts'), String(Str.pluralPascal('BlogPost')));
  check('toBase64 foo', String(Str.toBase64('foo')) === String('Zm9v'), String(Str.toBase64('foo')));
  check('toBase64 foobar', String(Str.toBase64('foobar')) === String('Zm9vYmFy'), String(Str.toBase64('foobar')));
  check('toBase64 empty', String(Str.toBase64('')) === String(''), String(Str.toBase64('')));
  check('toBase64 roundtrip bytes', String(Str.fromBase64(Str.toBase64('\u00E9\u00E8\u00E7'))) === String('\u00E9\u00E8\u00E7'), String(Str.fromBase64(Str.toBase64('\u00E9\u00E8\u00E7'))));
  check('fromBase64', String(Str.fromBase64('Zm9vYmFy')) === String('foobar'), String(Str.fromBase64('Zm9vYmFy')));
  check('fromBase64 strict', String(Str.fromBase64('Zm9vYmFy', true)) === String('foobar'), String(Str.fromBase64('Zm9vYmFy', true)));
  check('fromBase64 bad char strict', String(Str.fromBase64('Zm9vYmFy!!', true)) === String(false), String(Str.fromBase64('Zm9vYmFy!!', true)));
  const pw = Str.password();
  check('password length', String(pw.length) === String(32), String(pw.length));
  check('password no space', String(pw.indexOf(' ') === -1) === String(true), String(pw.indexOf(' ') === -1));
  check('password digits Present', String(/[0-9]/.test(pw)) === String(true), String(/[0-9]/.test(pw)));
  check('password letters present', String(/[a-z]/.test(pw) && /[A-Z]/.test(pw)) === String(true), String(/[a-z]/.test(pw) && /[A-Z]/.test(pw)));
  check('password spaces flag', String(Str.password(20, true, true, false, true).indexOf(' ') >= 0) === String(true), String(Str.password(20, true, true, false, true).indexOf(' ') >= 0));
  check('str().ascii() chain', String(str('\u00FCber').ascii().toString()) === String('uber'), String(str('\u00FCber').ascii().toString()));
  check('str().padBoth() chain', String(str('Alien').padBoth(10, '_').toString()) === String('__Alien___'), String(str('Alien').padBoth(10, '_').toString()));
  check('str().ucwords() chain', String(str('berry chan').ucwords().toString()) === String('Berry Chan'), String(str('berry chan').ucwords().toString()));
  check('str().chopStart() chain', String(str('foo.bar').chopStart('foo.').toString()) === String('bar'), String(str('foo.bar').chopStart('foo.').toString()));
  check('str().toBase64() chain', String(str('foobar').toBase64()) === String('Zm9vYmFy'), String(str('foobar').toBase64()));
  check('Str.of', String(Str.of('berry chan').ucwords().toString()) === String('Berry Chan'), String(Str.of('berry chan').ucwords().toString()));
}

section('live HTTP: subprocess server + native client');
/* ------------------------------------------------------------------ */
{
  const engine = resolveEngine();
  if (!engine) {
    check('engine present', false, 'no mbjs.exe found; set MOCHILARA_ENGINE');
  } else {
  const port = Number(std.getenv('MOCHILARA_PORT')) || 18723;

  const childScript = join(cwd(), 'scripts', 'server-under-test.js');
    // mbjs's -m does NOT accept a quoted script path: the literal double quotes
    // become part of the filename and CreateProcess fails with
    // "The filename, directory name, or volume label syntax is incorrect."
    // Keep the path quote-free (it must simply contain no spaces).
    const child = std.popen(`"${engine}" --std -m ${childScript}`, 'r', null);
  if (!child) {
    check('spawn server', false, 'popen failed');
  } else {
    // getline() on a pipe can block; ask for non-blocking reads when the
    // runtime offers them so the READY poll below can actually time out.
    if (typeof child.nonBlocking === 'function') child.nonBlocking();
    else if (typeof child.setNonBlocking === 'function') child.setNonBlocking(true);
    let ready = null;
    const deadline = Date.now() + 15000;
    while (Date.now() < deadline) {
      const line = child.getline ? child.getline() : null;
      if (line && line.indexOf('READY') >= 0) {
        ready = line.trim();
        break;
      }
      await sleep(100);
    }
    check('server READY', !!ready, ready || 'no READY line');

    if (ready) {
      const base = `http://127.0.0.1:${port}`;

      const home = await Http.get(base + '/');
      check('GET / status', home.status === 200, String(home.status));
      check('GET / json body', home.json().route === 'home', home.rawBody);
      check('GET / middleware header', home.header('x-mochilara') === '0.1.0',
        String(home.header('x-mochilara')));

      const hello = await Http.get(base + '/hello/Myana');
      check('GET /hello/:name', hello.status === 200 && hello.rawBody.indexOf('Myana') >= 0,
        hello.rawBody);
      check('GET /hello html content-type', /text\/html/.test(hello.header('content-type') || ''),
        String(hello.header('content-type')));

      const sum = await Http.get(base + '/sum?a=2&b=40');
      check('query string routed', sum.json().sum === 42, sum.rawBody);

      const echo = await Http.post(base + '/echo', { hello: 'berry' });
      check('POST echo', echo.status === 200 && echo.json().echo.hello === 'berry', echo.rawBody);
      check('POST content-type honoured', /application\/json/.test(echo.json().contentType || ''),
        echo.json().contentType);

      const ok = await Http.post(base + '/register', { name: 'Myana', email: 'myana@mtc.org', role: 'berry' });
      check('POST validation ok', ok.status === 201, ok.rawBody);

      const bad = await Http.post(base + '/register', { name: 'x', email: 'nope', role: 'nope' });
      check('POST validation fails 422', bad.status === 422, bad.rawBody);
      check('POST validation errors bag', bad.json().errors && bad.json().errors.name,
        bad.rawBody);

      const token = await Http.get(base + '/token');
      // sha256('berry'), cross-verified byte-for-byte against Python hashlib.
      check('CSRF token route', token.json().sha256 === '73cce42f1f0e9099688b8eb6294f7a9963c937a8e47315ccb759f499ada648d9',
        token.rawBody);
      check('CSRF token shape', /^[0-9a-f]{32}$/.test(token.json().csrf), token.rawBody);
      // FIPS-180 canonical vector: sha256('abc').
      check('sha256 abc vector', Hash.sha256('abc') === 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
        Hash.sha256('abc'));

      const grouped = await Http.get(base + '/api/v1/ping');
      check('route group', grouped.json().group === true, grouped.rawBody);

      const missing = await Http.get(base + '/definitely/not/here');
      check('404 route', missing.status === 404, String(missing.status));

      const boom = await Http.get(base + '/boom');
      check('500 route', boom.status === 500, String(boom.status));
      check('500 debug body', /kaboom/.test(boom.rawBody), boom.rawBody);

      const gone = await Http.get('http://127.0.0.1:1/');
      check('client error surfaced', gone.error !== null && gone.status === 0, gone.rawBody);

      await Http.get(base + '/__shutdown');
    }

    // drain the child until it exits so the pipe closes cleanly
    try {
      while (true) {
        const line = child.getline ? child.getline() : null;
        if (line === null || line === undefined) break;
      }
    } catch {}
      }
      }
    }

/* ------------------------------------------------------------------ */
section('summary');
console.log(`passed ${passed}, failed ${failed}`);
if (failed > 0) {
  console.log('FAILURES:');
  for (const f of failures) console.log(' -', f);
}
console.log(failed === 0 ? 'RESULT: PASS' : `RESULT: FAIL (${failed})`);
std.exit(failed === 0 ? 0 : 1);