/* mochilara_abi.h — stable JavaScript-facing exports of the native MochiLara module. */
#ifndef MOCHILARA_ABI_H
#define MOCHILARA_ABI_H

#define MOCHILARA_EXPORTS \
    X(httpServer, 1)   X(httpAccept, 1)  X(httpRead, 2) X(httpWrite, 2) \
    X(httpClose, 1)    X(dbVersion, 0)  X(dbOpen, 1) X(dbExec, 2) \
    X(dbPrepare, 2)    X(dbBindText, 3) X(dbBindInt, 3) X(dbBindInt64, 3) \
    X(dbBindDouble, 3) X(dbBindNull, 2) X(dbStep, 1) X(dbColumnCount, 1) \
    X(dbColumnName, 2) X(dbColumnText, 2) X(dbColumnInt, 2) \
    X(dbColumnInt64, 2) X(dbColumnDouble, 2) X(dbColumnType, 2) \
    X(dbFinalize, 1)   X(dbClose, 1)    X(dbErrmsg, 1) \
    X(dbLastInsertRowid, 1) X(dbChanges, 1)

#endif