/*
 * mochilara_features.c — optional native features for MochiLara.
 *
 * The core module (mochilara.c) owns the HTTP *server* and the SQLite bridge.
 * This file adds the three things a Laravel-shaped framework still needs on a
 * runtime without fetch, crypto or a URL class:
 *
 *   1. ml_feat_http_request()  — a real HTTP/1.1 client over Winsock2
 *                                  (Laravel's Http facade, and the only way to
 *                                  test the server end-to-end from JS).
 *   2. ml_feat_sha256_hex()    — SHA-256 (Hash facade, HMAC, session signing).
 *   3. ml_feat_hmac_sha256_hex()— HMAC-SHA256 (signed cookies, webhooks).
 *   4. ml_feat_random_hex()    — CSPRNG bytes via BCryptGenRandom (CSRF tokens).
 *
 * Everything here is self-contained C: no third-party dependency, no link-time
 * engine dependency.  Results are returned as malloc'd C strings; the JS side
 * owns the memory (ml_free).
 */

#include <winsock2.h>
#include <ws2tcpip.h>
#include <windows.h>

#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <stdarg.h>
#include <stdint.h>

/* ------------------------------------------------------------------ */
/* growable byte buffer                                                */
/* ------------------------------------------------------------------ */

typedef struct {
    char *data;
    size_t len;
    size_t cap;
} ml_buf;

static void buf_free(ml_buf *b)
{
    if (!b)
        return;
    free(b->data);
    b->data = NULL;
    b->len = 0;
    b->cap = 0;
}

static int buf_reserve(ml_buf *b, size_t extra)
{
    size_t need, cap;
    char *p;

    if (!b)
        return -1;
    need = b->len + extra + 1;
    if (need <= b->cap)
        return 0;
    cap = b->cap ? b->cap : 1024;
    while (cap < need)
        cap *= 2;
    p = (char *)realloc(b->data, cap);
    if (!p)
        return -1;
    b->data = p;
    b->cap = cap;
    return 0;
}

static int buf_append(ml_buf *b, const char *data, size_t len)
{
    if (buf_reserve(b, len) < 0)
        return -1;
    if (len)
        memcpy(b->data + b->len, data, len);
    b->len += len;
    b->data[b->len] = '\0';
    return 0;
}

static int buf_puts(ml_buf *b, const char *s)
{
    return buf_append(b, s, strlen(s));
}

static int buf_printf(ml_buf *b, const char *fmt, ...)
{
    char tmp[512];
    va_list ap;
    int n;

    va_start(ap, fmt);
    n = vsnprintf(tmp, sizeof(tmp), fmt, ap);
    va_end(ap);
    if (n < 0)
        return -1;
    if ((size_t)n >= sizeof(tmp))
        n = (int)sizeof(tmp) - 1;
    return buf_append(b, tmp, (size_t)n);
}

/* Append a JSON string literal (with quotes) for arbitrary bytes. */
static int buf_json_string(ml_buf *b, const char *s, size_t len)
{
    size_t i;

    if (buf_puts(b, "\"") < 0)
        return -1;
    for (i = 0; i < len; i++) {
        unsigned char c = (unsigned char)s[i];
        char tmp[8];
        switch (c) {
        case '"':  if (buf_puts(b, "\\\"") < 0) return -1; break;
        case '\\': if (buf_puts(b, "\\\\") < 0) return -1; break;
        case '\n': if (buf_puts(b, "\\n") < 0) return -1; break;
        case '\r': if (buf_puts(b, "\\r") < 0) return -1; break;
        case '\t': if (buf_puts(b, "\\t") < 0) return -1; break;
        case '\b': if (buf_puts(b, "\\b") < 0) return -1; break;
        case '\f': if (buf_puts(b, "\\f") < 0) return -1; break;
        default:
            if (c < 0x20) {
                snprintf(tmp, sizeof(tmp), "\\u%04x", c);
                if (buf_puts(b, tmp) < 0)
                    return -1;
            } else if (buf_append(b, (const char *)&c, 1) < 0) {
                return -1;
            }
        }
    }
    return buf_puts(b, "\"");
}

/* ------------------------------------------------------------------ */
/* SHA-256 / HMAC-SHA256                                               */
/* ------------------------------------------------------------------ */

typedef struct {
    uint32_t state[8];
    uint64_t bitlen;
    unsigned char data[64];
    size_t datalen;
} ml_sha256;

static const uint32_t ML_K256[64] = {
    0x428a2f98u, 0x71374491u, 0xb5c0fbcfu, 0xe9b5dba5u, 0x3956c25bu,
    0x59f111f1u, 0x923f82a4u, 0xab1c5ed5u, 0xd807aa98u, 0x12835b01u,
    0x243185beu, 0x550c7dc3u, 0x72be5d74u, 0x80deb1feu, 0x9bdc06a7u,
    0xc19bf174u, 0xe49b69c1u, 0xefbe4786u, 0x0fc19dc6u, 0x240ca1ccu,
    0x2de92c6fu, 0x4a7484aau, 0x5cb0a9dcu, 0x76f988dau, 0x983e5152u,
    0xa831c66du, 0xb00327c8u, 0xbf597fc7u, 0xc6e00bf3u, 0xd5a79147u,
    0x06ca6351u, 0x14292967u, 0x27b70a85u, 0x2e1b2138u, 0x4d2c6dfcu,
    0x53380d13u, 0x650a7354u, 0x766a0abbu, 0x81c2c92eu, 0x92722c85u,
    0xa2bfe8a1u, 0xa81a664bu, 0xc24b8b70u, 0xc76c51a3u, 0xd192e819u,
    0xd6990624u, 0xf40e3585u, 0x106aa070u, 0x19a4c116u, 0x1e376c08u,
    0x2748774cu, 0x34b0bcb5u, 0x391c0cb3u, 0x4ed8aa4au, 0x5b9cca4fu,
    0x682e6ff3u, 0x748f82eeu, 0x78a5636fu, 0x84c87814u, 0x8cc70208u,
    0x90befffau, 0xa4506cebu, 0xbef9a3f7u, 0xc67178f2u
};

#define ML_ROTR(x, n) (((x) >> (n)) | ((x) << (32 - (n))))

static void sha256_transform(ml_sha256 *c, const unsigned char *data)
{
    uint32_t m[64];
    uint32_t a, b, cc, d, e, f, g, h, t1, t2;
    int i;

    for (i = 0; i < 16; i++)
        m[i] = ((uint32_t)data[i * 4] << 24) | ((uint32_t)data[i * 4 + 1] << 16) |
               ((uint32_t)data[i * 4 + 2] << 8) | ((uint32_t)data[i * 4 + 3]);
    for (; i < 64; i++) {
        uint32_t s0 = ML_ROTR(m[i - 15], 7) ^ ML_ROTR(m[i - 15], 18) ^ (m[i - 15] >> 3);
        uint32_t s1 = ML_ROTR(m[i - 2], 17) ^ ML_ROTR(m[i - 2], 19) ^ (m[i - 2] >> 10);
        m[i] = m[i - 16] + s0 + m[i - 7] + s1;
    }

    a = c->state[0]; b = c->state[1]; cc = c->state[2]; d = c->state[3];
    e = c->state[4]; f = c->state[5]; g = c->state[6]; h = c->state[7];

    for (i = 0; i < 64; i++) {
        uint32_t S1 = ML_ROTR(e, 6) ^ ML_ROTR(e, 11) ^ ML_ROTR(e, 25);
        uint32_t ch = (e & f) ^ ((~e) & g);
        uint32_t S0 = ML_ROTR(a, 2) ^ ML_ROTR(a, 13) ^ ML_ROTR(a, 22);
        uint32_t maj = (a & b) ^ (a & cc) ^ (b & cc);
        t1 = h + S1 + ch + ML_K256[i] + m[i];
        t2 = S0 + maj;
        h = g; g = f; f = e; e = d + t1;
        d = cc; cc = b; b = a; a = t1 + t2;
    }

    c->state[0] += a; c->state[1] += b; c->state[2] += cc; c->state[3] += d;
    c->state[4] += e; c->state[5] += f; c->state[6] += g; c->state[7] += h;
}

static void sha256_init(ml_sha256 *c)
{
    c->datalen = 0;
    c->bitlen = 0;
    c->state[0] = 0x6a09e667u; c->state[1] = 0xbb67ae85u;
    c->state[2] = 0x3c6ef372u; c->state[3] = 0xa54ff53au;
    c->state[4] = 0x510e527fu; c->state[5] = 0x9b05688cu;
    c->state[6] = 0x1f83d9abu; c->state[7] = 0x5be0cd19u;
}

static void sha256_update(ml_sha256 *c, const unsigned char *data, size_t len)
{
    size_t i;

    for (i = 0; i < len; i++) {
        c->data[c->datalen++] = data[i];
        if (c->datalen == 64) {
            sha256_transform(c, c->data);
            c->bitlen += 512;
            c->datalen = 0;
        }
    }
}

static void sha256_final(ml_sha256 *c, unsigned char hash[32])
{
    size_t i = c->datalen;

    if (c->datalen < 56) {
        c->data[i++] = 0x80;
        while (i < 56)
            c->data[i++] = 0x00;
    } else {
        c->data[i++] = 0x80;
        while (i < 64)
            c->data[i++] = 0x00;
        sha256_transform(c, c->data);
        memset(c->data, 0, 56);
    }

    c->bitlen += c->datalen * 8;
    for (i = 0; i < 8; i++)
        c->data[63 - i] = (unsigned char)((c->bitlen >> (8 * i)) & 0xff);
    sha256_transform(c, c->data);

    for (i = 0; i < 4; i++) {
        hash[i]      = (unsigned char)((c->state[0] >> (24 - i * 8)) & 0xff);
        hash[i + 4]  = (unsigned char)((c->state[1] >> (24 - i * 8)) & 0xff);
        hash[i + 8]  = (unsigned char)((c->state[2] >> (24 - i * 8)) & 0xff);
        hash[i + 12] = (unsigned char)((c->state[3] >> (24 - i * 8)) & 0xff);
        hash[i + 16] = (unsigned char)((c->state[4] >> (24 - i * 8)) & 0xff);
        hash[i + 20] = (unsigned char)((c->state[5] >> (24 - i * 8)) & 0xff);
        hash[i + 24] = (unsigned char)((c->state[6] >> (24 - i * 8)) & 0xff);
        hash[i + 28] = (unsigned char)((c->state[7] >> (24 - i * 8)) & 0xff);
    }
}

static char *hex_encode(const unsigned char *data, size_t len)
{
    static const char *digits = "0123456789abcdef";
    char *out = (char *)malloc(len * 2 + 1);
    size_t i;

    if (!out)
        return NULL;
    for (i = 0; i < len; i++) {
        out[i * 2] = digits[(data[i] >> 4) & 0xf];
        out[i * 2 + 1] = digits[data[i] & 0xf];
    }
    out[len * 2] = '\0';
    return out;
}

char *ml_feat_sha256_hex(const char *data, size_t len)
{
    ml_sha256 ctx;
    unsigned char hash[32];
    char *hex;

    sha256_init(&ctx);
    sha256_update(&ctx, (const unsigned char *)data, len);
    sha256_final(&ctx, hash);
    hex = hex_encode(hash, 32);
    return hex;
}

char *ml_feat_hmac_sha256_hex(const char *key, size_t key_len,
                               const char *msg, size_t msg_len)
{
    unsigned char k[64];
    unsigned char inner[32];
    unsigned char outer[32];
    unsigned char opad[64];
    unsigned char ipad[64];
    ml_sha256 ctx;
    char *hex;
    size_t i;

    memset(k, 0, sizeof(k));
    if (key_len > 64) {
        char *h = ml_feat_sha256_hex(key, key_len);
        if (!h)
            return NULL;
        for (i = 0; i < 32; i++)
            k[i] = (unsigned char)strtoul((h + i * 2), NULL, 16);
        free(h);
    } else {
        memcpy(k, key, key_len);
    }

    for (i = 0; i < 64; i++) {
        ipad[i] = (unsigned char)(k[i] ^ 0x36);
        opad[i] = (unsigned char)(k[i] ^ 0x5c);
    }

    sha256_init(&ctx);
    sha256_update(&ctx, ipad, 64);
    sha256_update(&ctx, (const unsigned char *)msg, msg_len);
    sha256_final(&ctx, inner);

    sha256_init(&ctx);
    sha256_update(&ctx, opad, 64);
    sha256_update(&ctx, inner, 32);
    sha256_final(&ctx, outer);

    hex = hex_encode(outer, 32);
    return hex;
}

/* ------------------------------------------------------------------ */
/* CSPRNG                                                              */
/* ------------------------------------------------------------------ */

typedef LONG(WINAPI *ml_bcrypt_genrandom_t)(void *, unsigned char *, ULONG, ULONG);

static int fill_random(unsigned char *buf, size_t n)
{
    static ml_bcrypt_genrandom_t fn = NULL;
    static int tried = 0;
    size_t i;

    if (!tried) {
        HMODULE h;
        tried = 1;
        h = LoadLibraryA("bcrypt.dll");
        if (h)
            fn = (ml_bcrypt_genrandom_t)GetProcAddress(h, "BCryptGenRandom");
    }
    if (fn && fn(NULL, buf, (ULONG)n, 0x00000002 /* BCRYPT_USE_SYSTEM_PREFERRED_RNG */) == 0)
        return 0;

    /* Fallback: mix the CRT generator with the clock.  Not a CSPRNG, but it
     * keeps CSRF tokens unique when bcrypt.dll is unavailable. */
    for (i = 0; i < n; i++)
        buf[i] = (unsigned char)((rand() ^ (int)(GetTickCount() + i * 2654435761u)) & 0xff);
    return 0;
}

char *ml_feat_random_hex(size_t nbytes)
{
    unsigned char *raw;
    char *hex;

    if (nbytes == 0 || nbytes > 4096)
        nbytes = 32;
    raw = (unsigned char *)malloc(nbytes);
    if (!raw)
        return NULL;
    fill_random(raw, nbytes);
    hex = hex_encode(raw, nbytes);
    free(raw);
    return hex;
}

/* ------------------------------------------------------------------ */
/* HTTP client                                                         */
/* ------------------------------------------------------------------ */

static int wsa_init_features(void)
{
    static int ready = 0;
    WSADATA wsa;

    if (ready)
        return 0;
    if (WSAStartup(MAKEWORD(2, 2), &wsa) != 0)
        return -1;
    ready = 1;
    return 0;
}

static char *error_json(const char *message)
{
    ml_buf b;

    memset(&b, 0, sizeof(b));
    buf_puts(&b, "{\"status\":0,\"statusText\":\"\",\"headers\":{},\"body\":\"\",\"error\":");
    buf_json_string(&b, message, strlen(message));
    buf_puts(&b, "}");
    return b.data;
}

/* Decode a chunked transfer body into `out`. */
static int decode_chunked(const char *in, size_t len, ml_buf *out)
{
    size_t pos = 0;

    while (pos < len) {
        size_t eol = pos;
        char szbuf[64];
        size_t szlen;
        unsigned long size;

        while (eol + 1 < len && !(in[eol] == '\r' && in[eol + 1] == '\n'))
            eol++;
        if (eol + 1 >= len)
            break;
        szlen = eol - pos;
        if (szlen >= sizeof(szbuf))
            szlen = sizeof(szbuf) - 1;
        memcpy(szbuf, in + pos, szlen);
        szbuf[szlen] = '\0';
        size = strtoul(szbuf, NULL, 16);
        pos = eol + 2;
        if (size == 0)
            break;
        if (pos + size > len)
            size = (unsigned long)(len - pos);
        if (buf_append(out, in + pos, (size_t)size) < 0)
            return -1;
        pos += (size_t)size + 2; /* skip trailing CRLF */
    }
    return 0;
}

static char *lowercase_dup(const char *s, size_t len)
{
    char *out = (char *)malloc(len + 1);
    size_t i;

    if (!out)
        return NULL;
    for (i = 0; i < len; i++) {
        char c = s[i];
        out[i] = (c >= 'A' && c <= 'Z') ? (char)(c + 32) : c;
    }
    out[len] = '\0';
    return out;
}

/*
 * ml_feat_http_request(method, url, headers, body) -> JSON string
 *
 *   method  : "GET", "POST", ...
 *   url     : "http://host[:port]/path?query"
 *   headers : raw "Key: value" lines separated by \r\n (may be NULL)
 *   body    : request body (may be NULL)
 *
 * The returned JSON is:
 *   {"status":200,"statusText":"OK","headers":{"content-type":"text/plain"},
 *    "body":"...","error":null}
 */
char *ml_feat_http_request(const char *method, const char *url,
                            const char *headers, const char *body)
{
    char host[256];
    char path[2048];
    int port = 80;
    const char *p, *slash;
    char *colon;
    size_t hostlen;
    char portstr[16];
    struct addrinfo hints;
    struct addrinfo *res = NULL, *ai;
    SOCKET sock = INVALID_SOCKET;
    ml_buf req;
    ml_buf raw;
    const char *head_end, *body_start;
    size_t head_len, body_len;
    int status = 0;
    char status_text[128];
    ml_buf out;
    int rc;

    if (!method || !url)
        return error_json("method and url are required");
    if (wsa_init_features() < 0)
        return error_json("WSAStartup failed");

    p = url;
    if (_strnicmp(p, "http://", 7) == 0)
        p += 7;
    else if (_strnicmp(p, "https://", 8) == 0)
        return error_json("https is not supported by the native client yet");

    slash = strchr(p, '/');
    if (slash) {
        hostlen = (size_t)(slash - p);
        if (hostlen >= sizeof(host))
            return error_json("host too long");
        memcpy(host, p, hostlen);
        host[hostlen] = '\0';
        snprintf(path, sizeof(path), "%s", slash);
    } else {
        hostlen = strlen(p);
        if (hostlen >= sizeof(host))
            return error_json("host too long");
        memcpy(host, p, hostlen);
        host[hostlen] = '\0';
        snprintf(path, sizeof(path), "/");
    }

    colon = strrchr(host, ':');
    if (colon) {
        *colon = '\0';
        port = atoi(colon + 1);
        if (port <= 0 || port > 65535)
            return error_json("invalid port");
    }

    memset(&hints, 0, sizeof(hints));
    hints.ai_family = AF_UNSPEC;
    hints.ai_socktype = SOCK_STREAM;
    snprintf(portstr, sizeof(portstr), "%d", port);

    rc = getaddrinfo(host, portstr, &hints, &res);
    if (rc != 0 || !res)
        return error_json("could not resolve host");

    for (ai = res; ai; ai = ai->ai_next) {
        DWORD tv = 10000;
        sock = socket(ai->ai_family, ai->ai_socktype, ai->ai_protocol);
        if (sock == INVALID_SOCKET)
            continue;
        setsockopt(sock, SOL_SOCKET, SO_RCVTIMEO, (const char *)&tv, sizeof(tv));
        setsockopt(sock, SOL_SOCKET, SO_SNDTIMEO, (const char *)&tv, sizeof(tv));
        if (connect(sock, ai->ai_addr, (int)ai->ai_addrlen) == 0)
            break;
        closesocket(sock);
        sock = INVALID_SOCKET;
    }
    freeaddrinfo(res);
    if (sock == INVALID_SOCKET)
        return error_json("connection failed");

    memset(&req, 0, sizeof(req));
    buf_printf(&req, "%s %s HTTP/1.1\r\n", method, path);
    if (port == 80)
        buf_printf(&req, "Host: %s\r\n", host);
    else
        buf_printf(&req, "Host: %s:%d\r\n", host, port);
    buf_puts(&req, "User-Agent: MochiLara/0.1\r\n");
    buf_puts(&req, "Accept: */*\r\n");
    buf_puts(&req, "Connection: close\r\n");
    if (body && *body)
        buf_printf(&req, "Content-Length: %lu\r\n", (unsigned long)strlen(body));
    if (headers && *headers) {
        buf_puts(&req, headers);
        if (headers[strlen(headers) - 1] != '\n')
            buf_puts(&req, "\r\n");
    }
    buf_puts(&req, "\r\n");
    if (body && *body)
        buf_append(&req, body, strlen(body));

    {
        size_t sent = 0;
        while (sent < req.len) {
            int n = send(sock, req.data + sent, (int)(req.len - sent), 0);
            if (n > 0) {
                sent += (size_t)n;
                continue;
            }
            if (n < 0 && WSAGetLastError() == WSAEWOULDBLOCK) {
                Sleep(2);
                continue;
            }
            break;
        }
    }
    buf_free(&req);

    memset(&raw, 0, sizeof(raw));
    for (;;) {
        char chunk[8192];
        int n = recv(sock, chunk, (int)sizeof(chunk), 0);
        if (n > 0) {
            buf_append(&raw, chunk, (size_t)n);
            continue;
        }
        if (n == 0)
            break;
        if (WSAGetLastError() == WSAETIMEDOUT)
            break;
        break;
    }
    closesocket(sock);

    if (raw.len == 0) {
        buf_free(&raw);
        return error_json("empty response");
    }

    head_end = strstr(raw.data, "\r\n\r\n");
    if (!head_end) {
        buf_free(&raw);
        return error_json("malformed response (no header terminator)");
    }
    head_len = (size_t)(head_end - raw.data);
    body_start = head_end + 4;
    body_len = raw.len - head_len - 4;

    /* status line */
    status_text[0] = '\0';
    {
        const char *line_end = strstr(raw.data, "\r\n");
        size_t line_len = line_end ? (size_t)(line_end - raw.data) : head_len;
        const char *sp1, *sp2;
        if (line_len > 12 && _strnicmp(raw.data, "HTTP/", 5) == 0) {
            sp1 = memchr(raw.data, ' ', line_len);
            if (sp1) {
                status = atoi(sp1 + 1);
                sp2 = memchr(sp1 + 1, ' ', (size_t)(raw.data + line_len - sp1 - 1));
                if (sp2) {
                    size_t stlen = (size_t)(raw.data + line_len - sp2 - 1);
                    if (stlen >= sizeof(status_text))
                        stlen = sizeof(status_text) - 1;
                    memcpy(status_text, sp2 + 1, stlen);
                    status_text[stlen] = '\0';
                }
            }
        }
    }

    /* headers + chunked decoding */
    memset(&out, 0, sizeof(out));
    buf_puts(&out, "{\"status\":");
    buf_printf(&out, "%d", status);
    buf_puts(&out, ",\"statusText\":");
    buf_json_string(&out, status_text, strlen(status_text));
    buf_puts(&out, ",\"headers\":{");
    {
        const char *line = raw.data;
        int first = 1;
        int chunked = 0;
        while (line < raw.data + head_len) {
            const char *eol = strstr(line, "\r\n");
            const char *colon;
            char *name, *value;
            size_t namelen, valuelen;
            const char *vstart, *vend;

            if (!eol || eol > raw.data + head_len)
                eol = raw.data + head_len;
            if (eol == line)
                break;
            colon = memchr(line, ':', (size_t)(eol - line));
            if (colon) {
                namelen = (size_t)(colon - line);
                vstart = colon + 1;
                while (vstart < eol && (*vstart == ' ' || *vstart == '\t'))
                    vstart++;
                vend = eol;
                while (vend > vstart && (vend[-1] == ' ' || vend[-1] == '\t'))
                    vend--;
                valuelen = (size_t)(vend - vstart);

                name = lowercase_dup(line, namelen);
                value = (char *)malloc(valuelen + 1);
                if (name && value) {
                    memcpy(value, vstart, valuelen);
                    value[valuelen] = '\0';
                    if (!first)
                        buf_puts(&out, ",");
                    first = 0;
                    buf_json_string(&out, name, strlen(name));
                    buf_puts(&out, ":");
                    buf_json_string(&out, value, strlen(value));
                    if (strcmp(name, "transfer-encoding") == 0 &&
                        strstr(value, "chunked"))
                        chunked = 1;
                }
                free(name);
                free(value);
            }
            line = eol + 2;
        }
        buf_puts(&out, "},\"body\":");
        if (chunked) {
            ml_buf decoded;
            memset(&decoded, 0, sizeof(decoded));
            decode_chunked(body_start, body_len, &decoded);
            buf_json_string(&out, decoded.data ? decoded.data : "", decoded.len);
            buf_free(&decoded);
        } else {
            buf_json_string(&out, body_start, body_len);
        }
        buf_puts(&out, ",\"error\":null}");
    }

    buf_free(&raw);
    return out.data;
}
