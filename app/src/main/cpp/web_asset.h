#pragma once
#include <cstddef>
#include <cstdint>

bool decodeWebAsset(uint8_t* envelope, size_t size, const uint8_t key[32]);
