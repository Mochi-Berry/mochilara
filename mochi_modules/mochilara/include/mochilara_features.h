/*
 * mochilara_features.h — optional native feature surface for MochiLara.
 *
 * Implemented in native/mochilara_features.c and wrapped by mochilara.c into
 * module exports.  Callers own the returned strings and must free() them
 * (the mochilara.c wrappers do exactly that).
 */
#ifndef MOCHILARA_FEATURES_H
#define MOCHILARA_FEATURES_H

#include <stddef.h>

/* SHA-256 of `data`, lowercase hex (64 chars).  NULL on OOM. */
char *ml_feat_sha256_hex(const char *data, size_t len);

/* HMAC-SHA256 of `msg` with `key`, lowercase hex (64 chars).  NULL on OOM. */
char *ml_feat_hmac_sha256_hex(const char *key, size_t key_len,
                               const char *msg, size_t msg_len);

/* `nbytes` of CSPRNG randomness, lowercase hex.  NULL on OOM. */
char *ml_feat_random_hex(size_t nbytes);

/* Blocking HTTP/1.1 request; returns a JSON document:
 *   {"status":<int>,"statusText":"..","headers":{...},"body":"..","error":null}
 * On any failure the JSON has "status":0 and a non-null "error". */
char *ml_feat_http_request(const char *method, const char *url,
                            const char *headers, const char *body);

#endif /* MOCHILARA_FEATURES_H */