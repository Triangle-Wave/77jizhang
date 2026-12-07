#include "web_asset.h"
#include <cstring>

#ifdef LEDGER_ENCRYPTED_ASSETS
namespace {
uint32_t le32(const uint8_t* p) {
    return uint32_t(p[0]) | uint32_t(p[1]) << 8 | uint32_t(p[2]) << 16 | uint32_t(p[3]) << 24;
}
uint32_t rotate(uint32_t x, unsigned n) { return (x << n) | (x >> (32 - n)); }
void quarter(uint32_t& a, uint32_t& b, uint32_t& c, uint32_t& d) {
    a += b; d = rotate(d ^ a, 16); c += d; b = rotate(b ^ c, 12);
    a += b; d = rotate(d ^ a, 8);  c += d; b = rotate(b ^ c, 7);
}
void wipe(void* ptr, size_t len) {
    auto p = static_cast<volatile uint8_t*>(ptr);
    while (len--) *p++ = 0;
}
}
#endif

// RFC 8439 state layout; the caller authenticates the entire on-disk envelope and path first.
bool decodeWebAsset(uint8_t* envelope, size_t size, const uint8_t key[32]) {
#ifdef LEDGER_ENCRYPTED_ASSETS
    if (size < 16 || std::memcmp(envelope, "77W2", 4) != 0) return false;
    uint32_t state[16] = {0x61707865, 0x3320646e, 0x79622d32, 0x6b206574};
    for (size_t i = 0; i < 8; ++i) state[4+i] = le32(key + i*4);
    for (size_t i = 0; i < 3; ++i) state[13 + i] = le32(envelope + 4 + 4 * i);
    uint32_t x[16];
    for (size_t off = 16; off < size; off += 64, ++state[12]) {
        std::memcpy(x, state, sizeof(x));
        for (int round = 0; round < 10; ++round) {
            quarter(x[0],x[4],x[8],x[12]); quarter(x[1],x[5],x[9],x[13]);
            quarter(x[2],x[6],x[10],x[14]); quarter(x[3],x[7],x[11],x[15]);
            quarter(x[0],x[5],x[10],x[15]); quarter(x[1],x[6],x[11],x[12]);
            quarter(x[2],x[7],x[8],x[13]); quarter(x[3],x[4],x[9],x[14]);
        }
        for (size_t i = 0; i < 16; ++i) x[i] += state[i];
        for (size_t i = 0; i < 64 && off + i < size; ++i)
            envelope[off+i] ^= static_cast<uint8_t>(x[i/4] >> (8 * (i%4)));
    }
    wipe(x, sizeof(x));
    wipe(state, sizeof(state));
    return true;
#else
    (void)envelope; (void)size; (void)key;
    return false;
#endif
}
