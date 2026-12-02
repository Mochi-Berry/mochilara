/* mbjs_runtime.h — native-module bootstrap for MochiLara.
 *
 * A MochiLara native module must NOT link against the engine executable:
 * the C runtime has to be borrowed from the host image, or a second JSContext
 * and atom table is created and values do not cross the boundary safely.
 */
#ifndef MOCHILARA_MBJS_RUNTIME_H
#define MOCHILARA_MBJS_RUNTIME_H

#include "mbjs.h"

#include <stddef.h>
#include <string.h>

#ifdef _WIN32
#  include <windows.h>
#else
#  include <dlfcn.h>
#endif

static void *mbjs_host_symbol(const char *name)
{
#ifdef _WIN32
    static const char *modules[] = {
        NULL, "mbjs.dll", "libmbjs.dll", "libmochiberry.dll"
    };
    size_t i;
    if (!name)
        return NULL;
    for (i = 0; i < sizeof(modules) / sizeof(modules[0]); i++) {
        HMODULE h = (i == 0) ? GetModuleHandleA(NULL)
                              : GetModuleHandleA(modules[i]);
        FARPROC p;
        if (!h)
            continue;
        p = GetProcAddress(h, name);
        if (p)
            return (void *)p;
    }
    return NULL;
#else
    return dlsym(RTLD_DEFAULT, name);
#endif
}

typedef struct MBJSRuntime {
    MBJSModuleDef *(*NewCModule)(MBJSContext *, const char *,
                                 MBJSModuleInitFunc *);
    int (*AddModuleExportList)(MBJSContext *, MBJSModuleDef *,
                               const MBJSCFunctionListEntry *, int);
    int (*SetModuleExportList)(MBJSContext *, MBJSModuleDef *,
                               const MBJSCFunctionListEntry *, int);
    MBJSValue (*NewStringLen)(MBJSContext *, const char *, size_t);
    const char *(*ToCStringLen)(MBJSContext *, size_t *, MBJSValueConst);
    void (*FreeCString)(MBJSContext *, const char *);
    MBJSValue (*ThrowTypeError)(MBJSContext *, const char *, ...);
    int (*ToFloat64)(MBJSContext *, double *, MBJSValueConst);
    MBJSValue (*NewBigInt64)(MBJSContext *, int64_t);
    MBJSValue (*NewBigUint64)(MBJSContext *, uint64_t);
    int (*ToBigInt64)(MBJSContext *, int64_t *, MBJSValueConst);
    int (*ToBigUint64)(MBJSContext *, uint64_t *, MBJSValueConst);
    int ready;
} MBJSRuntime;

static const char *mbjs_runtime_resolve(MBJSRuntime *rt)
{
    void *host;

    memset(rt, 0, sizeof(*rt));

#ifdef _WIN32
    host = (void *)GetModuleHandleA(NULL);
    if (!host)
        return "GetModuleHandleA(NULL)";
#else
    host = dlopen(NULL, RTLD_NOW | RTLD_GLOBAL);
    if (!host)
        return "dlopen(NULL)";
#endif

#ifdef _WIN32
#define MBJS_RT_SYM(field, name)                                         \
    do {                                                                 \
        FARPROC p__ = GetProcAddress((HMODULE)host, (name));             \
        if (!p__)                                                        \
            return (name);                                               \
        memcpy(&(rt->field), &p__, sizeof(p__));                         \
    } while (0)
#else
#define MBJS_RT_SYM(field, name)                                         \
    do {                                                                 \
        void *p__ = dlsym(host, (name));                                 \
        if (!p__)                                                        \
            return (name);                                               \
        memcpy(&(rt->field), &p__, sizeof(p__));                         \
    } while (0)
#endif

    MBJS_RT_SYM(NewCModule, "MBJS_NewCModule");
    MBJS_RT_SYM(AddModuleExportList, "MBJS_AddModuleExportList");
    MBJS_RT_SYM(SetModuleExportList, "MBJS_SetModuleExportList");
    MBJS_RT_SYM(NewStringLen, "MBJS_NewStringLen");
    MBJS_RT_SYM(ToCStringLen, "MBJS_ToCStringLen2");
    MBJS_RT_SYM(FreeCString, "MBJS_FreeCString");
    MBJS_RT_SYM(ThrowTypeError, "MBJS_ThrowTypeError");
    MBJS_RT_SYM(ToFloat64, "MBJS_ToFloat64");
    MBJS_RT_SYM(NewBigInt64, "MBJS_NewBigInt64");
    MBJS_RT_SYM(NewBigUint64, "MBJS_NewBigUint64");
    MBJS_RT_SYM(ToBigInt64, "MBJS_ToBigInt64");
    MBJS_RT_SYM(ToBigUint64, "MBJS_ToBigUint64");

#undef MBJS_RT_SYM

    rt->ready = 1;
    return NULL;
}

#endif /* MOCHILARA_MBJS_RUNTIME_H */