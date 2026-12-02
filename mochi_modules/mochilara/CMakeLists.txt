cmake_minimum_required(VERSION 3.16)
project(mb_mochilara C)

# MochiLara native module.  Point MBJS_INC at the MochiBerry engine's
# mbjs.h directory (E:/bcf/mochiberry on this host) so the module resolves the
# engine ABI from the host image instead of importing mbjs.exe.
set(NAME mochilara)
set(ARCH x86_64)
set(INC_DIR "${CMAKE_CURRENT_SOURCE_DIR}/include")
set(MBJS_INC "$ENV{MBJS_INC}")
if(NOT MBJS_INC)
  set(MBJS_INC "E:/bcf/mochiberry")
endif()

add_library(mb_${NAME} SHARED native/${NAME}.c native/mochilara_features.c)
target_include_directories(mb_${NAME} PRIVATE "${MBJS_INC}" "${CMAKE_CURRENT_SOURCE_DIR}/native" ${INC_DIR})

set_target_properties(mb_${NAME} PROPERTIES
  PREFIX ""
  OUTPUT_NAME "${NAME}_${ARCH}"
  LIBRARY_OUTPUT_DIRECTORY "${CMAKE_CURRENT_SOURCE_DIR}/lib"
  RUNTIME_OUTPUT_DIRECTORY "${CMAKE_CURRENT_SOURCE_DIR}/lib"
  ARCHIVE_OUTPUT_DIRECTORY "${CMAKE_CURRENT_SOURCE_DIR}/lib")

if(WIN32)
  if(MSVC)
    target_link_libraries(mb_${NAME} PRIVATE ws2_32)
  else()
    target_link_libraries(mb_${NAME} PRIVATE ws2_32)
  endif()
endif()