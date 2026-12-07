#include "apk_signer.h"
#include <algorithm>
#include <cerrno>
#include <cstring>
#include <fcntl.h>
#include <sys/stat.h>
#include <unistd.h>

namespace {
uint32_t u32(const uint8_t* p) {
    return uint32_t(p[0]) | uint32_t(p[1]) << 8 | uint32_t(p[2]) << 16 | uint32_t(p[3]) << 24;
}
uint64_t u64(const uint8_t* p) { return uint64_t(u32(p)) | uint64_t(u32(p+4)) << 32; }
struct Slice {
    const uint8_t* p = nullptr;
    size_t n = 0;
    bool take(size_t count, Slice& out) {
        if (count > n) return false;
        out = {p,count}; p += count; n -= count; return true;
    }
    bool field(Slice& out) {
        Slice prefix;
        return take(4, prefix) && take(u32(prefix.p), out);
    }
};
struct File {
    int fd;
    ~File() { if (fd >= 0) close(fd); }
    bool read(uint64_t at, uint8_t* out, size_t count) {
        while (count) {
            ssize_t got = pread(fd, out, count, static_cast<off_t>(at));
            if (got < 0 && errno == EINTR) continue;
            if (got <= 0) return false;
            out += got; at += got; count -= size_t(got);
        }
        return true;
    }
};
bool signer(Slice value, bool v3, int sdk, std::vector<uint8_t>& cert) {
    Slice signers;
    if (!value.field(signers) || value.n != 0 || !signers.n) return false;
    while (signers.n) {
        Slice one, data, range, signatures, pubkey, digests, certs, first;
        if (!signers.field(one) || !one.field(data)) return false;
        if (v3 && !one.take(8, range)) return false;
        if (!one.field(signatures) || !signatures.n || !one.field(pubkey) || !pubkey.n || one.n) return false;
        if (v3 && (uint32_t(sdk) < u32(range.p) || uint32_t(sdk) > u32(range.p+4))) continue;
        if (!data.field(digests) || !data.field(certs) || !certs.field(first) || !first.n || !cert.empty()) return false;
        cert.assign(first.p, first.p+first.n);
    }
    return true;
}
}

bool apkSignerCertificate(const char* path, int sdk, std::vector<uint8_t>& cert) {
    cert.clear();
    File file{open(path, O_RDONLY | O_CLOEXEC)};
    struct stat st{};
    if (file.fd < 0 || fstat(file.fd, &st) != 0 || st.st_size < 22) return false;
    size_t tailSize = static_cast<size_t>(std::min<off_t>(st.st_size, 65535 + 22));
    std::vector<uint8_t> tail(tailSize);
    const uint64_t base = st.st_size - tailSize;
    if (!file.read(base, tail.data(), tailSize)) return false;
    size_t e = tailSize - 22;
    for (;;) {
        const uint8_t* p = tail.data()+e;
        if (u32(p) == 0x06054b50 && e + 22 + (p[20] | uint32_t(p[21]) << 8) == tailSize) break;
        if (e == 0) return false;
        --e;
    }
    const uint8_t* end = tail.data()+e;
    const uint64_t cd = u32(end+16);
    if (u32(end+4) != 0 || cd + u32(end+12) != base + e || cd < 32) return false;
    uint8_t footer[24];
    if (!file.read(cd-24, footer, sizeof(footer)) || memcmp(footer+8,"APK Sig Block 42",16)) return false;
    const uint64_t size = u64(footer);
    if (size < 24 || size > cd-8 || size > 32*1024*1024) return false;
    std::vector<uint8_t> head(size-16);
    if (!file.read(cd-size-8, head.data(), head.size()) || u64(head.data()) != size) return false;
    Slice pairs{head.data()+8,head.size()-8}, variants[3];
    while (pairs.n) {
        Slice len, item, id;
        if (!pairs.take(8,len)) return false;
        const uint64_t count = u64(len.p);
        if (count > pairs.n || !pairs.take(static_cast<size_t>(count),item) || !item.take(4,id)) return false;
        const uint32_t tag = u32(id.p);
        const int idx = tag == 0x7109871a ? 0 : tag == 0xf05368c0 ? 1 : tag == 0x1b93ad61 ? 2 : -1;
        if (idx >= 0) {
            if (variants[idx].p || !item.n) return false;
            variants[idx] = item;
        }
    }
    for (int idx = sdk >= 33 ? 2 : 1; idx >= 0; --idx) {
        if (!variants[idx].p) continue;
        if (!signer(variants[idx],idx != 0,sdk,cert)) return false;
        if (!cert.empty()) return true;
        if (idx != 2) return false;
    }
    return false;
}
