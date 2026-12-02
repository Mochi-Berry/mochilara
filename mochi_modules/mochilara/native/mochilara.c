/*
 * mochilara.c — native core for MochiLara (MochiBerry x Laravel-shape web stack)
 *
 * One small C plugin does the two things MochiBerry's JS layer cannot:
 *   1. HTTP/TCP over Winsock2 (a real socket loop, non-blocking, safe partial
 *      reads/writes).
 *   2. SQLite access via a dynamically loaded SQLite3 DLL (so MochiLara can be
 *      installed without a link-time engine dependency).
 *
 * The JS side of the framework lives in node_modules/mochilara and drives this
 * module by pointer-like double handles.  It is deliberately single-threaded:
 * the engine's JSContext and atom table are single-owner, and cooperative
 * `setTimeout`/poll loops are the supported concurrency model.
 */

#include <winsock2.h>
#include <ws2tcpip.h>
#include <windows.h>
#include "mbjs_runtime.h"
#include "mochilara_features.h"

#include <stdio.h>
#include <stdlib.h>
#include <string.h>

static MBJSRuntime rt;

/* ------------------------------------------------------------------ */
/* Socket helpers                                                      */
/* ------------------------------------------------------------------ */

static int get_fd(MBJSValueConst v, SOCKET *out)
{
    double d = 0;
    if (!rt.ready)
        return -1;
    if (rt.ToFloat64(NULL, &d, v) < 0)
        return -1;
    *out = (SOCKET)(intptr_t)d;
    return 0;
}

static MBJSValue fd_to_js(MBJSContext *ctx, SOCKET s)
{
    return MBJS_NewFloat64(ctx, (double)(intptr_t)s);
}

static int wsa_init(void)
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

static MBJSValue ml_httpServer(MBJSContext *ctx, MBJSValueConst this_val,
                               int argc, MBJSValueConst *argv)
{
    SOCKET s;
    int port;
    double d = 0;
    struct sockaddr_in addr;
    u_long nb = 1;

    (void)this_val;
    if (argc < 1)
        return MBJS_NewInt32(ctx, -1);
    if (rt.ToFloat64(ctx, &d, argv[0]) < 0)
        return MBJS_NewInt32(ctx, -1);
    port = (int)d;
    if (port <= 0 || port > 65535 || wsa_init() < 0)
        return MBJS_NewInt32(ctx, -1);

    s = socket(AF_INET, SOCK_STREAM, IPPROTO_TCP);
    if (s == INVALID_SOCKET)
        return MBJS_NewInt32(ctx, -1);

    memset(&addr, 0, sizeof(addr));
    addr.sin_family = AF_INET;
    addr.sin_addr.s_addr = htonl(INADDR_ANY);
    addr.sin_port = htons((u_short)port);

    if (bind(s, (struct sockaddr *)&addr, sizeof(addr)) == SOCKET_ERROR ||
        listen(s, 64) == SOCKET_ERROR) {
        closesocket(s);
        return MBJS_NewInt32(ctx, -1);
    }
    ioctlsocket(s, FIONBIO, &nb);
    return fd_to_js(ctx, s);
}

static MBJSValue ml_httpAccept(MBJSContext *ctx, MBJSValueConst this_val,
                               int argc, MBJSValueConst *argv)
{
    SOCKET srv, conn;

    (void)this_val;
    if (argc < 1 || get_fd(argv[0], &srv) < 0)
        return MBJS_NewInt32(ctx, -1);
    conn = accept(srv, NULL, NULL);
    if (conn == INVALID_SOCKET)
        return MBJS_NewInt32(ctx, -1);
    return fd_to_js(ctx, conn);
}

/* httpRead(fd, max) -> string, or -2 when the non-blocking socket has no data */
static MBJSValue ml_httpRead(MBJSContext *ctx, MBJSValueConst this_val,
                             int argc, MBJSValueConst *argv)
{
    SOCKET s;
    int cap = 8192;
    char *buf;
    int n;

    (void)this_val;
    if (argc < 1 || get_fd(argv[0], &s) < 0)
        return MBJS_UNDEFINED;
    if (argc >= 2) {
        double d = 0;
        if (rt.ToFloat64(ctx, &d, argv[1]) == 0 && d > 1)
            cap = (int)d;
    }
    if (cap < 1 || cap > 1024 * 1024)
        cap = 8192;

    buf = (char *)malloc((size_t)cap + 1);
    if (!buf)
        return MBJS_UNDEFINED;
    n = recv(s, buf, cap, 0);
    if (n == 0) {
        free(buf);
        return MBJS_UNDEFINED;
    }
    if (n < 0) {
        int err = WSAGetLastError();
        free(buf);
        if (err == WSAEWOULDBLOCK)
            return MBJS_NewInt32(ctx, -2);
        return MBJS_UNDEFINED;
    }
    {
        MBJSValue v = rt.NewStringLen(ctx, buf, (size_t)n);
        free(buf);
        return v;
    }
}

/* httpWrite(fd, str) -> bytes sent, or -1 on hard error */
static MBJSValue ml_httpWrite(MBJSContext *ctx, MBJSValueConst this_val,
                              int argc, MBJSValueConst *argv)
{
    SOCKET s;
    const char *data;
    size_t len, sent = 0;
    int rc, waited = 0;

    (void)this_val;
    if (argc < 2 || get_fd(argv[0], &s) < 0)
        return MBJS_NewInt32(ctx, -1);
    data = rt.ToCStringLen(ctx, &len, argv[1]);
    if (!data)
        return MBJS_NewInt32(ctx, -1);

    while (sent < len) {
        rc = send(s, data + sent, (int)(len - sent), 0);
        if (rc > 0) {
            sent += (size_t)rc;
            continue;
        }
        if (WSAGetLastError() != WSAEWOULDBLOCK) {
            rt.FreeCString(ctx, data);
            return MBJS_NewInt32(ctx, (int)sent);
        }
        Sleep(1);
        if (++waited > 2000) {
            rt.FreeCString(ctx, data);
            return MBJS_NewInt32(ctx, (int)sent);
        }
    }
    rt.FreeCString(ctx, data);
    return MBJS_NewFloat64(ctx, (double)sent);
}

static MBJSValue ml_httpClose(MBJSContext *ctx, MBJSValueConst this_val,
                              int argc, MBJSValueConst *argv)
{
    SOCKET s;
    (void)ctx;
    (void)this_val;
    if (argc >= 1 && get_fd(argv[0], &s) == 0) {
        /* flush queued data with SD_SEND before closesocket; a plain
         * closesocket can send RST and drop the response tail on Windows. */
        shutdown(s, SD_SEND);
        closesocket(s);
    }
    return MBJS_UNDEFINED;
}

/* ------------------------------------------------------------------ */
/* SQLite bridge (dynamic DLL, no link-time dependency)                */
/* ------------------------------------------------------------------ */

typedef struct sqlite3 sqlite3;
typedef struct sqlite3_stmt sqlite3_stmt;

typedef const char *(*sq_version_t)(void);
typedef int (*sq_open_t)(const char *, sqlite3 **);
typedef int (*sq_exec_t)(sqlite3 *, const char *,
                         int (*)(void *, int, char **, char **), void *,
                         char **);
typedef int (*sq_prepare_t)(sqlite3 *, const char *, int, sqlite3_stmt **,
                            const char **);
typedef int (*sq_step_t)(sqlite3_stmt *);
typedef int (*sq_col_count_t)(sqlite3_stmt *);
typedef const char *(*sq_col_name_t)(sqlite3_stmt *, int);
typedef const unsigned char *(*sq_col_text_t)(sqlite3_stmt *, int);
typedef int (*sq_col_int_t)(sqlite3_stmt *, int);
typedef long long (*sq_col_int64_t)(sqlite3_stmt *, int);
typedef double (*sq_col_double_t)(sqlite3_stmt *, int);
typedef int (*sq_col_type_t)(sqlite3_stmt *, int);
typedef int (*sq_finalize_t)(sqlite3_stmt *);
typedef int (*sq_close_t)(sqlite3 *);
typedef const char *(*sq_errmsg_t)(sqlite3 *);
typedef void (*sq_free_t)(void *);
typedef int (*sq_init_t)(void);
typedef int (*sq_bind_text_t)(sqlite3_stmt *, int, const char *, int,
                              void (*)(void *));
typedef int (*sq_bind_int_t)(sqlite3_stmt *, int, int);
typedef int (*sq_bind_int64_t)(sqlite3_stmt *, int, long long);
typedef int (*sq_bind_double_t)(sqlite3_stmt *, int, double);
typedef int (*sq_bind_null_t)(sqlite3_stmt *, int);
typedef int (*sq_reset_t)(sqlite3_stmt *);
typedef int (*sq_clear_bindings_t)(sqlite3_stmt *);
typedef int (*sq_bind_parameter_count_t)(sqlite3_stmt *);
typedef long long (*sq_last_insert_rowid_t)(sqlite3 *);
typedef int (*sq_changes_t)(sqlite3 *);

static sq_version_t         sq_version;
static sq_open_t            sq_open;
static sq_exec_t            sq_exec;
static sq_prepare_t         sq_prepare;
static sq_step_t            sq_step;
static sq_col_count_t       sq_col_count;
static sq_col_name_t        sq_col_name;
static sq_col_text_t        sq_col_text;
static sq_col_int_t         sq_col_int;
static sq_col_int64_t       sq_col_int64;
static sq_col_double_t      sq_col_double;
static sq_col_type_t        sq_col_type;
static sq_finalize_t        sq_finalize;
static sq_close_t           sq_close;
static sq_errmsg_t          sq_errmsg;
static sq_free_t            sq_free;
static sq_init_t            sq_initialize;
static sq_bind_text_t       sq_bind_text;
static sq_bind_int_t        sq_bind_int;
static sq_bind_int64_t      sq_bind_int64;
static sq_bind_double_t     sq_bind_double;
static sq_bind_null_t       sq_bind_null;
static sq_reset_t           sq_reset;
static sq_clear_bindings_t  sq_clear_bindings;
static sq_bind_parameter_count_t sq_bind_parameter_count;
static sq_last_insert_rowid_t sq_last_insert_rowid;
static sq_changes_t         sq_changes;

static int sq_load(void)
{
#ifdef _WIN32
    static const char *const cands[] = {
        "sqlite3.dll",
        "C:/Python314/DLLs/sqlite3.dll",
        "C:/Python313/DLLs/sqlite3.dll",
        "C:/Python312/DLLs/sqlite3.dll",
        "C:/Windows/System32/sqlite3.dll",
        NULL,
    };
    HMODULE h = NULL;
    int i;
    for (i = 0; cands[i]; i++) {
        h = LoadLibraryA(cands[i]);
        if (h)
            break;
    }
    if (!h)
        return -1;
#define SQ_SYM(field, name) do {                                        \
        FARPROC p__ = GetProcAddress(h, (name));                        \
        if (!p__) return -1;                                            \
        memcpy(&(field), &p__, sizeof(p__));                            \
    } while (0)
#else
    void *h = dlopen("libsqlite3.so", RTLD_NOW | RTLD_GLOBAL);
    if (!h)
        return -1;
#define SQ_SYM(field, name) do {                                        \
        void *p__ = dlsym(h, (name));                                   \
        if (!p__) return -1;                                            \
        memcpy(&(field), &p__, sizeof(p__));                            \
    } while (0)
#endif

    SQ_SYM(sq_version, "sqlite3_libversion");
    SQ_SYM(sq_open, "sqlite3_open");
    SQ_SYM(sq_exec, "sqlite3_exec");
    SQ_SYM(sq_prepare, "sqlite3_prepare_v2");
    SQ_SYM(sq_step, "sqlite3_step");
    SQ_SYM(sq_col_count, "sqlite3_column_count");
    SQ_SYM(sq_col_name, "sqlite3_column_name");
    SQ_SYM(sq_col_text, "sqlite3_column_text");
    SQ_SYM(sq_col_int, "sqlite3_column_int");
    SQ_SYM(sq_col_int64, "sqlite3_column_int64");
    SQ_SYM(sq_col_double, "sqlite3_column_double");
    SQ_SYM(sq_col_type, "sqlite3_column_type");
    SQ_SYM(sq_finalize, "sqlite3_finalize");
    SQ_SYM(sq_close, "sqlite3_close");
    SQ_SYM(sq_errmsg, "sqlite3_errmsg");
    SQ_SYM(sq_free, "sqlite3_free");
    SQ_SYM(sq_initialize, "sqlite3_initialize");
    SQ_SYM(sq_bind_text, "sqlite3_bind_text");
    SQ_SYM(sq_bind_int, "sqlite3_bind_int");
    SQ_SYM(sq_bind_int64, "sqlite3_bind_int64");
    SQ_SYM(sq_bind_double, "sqlite3_bind_double");
    SQ_SYM(sq_bind_null, "sqlite3_bind_null");
    SQ_SYM(sq_reset, "sqlite3_reset");
    SQ_SYM(sq_clear_bindings, "sqlite3_clear_bindings");
    SQ_SYM(sq_bind_parameter_count, "sqlite3_bind_parameter_count");
    SQ_SYM(sq_last_insert_rowid, "sqlite3_last_insert_rowid");
    SQ_SYM(sq_changes, "sqlite3_changes");
#undef SQ_SYM

    if (sq_initialize() != 0)
        return -1;
    return 0;
}

static int ensure_sqlite(void)
{
    static int loaded = -1;
    if (loaded == -1)
        loaded = sq_load();
    return loaded;
}

static int js_to_ptr(MBJSContext *ctx, MBJSValueConst v, void **out)
{
    double d = 0;
    if (!rt.ready)
        return -1;
    if (rt.ToFloat64(ctx, &d, v) < 0 || d <= 0)
        return -1;
    *out = (void *)(uintptr_t)d;
    return 0;
}

static MBJSValue ptr_to_js(MBJSContext *ctx, void *p)
{
    return MBJS_NewFloat64(ctx, (double)(uintptr_t)p);
}

static MBJSValue ml_dbVersion(MBJSContext *ctx, MBJSValueConst this_val,
                              int argc, MBJSValueConst *argv)
{
    (void)this_val; (void)argc; (void)argv;
    if (ensure_sqlite() != 0)
        return MBJS_UNDEFINED;
    return rt.NewStringLen(ctx, sq_version(), strlen(sq_version()));
}

static MBJSValue ml_dbOpen(MBJSContext *ctx, MBJSValueConst this_val,
                           int argc, MBJSValueConst *argv)
{
    const char *path;
    sqlite3 *db = NULL;
    (void)this_val;
    if (argc < 1 || ensure_sqlite() != 0)
        return MBJS_NewInt32(ctx, -1);
    path = rt.ToCStringLen(ctx, NULL, argv[0]);
    if (!path)
        return MBJS_NewInt32(ctx, -1);
    if (sq_open(path, &db) != 0 || !db) {
        rt.FreeCString(ctx, path);
        return MBJS_NewInt32(ctx, -1);
    }
    rt.FreeCString(ctx, path);
    return ptr_to_js(ctx, db);
}

static MBJSValue ml_dbExec(MBJSContext *ctx, MBJSValueConst this_val,
                           int argc, MBJSValueConst *argv)
{
    void *db = NULL;
    const char *sql;
    char *err = NULL;
    int rc;
    (void)this_val;
    if (argc < 2 || ensure_sqlite() != 0 ||
        js_to_ptr(ctx, argv[0], &db) < 0)
        return MBJS_NewInt32(ctx, -1);
    sql = rt.ToCStringLen(ctx, NULL, argv[1]);
    if (!sql)
        return MBJS_NewInt32(ctx, -1);
    rc = sq_exec((sqlite3 *)db, sql, NULL, NULL, &err);
    if (err) {
        rt.ThrowTypeError(ctx, "sqlite: %s", err);
        sq_free(err);
        rt.FreeCString(ctx, sql);
        return MBJS_EXCEPTION;
    }
    rt.FreeCString(ctx, sql);
    return MBJS_NewInt32(ctx, rc);
}

static MBJSValue ml_dbPrepare(MBJSContext *ctx, MBJSValueConst this_val,
                              int argc, MBJSValueConst *argv)
{
    void *db = NULL;
    const char *sql;
    sqlite3_stmt *st = NULL;
    (void)this_val;
    if (argc < 2 || ensure_sqlite() != 0 ||
        js_to_ptr(ctx, argv[0], &db) < 0)
        return MBJS_NewInt32(ctx, -1);
    sql = rt.ToCStringLen(ctx, NULL, argv[1]);
    if (!sql)
        return MBJS_NewInt32(ctx, -1);
    if (sq_prepare((sqlite3 *)db, sql, (int)strlen(sql) + 1, &st, NULL) != 0) {
        rt.ThrowTypeError(ctx, "sqlite prepare: %s", sq_errmsg((sqlite3 *)db));
        rt.FreeCString(ctx, sql);
        return MBJS_EXCEPTION;
    }
    rt.FreeCString(ctx, sql);
    return ptr_to_js(ctx, st);
}

/* SQLite's SQLITE_TRANSIENT is a cast of a destructor pointer.  The pointer
 * is never called, so the bound string is copied. */
#ifndef SQLITE_TRANSIENT
#define SQLITE_TRANSIENT ((void (*)(void *))-1)
#endif

static MBJSValue ml_dbBindText(MBJSContext *ctx, MBJSValueConst this_val,
                               int argc, MBJSValueConst *argv)
{
    void *st = NULL;
    const char *value;
    size_t len;
    double d = 0;
    int idx, rc;
    (void)this_val;
    if (argc < 3 || ensure_sqlite() != 0 ||
        js_to_ptr(ctx, argv[0], &st) < 0 ||
        rt.ToFloat64(ctx, &d, argv[1]) < 0)
        return MBJS_NewInt32(ctx, -1);
    idx = (int)d;
    value = rt.ToCStringLen(ctx, &len, argv[2]);
    if (!value)
        return MBJS_NewInt32(ctx, -1);
    rc = sq_bind_text((sqlite3_stmt *)st, idx, value, (int)len,
                      SQLITE_TRANSIENT);
    rt.FreeCString(ctx, value);
    return MBJS_NewInt32(ctx, rc);
}

static MBJSValue ml_dbBindInt(MBJSContext *ctx, MBJSValueConst this_val,
                              int argc, MBJSValueConst *argv)
{
    void *st = NULL;
    double value = 0, idx = 0;
    (void)this_val;
    if (argc < 3 || ensure_sqlite() != 0 ||
        js_to_ptr(ctx, argv[0], &st) < 0 ||
        rt.ToFloat64(ctx, &idx, argv[1]) < 0 ||
        rt.ToFloat64(ctx, &value, argv[2]) < 0)
        return MBJS_NewInt32(ctx, -1);
    return MBJS_NewInt32(ctx, sq_bind_int((sqlite3_stmt *)st, (int)idx,
                                          (int)value));
}

static MBJSValue ml_dbBindInt64(MBJSContext *ctx, MBJSValueConst this_val,
                                int argc, MBJSValueConst *argv)
{
    void *st = NULL;
    double idx = 0;
    int64_t value = 0;
    (void)this_val;
    if (argc < 3 || ensure_sqlite() != 0 ||
        js_to_ptr(ctx, argv[0], &st) < 0 ||
        rt.ToFloat64(ctx, &idx, argv[1]) < 0 ||
        rt.ToBigInt64(ctx, &value, argv[2]) < 0)
        return MBJS_NewInt32(ctx, -1);
    return MBJS_NewInt32(ctx, sq_bind_int64((sqlite3_stmt *)st, (int)idx,
                                            value));
}

static MBJSValue ml_dbBindDouble(MBJSContext *ctx, MBJSValueConst this_val,
                                 int argc, MBJSValueConst *argv)
{
    void *st = NULL;
    double value = 0, idx = 0;
    (void)this_val;
    if (argc < 3 || ensure_sqlite() != 0 ||
        js_to_ptr(ctx, argv[0], &st) < 0 ||
        rt.ToFloat64(ctx, &idx, argv[1]) < 0 ||
        rt.ToFloat64(ctx, &value, argv[2]) < 0)
        return MBJS_NewInt32(ctx, -1);
    return MBJS_NewInt32(ctx, sq_bind_double((sqlite3_stmt *)st, (int)idx,
                                             value));
}

static MBJSValue ml_dbBindNull(MBJSContext *ctx, MBJSValueConst this_val,
                               int argc, MBJSValueConst *argv)
{
    void *st = NULL;
    double idx = 0;
    (void)this_val;
    if (argc < 2 || ensure_sqlite() != 0 ||
        js_to_ptr(ctx, argv[0], &st) < 0 ||
        rt.ToFloat64(ctx, &idx, argv[1]) < 0)
        return MBJS_NewInt32(ctx, -1);
    return MBJS_NewInt32(ctx, sq_bind_null((sqlite3_stmt *)st, (int)idx));
}

static MBJSValue ml_dbStep(MBJSContext *ctx, MBJSValueConst this_val,
                           int argc, MBJSValueConst *argv)
{
    void *st = NULL;
    (void)this_val;
    if (argc < 1 || ensure_sqlite() != 0 ||
        js_to_ptr(ctx, argv[0], &st) < 0)
        return MBJS_NewInt32(ctx, -1);
    return MBJS_NewInt32(ctx, sq_step((sqlite3_stmt *)st));
}

static MBJSValue ml_dbColumnCount(MBJSContext *ctx, MBJSValueConst this_val,
                                  int argc, MBJSValueConst *argv)
{
    void *st = NULL;
    (void)this_val;
    if (argc < 1 || ensure_sqlite() != 0 ||
        js_to_ptr(ctx, argv[0], &st) < 0)
        return MBJS_NewInt32(ctx, 0);
    return MBJS_NewInt32(ctx, sq_col_count((sqlite3_stmt *)st));
}

static MBJSValue ml_dbColumnName(MBJSContext *ctx, MBJSValueConst this_val,
                                 int argc, MBJSValueConst *argv)
{
    void *st = NULL;
    double idx = 0;
    const char *name;
    (void)this_val;
    if (argc < 2 || ensure_sqlite() != 0 ||
        js_to_ptr(ctx, argv[0], &st) < 0 ||
        rt.ToFloat64(ctx, &idx, argv[1]) < 0)
        return MBJS_UNDEFINED;
    name = sq_col_name((sqlite3_stmt *)st, (int)idx);
    if (!name)
        return MBJS_UNDEFINED;
    return rt.NewStringLen(ctx, name, strlen(name));
}

static MBJSValue ml_dbColumnText(MBJSContext *ctx, MBJSValueConst this_val,
                                 int argc, MBJSValueConst *argv)
{
    void *st = NULL;
    double idx = 0;
    const unsigned char *text;
    (void)this_val;
    if (argc < 2 || ensure_sqlite() != 0 ||
        js_to_ptr(ctx, argv[0], &st) < 0 ||
        rt.ToFloat64(ctx, &idx, argv[1]) < 0)
        return MBJS_UNDEFINED;
    text = sq_col_text((sqlite3_stmt *)st, (int)idx);
    if (!text)
        return rt.NewStringLen(ctx, "", 0);
    return rt.NewStringLen(ctx, (const char *)text, strlen((const char *)text));
}

static MBJSValue ml_dbColumnInt(MBJSContext *ctx, MBJSValueConst this_val,
                                int argc, MBJSValueConst *argv)
{
    void *st = NULL;
    double idx = 0;
    (void)this_val;
    if (argc < 2 || ensure_sqlite() != 0 ||
        js_to_ptr(ctx, argv[0], &st) < 0 ||
        rt.ToFloat64(ctx, &idx, argv[1]) < 0)
        return MBJS_NewInt32(ctx, 0);
    return MBJS_NewInt32(ctx, sq_col_int((sqlite3_stmt *)st, (int)idx));
}

static MBJSValue ml_dbColumnInt64(MBJSContext *ctx, MBJSValueConst this_val,
                                  int argc, MBJSValueConst *argv)
{
    void *st = NULL;
    double idx = 0;
    (void)this_val;
    if (argc < 2 || ensure_sqlite() != 0 ||
        js_to_ptr(ctx, argv[0], &st) < 0 ||
        rt.ToFloat64(ctx, &idx, argv[1]) < 0)
        return MBJS_NewInt32(ctx, 0);
    return MBJS_NewFloat64(ctx,
        (double)sq_col_int64((sqlite3_stmt *)st, (int)idx));
}

static MBJSValue ml_dbColumnDouble(MBJSContext *ctx, MBJSValueConst this_val,
                                   int argc, MBJSValueConst *argv)
{
    void *st = NULL;
    double idx = 0;
    (void)this_val;
    if (argc < 2 || ensure_sqlite() != 0 ||
        js_to_ptr(ctx, argv[0], &st) < 0 ||
        rt.ToFloat64(ctx, &idx, argv[1]) < 0)
        return MBJS_NewFloat64(ctx, 0.0);
    return MBJS_NewFloat64(ctx,
        sq_col_double((sqlite3_stmt *)st, (int)idx));
}

static MBJSValue ml_dbColumnType(MBJSContext *ctx, MBJSValueConst this_val,
                                 int argc, MBJSValueConst *argv)
{
    void *st = NULL;
    double idx = 0;
    (void)this_val;
    if (argc < 2 || ensure_sqlite() != 0 ||
        js_to_ptr(ctx, argv[0], &st) < 0 ||
        rt.ToFloat64(ctx, &idx, argv[1]) < 0)
        return MBJS_NewInt32(ctx, 0);
    return MBJS_NewInt32(ctx, sq_col_type((sqlite3_stmt *)st, (int)idx));
}

static MBJSValue ml_dbFinalize(MBJSContext *ctx, MBJSValueConst this_val,
                               int argc, MBJSValueConst *argv)
{
    void *st = NULL;
    int rc = -1;
    (void)this_val;
    if (argc >= 1 && ensure_sqlite() == 0 &&
        js_to_ptr(ctx, argv[0], &st) == 0)
        rc = sq_finalize((sqlite3_stmt *)st);
    return MBJS_NewInt32(ctx, rc);
}

static MBJSValue ml_dbClose(MBJSContext *ctx, MBJSValueConst this_val,
                            int argc, MBJSValueConst *argv)
{
    void *db = NULL;
    int rc = -1;
    (void)this_val;
    if (argc >= 1 && ensure_sqlite() == 0 &&
        js_to_ptr(ctx, argv[0], &db) == 0)
        rc = sq_close((sqlite3 *)db);
    return MBJS_NewInt32(ctx, rc);
}

static MBJSValue ml_dbErrmsg(MBJSContext *ctx, MBJSValueConst this_val,
                             int argc, MBJSValueConst *argv)
{
    void *db = NULL;
    const char *msg;
    (void)this_val;
    if (argc < 1 || ensure_sqlite() != 0 ||
        js_to_ptr(ctx, argv[0], &db) < 0)
        return MBJS_UNDEFINED;
    msg = sq_errmsg((sqlite3 *)db);
    if (!msg)
        return MBJS_UNDEFINED;
    return rt.NewStringLen(ctx, msg, strlen(msg));
}

static MBJSValue ml_dbLastInsertRowid(MBJSContext *ctx, MBJSValueConst this_val,
                                      int argc, MBJSValueConst *argv)
{
    void *db = NULL;
    (void)this_val;
    if (argc < 1 || ensure_sqlite() != 0 ||
        js_to_ptr(ctx, argv[0], &db) < 0)
        return MBJS_NewInt32(ctx, 0);
    return MBJS_NewFloat64(ctx,
        (double)sq_last_insert_rowid((sqlite3 *)db));
}

static MBJSValue ml_dbChanges(MBJSContext *ctx, MBJSValueConst this_val,
                              int argc, MBJSValueConst *argv)
{
    void *db = NULL;
    (void)this_val;
    if (argc < 1 || ensure_sqlite() != 0 ||
        js_to_ptr(ctx, argv[0], &db) < 0)
        return MBJS_NewInt32(ctx, 0);
    return MBJS_NewInt32(ctx, sq_changes((sqlite3 *)db));
}

/* ------------------------------------------------------------------ */
/* optional features: sha256 / hmac / random / http client             */
/* ------------------------------------------------------------------ */

static MBJSValue string_to_js_free(MBJSContext *ctx, char *s)
{
    MBJSValue v;

    if (!s)
        return MBJS_UNDEFINED;
    v = rt.NewStringLen(ctx, s, strlen(s));
    free(s);
    return v;
}

/* httpRequest(method, url, headers, body?) -> JSON string */
static MBJSValue ml_httpRequest(MBJSContext *ctx, MBJSValueConst this_val,
                                int argc, MBJSValueConst *argv)
{
    const char *method = NULL, *url = NULL, *headers = NULL, *body = NULL;
    (void)this_val;
    if (argc < 2)
        return rt.ThrowTypeError(ctx, "httpRequest(method, url) required");
    method = rt.ToCStringLen(ctx, NULL, argv[0]);
    url = rt.ToCStringLen(ctx, NULL, argv[1]);
    if (argc >= 3 && !MBJS_IsNull(argv[2]) && !MBJS_IsUndefined(argv[2]))
        headers = rt.ToCStringLen(ctx, NULL, argv[2]);
    if (argc >= 4 && !MBJS_IsNull(argv[3]) && !MBJS_IsUndefined(argv[3]))
        body = rt.ToCStringLen(ctx, NULL, argv[3]);
    if (!method || !url)
        return MBJS_UNDEFINED;
    return string_to_js_free(ctx, ml_feat_http_request(method, url, headers, body));
}

/* sha256Hex(str) -> hex string */
static MBJSValue ml_sha256Hex(MBJSContext *ctx, MBJSValueConst this_val,
                              int argc, MBJSValueConst *argv)
{
    const char *data;
    size_t len = 0;
    (void)this_val;
    if (argc < 1)
        return MBJS_UNDEFINED;
    data = rt.ToCStringLen(ctx, &len, argv[0]);
    if (!data)
        return MBJS_UNDEFINED;
    return string_to_js_free(ctx, ml_feat_sha256_hex(data, len));
}

/* hmacSha256Hex(key, message) -> hex string */
static MBJSValue ml_hmacSha256Hex(MBJSContext *ctx, MBJSValueConst this_val,
                                  int argc, MBJSValueConst *argv)
{
    const char *key, *msg;
    size_t klen = 0, mlen = 0;
    (void)this_val;
    if (argc < 2)
        return MBJS_UNDEFINED;
    key = rt.ToCStringLen(ctx, &klen, argv[0]);
    msg = rt.ToCStringLen(ctx, &mlen, argv[1]);
    if (!key || !msg)
        return MBJS_UNDEFINED;
    return string_to_js_free(ctx, ml_feat_hmac_sha256_hex(key, klen, msg, mlen));
}

/* randomHex(bytes) -> hex string (CSPRNG) */
static MBJSValue ml_randomHex(MBJSContext *ctx, MBJSValueConst this_val,
                              int argc, MBJSValueConst *argv)
{
    double n = 32;
    (void)this_val;
    if (argc >= 1 && rt.ToFloat64(ctx, &n, argv[0]) < 0)
        n = 32;
    return string_to_js_free(ctx, ml_feat_random_hex((size_t)n));
}

/* ------------------------------------------------------------------ */
/* module plumbing                                                     */
/* ------------------------------------------------------------------ */

static const MBJSCFunctionListEntry ml_exports[] = {
    MBJS_CFUNC_DEF("httpServer", 1, ml_httpServer),
    MBJS_CFUNC_DEF("httpAccept", 1, ml_httpAccept),
    MBJS_CFUNC_DEF("httpRead", 2, ml_httpRead),
    MBJS_CFUNC_DEF("httpWrite", 2, ml_httpWrite),
    MBJS_CFUNC_DEF("httpClose", 1, ml_httpClose),
    MBJS_CFUNC_DEF("httpRequest", 4, ml_httpRequest),
    MBJS_CFUNC_DEF("sha256Hex", 1, ml_sha256Hex),
    MBJS_CFUNC_DEF("hmacSha256Hex", 2, ml_hmacSha256Hex),
    MBJS_CFUNC_DEF("randomHex", 1, ml_randomHex),
    MBJS_CFUNC_DEF("dbVersion", 0, ml_dbVersion),
    MBJS_CFUNC_DEF("dbOpen", 1, ml_dbOpen),
    MBJS_CFUNC_DEF("dbExec", 2, ml_dbExec),
    MBJS_CFUNC_DEF("dbPrepare", 2, ml_dbPrepare),
    MBJS_CFUNC_DEF("dbBindText", 3, ml_dbBindText),
    MBJS_CFUNC_DEF("dbBindInt", 3, ml_dbBindInt),
    MBJS_CFUNC_DEF("dbBindInt64", 3, ml_dbBindInt64),
    MBJS_CFUNC_DEF("dbBindDouble", 3, ml_dbBindDouble),
    MBJS_CFUNC_DEF("dbBindNull", 2, ml_dbBindNull),
    MBJS_CFUNC_DEF("dbStep", 1, ml_dbStep),
    MBJS_CFUNC_DEF("dbColumnCount", 1, ml_dbColumnCount),
    MBJS_CFUNC_DEF("dbColumnName", 2, ml_dbColumnName),
    MBJS_CFUNC_DEF("dbColumnText", 2, ml_dbColumnText),
    MBJS_CFUNC_DEF("dbColumnInt", 2, ml_dbColumnInt),
    MBJS_CFUNC_DEF("dbColumnInt64", 2, ml_dbColumnInt64),
    MBJS_CFUNC_DEF("dbColumnDouble", 2, ml_dbColumnDouble),
    MBJS_CFUNC_DEF("dbColumnType", 2, ml_dbColumnType),
    MBJS_CFUNC_DEF("dbFinalize", 1, ml_dbFinalize),
    MBJS_CFUNC_DEF("dbClose", 1, ml_dbClose),
    MBJS_CFUNC_DEF("dbErrmsg", 1, ml_dbErrmsg),
    MBJS_CFUNC_DEF("dbLastInsertRowid", 1, ml_dbLastInsertRowid),
    MBJS_CFUNC_DEF("dbChanges", 1, ml_dbChanges),
};

#define ML_EXPORT_COUNT (int)(sizeof(ml_exports) / sizeof(ml_exports[0]))

static int ml_mod_init(MBJSContext *ctx, MBJSModuleDef *m)
{
    return rt.SetModuleExportList(ctx, m, ml_exports, ML_EXPORT_COUNT);
}

MBJS_MODULE_EXTERN MBJSModuleDef *mbjs_init_module(MBJSContext *ctx,
                                                   const char *name)
{
    const char *missing = mbjs_runtime_resolve(&rt);
    MBJSModuleDef *m;

    if (missing)
        return NULL;
    m = rt.NewCModule(ctx, name ? name : "mochilara", ml_mod_init);
    if (!m)
        return NULL;
    if (rt.AddModuleExportList(ctx, m, ml_exports, ML_EXPORT_COUNT) != 0)
        return NULL;
    return m;
}