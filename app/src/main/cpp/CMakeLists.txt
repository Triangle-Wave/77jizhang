cmake_minimum_required(VERSION 3.22.1)
project(ledger_guard LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)

if(NOT DEFINED LEDGER_EXPECTED_CERT_SHA256)
    set(LEDGER_EXPECTED_CERT_SHA256 "")
endif()

add_library(ledger_guard SHARED ledger_guard.cpp apk_signer.cpp web_asset.cpp)
if(DEFINED LEDGER_ASSET_MATERIAL)
    set_property(DIRECTORY APPEND PROPERTY CMAKE_CONFIGURE_DEPENDS "${LEDGER_ASSET_MATERIAL}")
    file(READ "${LEDGER_ASSET_MATERIAL}" material HEX)
    string(LENGTH "${material}" material_length)
    if(NOT material_length EQUAL 128)
        message(FATAL_ERROR "Invalid release asset material")
    endif()
    string(REGEX REPLACE "(..)" "0x\\1," material_bytes "${material}")
    configure_file(asset_material.h.in ledger_asset_material.h @ONLY)
    target_include_directories(ledger_guard PRIVATE "${CMAKE_CURRENT_BINARY_DIR}")
    target_compile_definitions(ledger_guard PRIVATE LEDGER_ENCRYPTED_ASSETS=1)
endif()

target_compile_definitions(
    ledger_guard
    PRIVATE
    LEDGER_EXPECTED_CERT_SHA256="${LEDGER_EXPECTED_CERT_SHA256}"
)

target_compile_options(
    ledger_guard
    PRIVATE
    -O2
    -fvisibility=hidden
    -fvisibility-inlines-hidden
    -ffunction-sections
    -fdata-sections
    -fno-rtti
    -fno-exceptions
    -Wall
    -Wextra
)

# 16 KB ELF segment alignment required by Android 15+ and verified by zipalign -P 16.
target_link_options(
    ledger_guard
    PRIVATE
    -Wl,--gc-sections
    -Wl,--exclude-libs,ALL
    -Wl,-z,max-page-size=16384
    $<$<CONFIG:Release>:-Wl,-s>
    $<$<CONFIG:RelWithDebInfo>:-Wl,-s>
)

find_library(android-lib android)
target_link_libraries(ledger_guard PRIVATE ${android-lib})
