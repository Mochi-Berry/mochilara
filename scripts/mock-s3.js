/**
 * MochiLara integration server — a tiny S3-compatible mock.
 *
 * Booted by scripts/test-framework.js as a separate process (std.popen) so the
 * S3 driver under test exercises a real socket instead of a stubbed client.
 * It speaks the parts of the S3 REST API the driver uses:
 *
 *   PUT /<bucket>/<key>          put an object (or copy with x-amz-copy-source)
 *   GET /<bucket>/<key>[?acl]    read an object (or its ACL)
 *   HEAD /<bucket>/<key>         content-length + last-modified
 *   DELETE /<bucket>/<key>       remove an object
 *   GET /?list-type=2[&...]      ListObjectsV2 XML (paginated)
 *   GET /__last                  the last request, for header assertions
 *   GET /__shutdown              stop the process
 *
 * The credentials are the public AWS documentation examples; the mock also
 * recomputes the SigV4 signature with mochilara itself so a wrongly-built
 * request fails here instead of looking "close enough".
 */
import { createApplication } from '../node_modules/mochilara/src/index.js';
import { sigv4Sign } from '../node_modules/mochilara/src/storage-s3.js';
import { sleep } from '../node_modules/mochilara/src/native.js';

const PORT = Number(globalThis.__MOCHILARA_PORT) || 18724;
const BUCKET = 'test-bucket';
const KEY_ID = 'AKIAIOSFODNN7EXAMPLE';
const SECRET = 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY';

/** key -> { body, acl, modified } */
const objects = new Map();
let last = null;

function decodeKey(key) {
  const s = String(key || '');
  return s.replace(/%([0-9a-fA-F]{2})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
}

function xmlEscape(text) {
  return String(text === undefined || text === null ? '' : text)
    .replace(/&/g, '&')
    .replace(/</g, '<')
    .replace(/>/g, '>')
    .replace(/"/g, '"');
}

function errorResponse(res, status, code, message) {
  res.status(status);
  res.setHeader('Content-Type', 'application/xml');
  res.send(`<?xml version="1.0" encoding="UTF-8"?><Error><Code>${code}</Code><Message>${xmlEscape(message)}</Message></Error>`);
}

/** Rebuild the SigV4 signature from what the wire actually delivered. */
function signatureOf(req) {
  const auth = String(req.header('authorization') || '');
  const m = /^AWS4-HMAC-SHA256 Credential=([^/]+)\/(\d{8})\/([^/]+)\/([^/]+)\/aws4_request,\s*SignedHeaders=([^,]+),\s*Signature=([0-9a-f]{64})$/.exec(auth);
  if (!m) return { shape: false, matches: false };
  const names = m[5].split(';');
  const headers = {};
  for (const name of names) {
    // a header may arrive twice (the client sets Host and the native client
    // adds its own); the first value is what the server would canonicalise.
    const raw = String(req.header(name) || '');
    headers[name] = raw.indexOf(', ') >= 0 ? raw.split(', ')[0] : raw;
  }
  const payload = req.body && req.body._raw !== undefined ? req.body._raw : '';
  const signed = sigv4Sign({
    method: req.method,
    path: req.path,
    query: req.query,
    headers,
    payload,
    region: m[3],
    service: m[4],
    keyId: m[1],
    secret: SECRET,
    amzDate: String(req.header('x-amz-date') || ''),
    payloadHash: String(req.header('x-amz-content-sha256') || ''),
  });
  return { shape: true, matches: signed.signature === m[6], signed: signed.signature, expected: m[6] };
}

const PREFIX = '/' + BUCKET + '/';

const app = createApplication({ debug: false });

// Catch-all route: the router understands a trailing '*' segment, so one
// route covers every path the S3 API can be asked for.
app.any('/*', (req, res) => {
  if (req.path === '/__last') { res.json(last || {}); return; }
  if (req.path === '/__shutdown') { res.json({ bye: true }); app.stop(); return; }

  const checked = ['host', 'authorization', 'x-amz-date', 'x-amz-content-sha256', 'x-amz-acl', 'x-amz-copy-source'];
  const headerLog = {};
  for (const name of checked) {
    const value = req.header(name);
    headerLog[name] = value === undefined ? null : value;
  }
  const signature = signatureOf(req);
  last = {
    method: req.method,
    path: req.path,
    query: req.query,
    headers: headerLog,
    signatureShape: signature.shape,
    signatureMatches: signature.matches,
  };

  if (req.path !== '/' && req.path !== '/' + BUCKET && req.path.indexOf(PREFIX) !== 0) {
    errorResponse(res, 404, 'NoSuchKey', 'no such key');
    return;
  }
  const key = req.path === '/' || req.path === '/' + BUCKET ? '' : decodeKey(req.path.slice(PREFIX.length));

  if (req.method === 'GET' && !key) {
    // ---- ListObjectsV2 ----
    const prefix = req.query.prefix === undefined ? '' : String(req.query.prefix);
    const delimiter = req.query.delimiter === undefined ? '' : String(req.query.delimiter);
    const token = req.query['continuation-token'] === undefined ? null : String(req.query['continuation-token']);
    const all = [];
    for (const name of objects.keys()) if (name.indexOf(prefix) === 0) all.push(name);
    all.sort();
    let start = 0;
    if (token) {
      const at = all.indexOf(token);
      start = at >= 0 ? at : all.length;
    }
    const page = all.slice(start, start + 1000);
    const rest = all.slice(start + 1000);
    const contents = [];
    for (const name of page) {
      if (delimiter) {
        const rest2 = name.slice(prefix.length);
        if (rest2.indexOf(delimiter) >= 0) continue;
      }
      const obj = objects.get(name);
      contents.push(
        `<Contents><Key>${xmlEscape(name)}</Key><Size>${obj.body.length}</Size>` +
        `<LastModified>${obj.modified}</LastModified><StorageClass>STANDARD</StorageClass></Contents>`
      );
    }
    const commonPrefixes = [];
    if (delimiter) {
      const seen = {};
      for (const name of page) {
        const rest2 = name.slice(prefix.length);
        const at = rest2.indexOf(delimiter);
        if (at >= 0) {
          const dir = prefix + rest2.slice(0, at + 1);
          if (!seen[dir]) { seen[dir] = true; commonPrefixes.push(`<CommonPrefixes><Prefix>${xmlEscape(dir)}</Prefix></CommonPrefixes>`); }
        }
      }
    }
    const truncated = rest.length > 0;
    res.status(200);
    res.setHeader('Content-Type', 'application/xml');
    res.send(
      `<?xml version="1.0" encoding="UTF-8"?><ListBucketResult>` +
      `<Name>${BUCKET}</Name><Prefix>${xmlEscape(prefix)}</Prefix>` +
      (delimiter ? `<Delimiter>${xmlEscape(delimiter)}</Delimiter>` : '') +
      `<MaxKeys>1000</MaxKeys><IsTruncated>${truncated}</IsTruncated>` +
      (truncated ? `<NextContinuationToken>${xmlEscape(rest[0])}</NextContinuationToken>` : '') +
      contents.join('') + commonPrefixes.join('') + '</ListBucketResult>'
    );
    return;
  }

  if (req.method === 'HEAD') {
    const obj = objects.get(key);
    if (!obj) { errorResponse(res, 404, 'NoSuchKey', 'no such key'); return; }
    res.status(200);
    res.setHeader('Content-Length', String(obj.body.length));
    res.setHeader('Last-Modified', obj.modified);
    res.setHeader('x-amz-acl', obj.acl);
    res.send('');
    return;
  }

  if (req.method === 'GET') {
    const obj = objects.get(key);
    if (!obj) { errorResponse(res, 404, 'NoSuchKey', 'no such key'); return; }
    if (req.query.acl !== undefined) {
      // ACL view: public-read when the object is public
      const grant = obj.acl === 'public-read'
        ? '<Grant><Grantee xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:type="Group"><URI>http://acs.amazonaws.com/groups/global/AllUsers</URI></Grantee><Permission>FULL_CONTROL</Permission></Grant>'
        : '';
      res.status(200);
      res.setHeader('Content-Type', 'application/xml');
      res.send('<?xml version="1.0" encoding="UTF-8"?><AccessControlPolicy><Owner><ID>mock</ID></Owner><AccessControlList>' +
        '<Grant><Grantee xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:type="CanonicalUser"><ID>mock</ID></Grantee><Permission>FULL_CONTROL</Permission></Grant>' +
        grant + '</AccessControlList></AccessControlPolicy>');
      return;
    }
    res.status(200);
    res.setHeader('Content-Length', String(obj.body.length));
    res.setHeader('Last-Modified', obj.modified);
    res.send(obj.body);
    return;
  }

  if (req.method === 'PUT') {
    const copySource = req.header('x-amz-copy-source');
    if (copySource) {
      const sourceKey = decodeKey(String(copySource).slice(PREFIX.length));
      const source = objects.get(sourceKey);
      if (!source) { errorResponse(res, 404, 'NoSuchKey', 'no such source'); return; }
      objects.set(key, { body: source.body, acl: source.acl, modified: 'Thu, 01 Jan 2026 00:00:00 GMT' });
      res.status(200);
      res.send('<?xml version="1.0"?><CopyObjectResult><LastModified>Thu, 01 Jan 2026 00:00:00 GMT</LastModified></CopyObjectResult>');
      return;
    }
    const acl = String(req.header('x-amz-acl') || 'private');
    if (req.query.acl !== undefined) {
      const obj = objects.get(key);
      if (!obj) { errorResponse(res, 404, 'NoSuchKey', 'no such key'); return; }
      obj.acl = acl;
      res.status(200);
      res.send('');
      return;
    }
    const payload = req.body && req.body._raw !== undefined ? req.body._raw : '';
    objects.set(key, { body: payload, acl, modified: 'Thu, 01 Jan 2026 00:00:00 GMT' });
    res.status(200);
    res.send('');
    return;
  }

  if (req.method === 'DELETE') {
    if (!objects.has(key)) { errorResponse(res, 404, 'NoSuchKey', 'no such key'); return; }
    objects.delete(key);
    res.status(204);
    res.send('');
    return;
  }

  res.status(405);
  res.send('<?xml version="1.0"?><Error><Code>MethodNotAllowed</Code><Message>method not allowed</Message></Error>');
});

await app.listen(PORT);
console.log(`READY ${PORT}`);

for (;;) {
  await sleep(50);
  if (app.server && app.server.listening === false) break;
}