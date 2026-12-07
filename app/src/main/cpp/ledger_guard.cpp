#include <jni.h>
#include <dirent.h>
#include <fcntl.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>
#include <sys/prctl.h>
#include <android/api-level.h>
#include "apk_signer.h"
#include "web_asset.h"

#include <string>
#include <vector>

namespace {

// Bitmask flags returned by n0 (environment & package integrity audit)
constexpr jint FLAG_CLEAN = 0;
constexpr jint FLAG_PACKAGE_TAMPERED = 1 << 0;
constexpr jint FLAG_DEBUGGABLE_MANIFEST = 1 << 1;
constexpr jint FLAG_DEBUGGER_ATTACHED = 1 << 2;
constexpr jint FLAG_SIGNATURE_MISMATCH = 1 << 3;
constexpr jint FLAG_FRIDA_DETECTED = 1 << 4;

// Minimal standalone SHA-256 & HMAC-SHA256 (FIPS 180-4 / RFC 2104)
struct Sha256Ctx {
    uint32_t state[8];
    uint64_t bitlen;
    uint8_t data[64];
    size_t datalen;
};

constexpr uint32_t K256[64] = {
    0x428a2f98u, 0x71374491u, 0xb5c0fbcfu, 0xe9b5dba5u, 0x3956c25bu, 0x59f111f1u, 0x923f82a4u, 0xab1c5ed5u,
    0xd807aa98u, 0x12835b01u, 0x243185beu, 0x550c7dc3u, 0x72be5d74u, 0x80deb1feu, 0x9bdc06a7u, 0xc19bf174u,
    0xe49b69c1u, 0xefbe4786u, 0x0fc19dc6u, 0x240ca1ccu, 0x2de92c6fu, 0x4a7484aau, 0x5cb0a9dcu, 0x76f988dau,
    0x983e5152u, 0xa831c66du, 0xb00327c8u, 0xbf597fc7u, 0xc6e00bf3u, 0xd5a79147u, 0x06ca6351u, 0x14292967u,
    0x27b70a85u, 0x2e1b2138u, 0x4d2c6dfcu, 0x53380d13u, 0x650a7354u, 0x766a0abbu, 0x81c2c92eu, 0x92722c85u,
    0xa2bfe8a1u, 0xa81a664bu, 0xc24b8b70u, 0xc76c51a3u, 0xd192e819u, 0xd6990624u, 0xf40e3585u, 0x106aa070u,
    0x19a4c116u, 0x1e376c08u, 0x2748774cu, 0x34b0bcb5u, 0x391c0cb3u, 0x4ed8aa4au, 0x5b9cca4fu, 0x682e6ff3u,
    0x748f82eeu, 0x78a5636fu, 0x84c87814u, 0x8cc70208u, 0x90befffau, 0xa4506cebu, 0xbef9a3f7u, 0xc67178f2u,
};

inline uint32_t rotr(uint32_t x, uint32_t n) { return (x >> n) | (x << (32u - n)); }

void sha256Transform(Sha256Ctx* ctx, const uint8_t data[64]) {
    uint32_t m[64];
    for (int i = 0, j = 0; i < 16; ++i, j += 4) {
        m[i] = (static_cast<uint32_t>(data[j]) << 24) |
               (static_cast<uint32_t>(data[j + 1]) << 16) |
               (static_cast<uint32_t>(data[j + 2]) << 8) |
               static_cast<uint32_t>(data[j + 3]);
    }
    for (int i = 16; i < 64; ++i) {
        uint32_t s0 = rotr(m[i - 15], 7) ^ rotr(m[i - 15], 18) ^ (m[i - 15] >> 3);
        uint32_t s1 = rotr(m[i - 2], 17) ^ rotr(m[i - 2], 19) ^ (m[i - 2] >> 10);
        m[i] = m[i - 16] + s0 + m[i - 7] + s1;
    }
    uint32_t a = ctx->state[0], b = ctx->state[1], c = ctx->state[2], d = ctx->state[3];
    uint32_t e = ctx->state[4], f = ctx->state[5], g = ctx->state[6], h = ctx->state[7];
    for (int i = 0; i < 64; ++i) {
        uint32_t t1 = h + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + ((e & f) ^ (~e & g)) + K256[i] + m[i];
        uint32_t t2 = (rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c));
        h = g; g = f; f = e; e = d + t1;
        d = c; c = b; b = a; a = t1 + t2;
    }
    ctx->state[0] += a; ctx->state[1] += b; ctx->state[2] += c; ctx->state[3] += d;
    ctx->state[4] += e; ctx->state[5] += f; ctx->state[6] += g; ctx->state[7] += h;
}

void sha256Init(Sha256Ctx* ctx) {
    ctx->datalen = 0;
    ctx->bitlen = 0;
    ctx->state[0] = 0x6a09e667u; ctx->state[1] = 0xbb67ae85u;
    ctx->state[2] = 0x3c6ef372u; ctx->state[3] = 0xa54ff53au;
    ctx->state[4] = 0x510e527fu; ctx->state[5] = 0x9b05688cu;
    ctx->state[6] = 0x1f83d9abu; ctx->state[7] = 0x5be0cd19u;
}

void sha256Update(Sha256Ctx* ctx, const uint8_t* data, size_t len) {
    for (size_t i = 0; i < len; ++i) {
        ctx->data[ctx->datalen++] = data[i];
        if (ctx->datalen == 64) {
            sha256Transform(ctx, ctx->data);
            ctx->bitlen += 512;
            ctx->datalen = 0;
        }
    }
}

void sha256Final(Sha256Ctx* ctx, uint8_t hash[32]) {
    size_t i = ctx->datalen;
    if (ctx->datalen < 56) {
        ctx->data[i++] = 0x80;
        while (i < 56) ctx->data[i++] = 0x00;
    } else {
        ctx->data[i++] = 0x80;
        while (i < 64) ctx->data[i++] = 0x00;
        sha256Transform(ctx, ctx->data);
        memset(ctx->data, 0, 56);
    }
    ctx->bitlen += ctx->datalen * 8ULL;
    for (int j = 0; j < 8; ++j) {
        ctx->data[63 - j] = static_cast<uint8_t>((ctx->bitlen >> (j * 8)) & 0xffu);
    }
    sha256Transform(ctx, ctx->data);
    for (int j = 0; j < 8; ++j) {
        hash[j * 4]     = static_cast<uint8_t>((ctx->state[j] >> 24) & 0xffu);
        hash[j * 4 + 1] = static_cast<uint8_t>((ctx->state[j] >> 16) & 0xffu);
        hash[j * 4 + 2] = static_cast<uint8_t>((ctx->state[j] >> 8) & 0xffu);
        hash[j * 4 + 3] = static_cast<uint8_t>(ctx->state[j] & 0xffu);
    }
}

void toHexLower(const uint8_t bytes[32], char outHex[65]) {
    static constexpr char HEX[] = "0123456789abcdef";
    for (int i = 0; i < 32; ++i) {
        outHex[i * 2]     = HEX[(bytes[i] >> 4) & 0x0f];
        outHex[i * 2 + 1] = HEX[bytes[i] & 0x0f];
    }
    outHex[64] = '\0';
}

bool constantTimeEqualsHex64(const char* a, const char* b, size_t bLen) {
    if (bLen != 64) return false;
    volatile uint8_t diff = 0;
    for (size_t i = 0; i < 64; ++i) {
        char ca = a[i];
        char cb = b[i];
        if (cb >= 'A' && cb <= 'F') cb = static_cast<char>(cb - 'A' + 'a');
        diff |= static_cast<uint8_t>(ca ^ cb);
    }
    return diff == 0;
}

#ifdef LEDGER_ENCRYPTED_ASSETS
#include "ledger_asset_material.h"
#endif

struct HmacSha256Ctx {
    Sha256Ctx inner;
    uint8_t opad[64];
};

void hmacInit(HmacSha256Ctx* hctx, const uint8_t key[32]) {
    uint8_t ipad[64];
    for (int i = 0; i < 32; ++i) {
        ipad[i] = static_cast<uint8_t>(key[i] ^ 0x36u);
        hctx->opad[i] = static_cast<uint8_t>(key[i] ^ 0x5cu);
    }
    for (int i = 32; i < 64; ++i) {
        ipad[i] = 0x36u;
        hctx->opad[i] = 0x5cu;
    }
    sha256Init(&hctx->inner);
    sha256Update(&hctx->inner, ipad, 64);
    memset(ipad, 0, sizeof(ipad));
}

void hmacFinal(HmacSha256Ctx* hctx, uint8_t outMac[32]) {
    uint8_t innerHash[32];
    sha256Final(&hctx->inner, innerHash);
    Sha256Ctx outer;
    sha256Init(&outer);
    sha256Update(&outer, hctx->opad, 64);
    sha256Update(&outer, innerHash, 32);
    sha256Final(&outer, outMac);
    memset(innerHash, 0, sizeof(innerHash));
    memset(hctx->opad, 0, sizeof(hctx->opad));
}

bool deriveReleaseKey(const char* label, uint8_t out[32]) {
#ifdef LEDGER_ENCRYPTED_ASSETS
    uint8_t master[32];
    for (size_t i = 0; i < sizeof(master); ++i) master[i] = material[i] ^ material[32+i];
    HmacSha256Ctx hctx;
    hmacInit(&hctx, master);
    for (volatile uint8_t& byte : master) byte = 0;
    sha256Update(&hctx.inner, reinterpret_cast<const uint8_t*>(label), strlen(label));
    hmacFinal(&hctx, out);
    return true;
#else
    (void)label; (void)out;
    return false;
#endif
}

// XOR decode helper to avoid plaintext strings in .rodata
std::string decodeXor(const uint8_t* enc, size_t len, uint8_t key) {
    std::string out(len, '\0');
    volatile uint8_t k = key;
    for (size_t i = 0; i < len; ++i) {
        out[i] = static_cast<char>(enc[i] ^ k);
    }
    return out;
}

bool readSmallProcFile(const char* path, std::string* out) {
    int fd = open(path, O_RDONLY | O_CLOEXEC);
    if (fd < 0) return false;
    out->clear();
    char buf[4096];
    ssize_t n;
    while ((n = read(fd, buf, sizeof(buf))) > 0) {
        out->append(buf, static_cast<size_t>(n));
        if (out->size() > 512 * 1024) break;
    }
    close(fd);
    return !out->empty();
}

bool checkTracerPid() {
    // "/proc/self/status" ^ 0x47
    static const uint8_t P_STATUS[] = {
        0x68, 0x37, 0x35, 0x28, 0x24, 0x68, 0x34, 0x22, 0x2b, 0x21, 0x68, 0x34, 0x33, 0x26, 0x33, 0x32, 0x34
    };
    // "TracerPid:" ^ 0x47
    static const uint8_t K_TRACER[] = {
        0x13, 0x35, 0x26, 0x24, 0x22, 0x35, 0x17, 0x2e, 0x23, 0x7d
    };
    std::string content;
    std::string path = decodeXor(P_STATUS, sizeof(P_STATUS), 0x47);
    if (!readSmallProcFile(path.c_str(), &content)) return false;
    std::string key = decodeXor(K_TRACER, sizeof(K_TRACER), 0x47);
    size_t pos = content.find(key);
    if (pos == std::string::npos) return false;
    pos += key.size();
    while (pos < content.size() && (content[pos] == ' ' || content[pos] == '\t')) ++pos;
    long pid = strtol(content.c_str() + pos, nullptr, 10);
    return pid > 0;
}

bool checkFridaProcessArtifacts() {
    // Needle strings XOR 0x55:
    // "frida-agent" -> 33 27 3c 31 34 78 34 32 30 3b 21
    static const uint8_t N_FRIDA_AGENT[] = { 0x33, 0x27, 0x3c, 0x31, 0x34, 0x78, 0x34, 0x32, 0x30, 0x3b, 0x21 };
    // "frida-gadget" -> 33 27 3c 31 34 78 32 34 31 32 30 21
    static const uint8_t N_FRIDA_GADGET[] = { 0x33, 0x27, 0x3c, 0x31, 0x34, 0x78, 0x32, 0x34, 0x31, 0x32, 0x30, 0x21 };
    // "gum-js-loop" -> 32 20 38 78 3f 26 78 39 3a 3a 25
    static const uint8_t N_GUM_LOOP[] = { 0x32, 0x20, 0x38, 0x78, 0x3f, 0x26, 0x78, 0x39, 0x3a, 0x3a, 0x25 };
    // "linjector" -> 39 3c 3b 3f 30 36 21 3a 27
    static const uint8_t N_LINJECTOR[] = { 0x39, 0x3c, 0x3b, 0x3f, 0x30, 0x36, 0x21, 0x3a, 0x27 };
    // "/proc/self/maps" ^ 0x55 -> 7a 25 27 3a 36 7a 26 30 39 33 7a 38 34 25 26
    static const uint8_t P_MAPS[] = { 0x7a, 0x25, 0x27, 0x3a, 0x36, 0x7a, 0x26, 0x30, 0x39, 0x33, 0x7a, 0x38, 0x34, 0x25, 0x26 };
    // "/proc/self/task" ^ 0x55 -> 7a 25 27 3a 36 7a 26 30 39 33 7a 21 34 26 3e
    static const uint8_t P_TASK[] = { 0x7a, 0x25, 0x27, 0x3a, 0x36, 0x7a, 0x26, 0x30, 0x39, 0x33, 0x7a, 0x21, 0x34, 0x26, 0x3e };

    const std::string fridaAgent = decodeXor(N_FRIDA_AGENT, sizeof(N_FRIDA_AGENT), 0x55);
    const std::string fridaGadget = decodeXor(N_FRIDA_GADGET, sizeof(N_FRIDA_GADGET), 0x55);
    const std::string linjector = decodeXor(N_LINJECTOR, sizeof(N_LINJECTOR), 0x55);
    const std::string mapsPath = decodeXor(P_MAPS, sizeof(P_MAPS), 0x55);

    int fd = open(mapsPath.c_str(), O_RDONLY | O_CLOEXEC);
    if (fd >= 0) {
        std::string window;
        window.reserve(8192);
        char buf[4096];
        ssize_t n;
        bool hit = false;
        while ((n = read(fd, buf, sizeof(buf))) > 0) {
            window.append(buf, static_cast<size_t>(n));
            if (window.find(fridaAgent) != std::string::npos ||
                window.find(fridaGadget) != std::string::npos ||
                window.find(linjector) != std::string::npos) {
                hit = true;
                break;
            }
            if (window.size() > 4096) {
                window.erase(0, window.size() - 128);
            }
        }
        close(fd);
        if (hit) return true;
    }

    // Check thread comm names for active Frida Gum JS runtime loop
    const std::string gumLoop = decodeXor(N_GUM_LOOP, sizeof(N_GUM_LOOP), 0x55);
    const std::string taskDir = decodeXor(P_TASK, sizeof(P_TASK), 0x55);
    DIR* dir = opendir(taskDir.c_str());
    if (dir != nullptr) {
        struct dirent* ent;
        bool threadHit = false;
        while ((ent = readdir(dir)) != nullptr) {
            if (ent->d_name[0] < '1' || ent->d_name[0] > '9') continue;
            std::string commPath = taskDir + "/" + ent->d_name + "/comm";
            int cfd = open(commPath.c_str(), O_RDONLY | O_CLOEXEC);
            if (cfd >= 0) {
                char cbuf[64] = {0};
                ssize_t cn = read(cfd, cbuf, sizeof(cbuf) - 1);
                close(cfd);
                if (cn > 0 && strstr(cbuf, gumLoop.c_str()) != nullptr) {
                    threadHit = true;
                    break;
                }
            }
        }
        closedir(dir);
        if (threadHit) return true;
    }
    return false;
}

bool checkExpectedPackageName(JNIEnv* env, jobject context) {
    // "app.jizhang77.ledger" ^ 0x39
    static const uint8_t EXPECTED_PKG[] = {
        0x58, 0x49, 0x49, 0x17, 0x53, 0x50, 0x43, 0x51, 0x58, 0x57, 0x5e, 0x0e, 0x0e, 0x17, 0x55, 0x5c, 0x5d, 0x5e, 0x5c, 0x4b
    };
    jclass ctxCls = env->GetObjectClass(context);
    jmethodID midPkg = env->GetMethodID(ctxCls, "getPackageName", "()Ljava/lang/String;");
    auto jpkg = static_cast<jstring>(env->CallObjectMethod(context, midPkg));
    env->DeleteLocalRef(ctxCls);
    if (jpkg == nullptr) return false;
    const char* utf = env->GetStringUTFChars(jpkg, nullptr);
    bool match = false;
    if (utf != nullptr) {
        std::string expected = decodeXor(EXPECTED_PKG, sizeof(EXPECTED_PKG), 0x39);
        match = (expected == utf);
        env->ReleaseStringUTFChars(jpkg, utf);
    }
    env->DeleteLocalRef(jpkg);
    return match;
}

bool checkManifestDebuggable(JNIEnv* env, jobject context) {
    jclass ctxCls = env->GetObjectClass(context);
    jmethodID midAppInfo = env->GetMethodID(ctxCls, "getApplicationInfo", "()Landroid/content/pm/ApplicationInfo;");
    jobject appInfo = env->CallObjectMethod(context, midAppInfo);
    env->DeleteLocalRef(ctxCls);
    if (appInfo == nullptr) return false;
    jclass aiCls = env->GetObjectClass(appInfo);
    jfieldID fidFlags = env->GetFieldID(aiCls, "flags", "I");
    jint flags = env->GetIntField(appInfo, fidFlags);
    env->DeleteLocalRef(aiCls);
    env->DeleteLocalRef(appInfo);
    constexpr jint APPLICATION_FLAG_DEBUGGABLE = 0x00000002;
    return (flags & APPLICATION_FLAG_DEBUGGABLE) != 0;
}

bool checkJvmDebuggerConnected(JNIEnv* env) {
    jclass dbgCls = env->FindClass("android/os/Debug");
    if (dbgCls == nullptr) {
        env->ExceptionClear();
        return false;
    }
    jmethodID midConn = env->GetStaticMethodID(dbgCls, "isDebuggerConnected", "()Z");
    jmethodID midWait = env->GetStaticMethodID(dbgCls, "waitingForDebugger", "()Z");
    jboolean connected = (midConn != nullptr) ? env->CallStaticBooleanMethod(dbgCls, midConn) : JNI_FALSE;
    jboolean waiting = (midWait != nullptr) ? env->CallStaticBooleanMethod(dbgCls, midWait) : JNI_FALSE;
    env->DeleteLocalRef(dbgCls);
    return connected == JNI_TRUE || waiting == JNI_TRUE;
}

bool verifyApkSignature(JNIEnv* env, jobject context, jstring apkPath) {
    const char* expectedHex = LEDGER_EXPECTED_CERT_SHA256;
    if (apkPath == nullptr) return false;
    const char* path = env->GetStringUTFChars(apkPath, nullptr);
    if (!path) return false;
    std::vector<uint8_t> diskCert;
    bool read = apkSignerCertificate(path, android_get_device_api_level(), diskCert);
    env->ReleaseStringUTFChars(apkPath, path);
    if (!read) return false;

    jclass ctxCls = env->GetObjectClass(context);
    jmethodID midPm = env->GetMethodID(ctxCls, "getPackageManager", "()Landroid/content/pm/PackageManager;");
    jmethodID midPkg = env->GetMethodID(ctxCls, "getPackageName", "()Ljava/lang/String;");
    jobject pm = env->CallObjectMethod(context, midPm);
    auto pkg = static_cast<jstring>(env->CallObjectMethod(context, midPkg));
    env->DeleteLocalRef(ctxCls);
    if (pm == nullptr || pkg == nullptr) {
        if (pm) env->DeleteLocalRef(pm);
        if (pkg) env->DeleteLocalRef(pkg);
        return false;
    }

    jclass pmCls = env->GetObjectClass(pm);
    jmethodID midGetPkgInfo = env->GetMethodID(
        pmCls, "getPackageInfo", "(Ljava/lang/String;I)Landroid/content/pm/PackageInfo;");
    constexpr jint GET_SIGNING_CERTIFICATES = 0x08000000;
    jobject pkgInfo = env->CallObjectMethod(pm, midGetPkgInfo, pkg, GET_SIGNING_CERTIFICATES);
    env->DeleteLocalRef(pmCls);
    env->DeleteLocalRef(pm);
    env->DeleteLocalRef(pkg);
    if (env->ExceptionCheck() || pkgInfo == nullptr) {
        env->ExceptionClear();
        if (pkgInfo) env->DeleteLocalRef(pkgInfo);
        return false;
    }

    jclass piCls = env->GetObjectClass(pkgInfo);
    jfieldID fidSigningInfo = env->GetFieldID(piCls, "signingInfo", "Landroid/content/pm/SigningInfo;");
    jobject signingInfo = env->GetObjectField(pkgInfo, fidSigningInfo);
    env->DeleteLocalRef(piCls);
    env->DeleteLocalRef(pkgInfo);
    if (signingInfo == nullptr) return false;

    jclass siCls = env->GetObjectClass(signingInfo);
    jmethodID midSigners = env->GetMethodID(
        siCls, "getApkContentsSigners",
        "()[Landroid/content/pm/Signature;");
    auto signers = static_cast<jobjectArray>(env->CallObjectMethod(signingInfo, midSigners));
    env->DeleteLocalRef(siCls);
    env->DeleteLocalRef(signingInfo);
    if (signers == nullptr) return false;

    jsize len = env->GetArrayLength(signers);
    bool matched = false;
    if (len == 1) {
        jobject sigObj = env->GetObjectArrayElement(signers, 0);
        if (sigObj != nullptr) {
            jclass sigCls = env->GetObjectClass(sigObj);
            jmethodID midBytes = env->GetMethodID(sigCls, "toByteArray", "()[B");
            auto certBytes = static_cast<jbyteArray>(env->CallObjectMethod(sigObj, midBytes));
            env->DeleteLocalRef(sigCls);
            env->DeleteLocalRef(sigObj);
            if (certBytes != nullptr) {
                jsize certLen = env->GetArrayLength(certBytes);
                jbyte* raw = env->GetByteArrayElements(certBytes, nullptr);
                if (raw != nullptr && size_t(certLen) == diskCert.size() &&
                    memcmp(raw, diskCert.data(), diskCert.size()) == 0) {
                    Sha256Ctx sha;
                    uint8_t digest[32];
                    char actualHex[65];
                    sha256Init(&sha);
                    sha256Update(&sha, reinterpret_cast<const uint8_t*>(raw), static_cast<size_t>(certLen));
                    sha256Final(&sha, digest);
                    toHexLower(digest, actualHex);
                    matched = !expectedHex[0] || constantTimeEqualsHex64(actualHex, expectedHex, strlen(expectedHex));
                }
                if (raw != nullptr) env->ReleaseByteArrayElements(certBytes, raw, JNI_ABORT);
                env->DeleteLocalRef(certBytes);
            }
        }
    }
    env->DeleteLocalRef(signers);
    return matched;
}

jint JNICALL nativeAuditEnvironment(JNIEnv* env, jclass /*clazz*/, jobject context, jboolean isDebug, jstring apkPath) {
    if (isDebug == JNI_TRUE || context == nullptr) {
        return FLAG_CLEAN;
    }
    jint flags = prctl(PR_SET_DUMPABLE, 0, 0, 0, 0) == 0 ? FLAG_CLEAN : (1 << 5);
    if (!checkExpectedPackageName(env, context)) {
        flags |= FLAG_PACKAGE_TAMPERED;
    }
    if (checkManifestDebuggable(env, context)) {
        flags |= FLAG_DEBUGGABLE_MANIFEST;
    }
    if (checkJvmDebuggerConnected(env) || checkTracerPid()) {
        flags |= FLAG_DEBUGGER_ATTACHED;
    }
    if (!verifyApkSignature(env, context, apkPath)) {
        flags |= FLAG_SIGNATURE_MISMATCH;
    }
    if (checkFridaProcessArtifacts()) {
        flags |= FLAG_FRIDA_DETECTED;
    }
    return flags;
}

jboolean JNICALL nativeVerifySealTable(JNIEnv* env, jclass /*clazz*/, jbyteArray sealBytes) {
    if (sealBytes == nullptr) return JNI_FALSE;
    jsize totalLen = env->GetArrayLength(sealBytes);
    if (totalLen <= 80 || totalLen > 2 * 1024 * 1024) return JNI_FALSE;

    std::vector<char> buf(static_cast<size_t>(totalLen));
    env->GetByteArrayRegion(sealBytes, 0, totalLen, reinterpret_cast<jbyte*>(buf.data()));

    // Header format: "#77SEAL1 <count> <64-hex-master-mac>\n"
    const char* p = buf.data();
    const char* end = p + buf.size();
    if (end - p < 10 || memcmp(p, "#77SEAL1 ", 9) != 0) return JNI_FALSE;
    p += 9;

    char* numEnd = nullptr;
    long expectedCount = strtol(p, &numEnd, 10);
    if (numEnd == p || expectedCount <= 0 || expectedCount > 50000 || numEnd >= end || *numEnd != ' ') {
        return JNI_FALSE;
    }
    p = numEnd + 1;
    if (end - p < 65 || p[64] != '\n') return JNI_FALSE;
    const char* expectedMasterHex = p;
    p += 65;

    uint8_t key[32];
    if (!deriveReleaseKey("77L-SEAL-V2", key)) return JNI_FALSE;
    HmacSha256Ctx hctx;
    hmacInit(&hctx, key);
    memset(key, 0, sizeof(key));

    std::string prefix = "77L-MASTER-V1";
    prefix.push_back('\0');
    prefix.append(std::to_string(expectedCount));
    prefix.push_back('\0');
    sha256Update(&hctx.inner, reinterpret_cast<const uint8_t*>(prefix.data()), prefix.size());

    long actualCount = 0;
    while (p < end) {
        const char* nl = static_cast<const char*>(memchr(p, '\n', static_cast<size_t>(end - p)));
        const char* lineEnd = (nl != nullptr) ? nl : end;
        size_t lineLen = static_cast<size_t>(lineEnd - p);
        if (lineLen > 0 && p[lineLen - 1] == '\r') --lineLen;
        if (lineLen > 0) {
            if (lineLen < 66 || p[64] != ' ') return JNI_FALSE;
            // Feed "<macHex>:<relPosix>\n" into master HMAC
            sha256Update(&hctx.inner, reinterpret_cast<const uint8_t*>(p), 64);
            const uint8_t colon = ':';
            sha256Update(&hctx.inner, &colon, 1);
            sha256Update(&hctx.inner, reinterpret_cast<const uint8_t*>(p + 65), lineLen - 65);
            const uint8_t lf = '\n';
            sha256Update(&hctx.inner, &lf, 1);
            ++actualCount;
        }
        p = (nl != nullptr) ? (nl + 1) : end;
    }

    if (actualCount != expectedCount) return JNI_FALSE;

    uint8_t masterDigest[32];
    char actualMasterHex[65];
    hmacFinal(&hctx, masterDigest);
    toHexLower(masterDigest, actualMasterHex);
    return constantTimeEqualsHex64(actualMasterHex, expectedMasterHex, 64) ? JNI_TRUE : JNI_FALSE;
}

jboolean JNICALL nativeVerifyAssetMac(
    JNIEnv* env,
    jclass /*clazz*/,
    jstring jRelPath,
    jbyteArray jContent,
    jstring jExpectedHex
) {
    if (jRelPath == nullptr || jContent == nullptr || jExpectedHex == nullptr) return JNI_FALSE;
    const char* relUtf = env->GetStringUTFChars(jRelPath, nullptr);
    const char* expUtf = env->GetStringUTFChars(jExpectedHex, nullptr);
    if (relUtf == nullptr || expUtf == nullptr) {
        if (relUtf) env->ReleaseStringUTFChars(jRelPath, relUtf);
        if (expUtf) env->ReleaseStringUTFChars(jExpectedHex, expUtf);
        return JNI_FALSE;
    }
    size_t relLen = strlen(relUtf);
    size_t expLen = strlen(expUtf);
    jsize contentLen = env->GetArrayLength(jContent);

    uint8_t key[32];
    if (!deriveReleaseKey("77L-SEAL-V2", key)) {
        env->ReleaseStringUTFChars(jRelPath, relUtf);
        env->ReleaseStringUTFChars(jExpectedHex, expUtf);
        return JNI_FALSE;
    }
    HmacSha256Ctx hctx;
    hmacInit(&hctx, key);
    memset(key, 0, sizeof(key));

    static constexpr uint8_t DOMAIN_TAG[11] = { '7','7','L','-','W','E','B','-','V','1','\0' };
    static constexpr uint8_t NUL = '\0';
    sha256Update(&hctx.inner, DOMAIN_TAG, sizeof(DOMAIN_TAG));
    sha256Update(&hctx.inner, reinterpret_cast<const uint8_t*>(relUtf), relLen);
    sha256Update(&hctx.inner, &NUL, 1);

    if (contentLen > 0) {
        auto* raw = static_cast<jbyte*>(env->GetPrimitiveArrayCritical(jContent, nullptr));
        if (raw == nullptr) {
            env->ReleaseStringUTFChars(jRelPath, relUtf);
            env->ReleaseStringUTFChars(jExpectedHex, expUtf);
            return JNI_FALSE;
        }
        sha256Update(&hctx.inner, reinterpret_cast<const uint8_t*>(raw), static_cast<size_t>(contentLen));
        env->ReleasePrimitiveArrayCritical(jContent, raw, JNI_ABORT);
    }

    uint8_t mac[32];
    char actualHex[65];
    hmacFinal(&hctx, mac);
    toHexLower(mac, actualHex);

    bool ok = constantTimeEqualsHex64(actualHex, expUtf, expLen);
    env->ReleaseStringUTFChars(jRelPath, relUtf);
    env->ReleaseStringUTFChars(jExpectedHex, expUtf);
    return ok ? JNI_TRUE : JNI_FALSE;
}

jbyteArray JNICALL nativeOpenAsset(JNIEnv* env, jclass cls, jstring path, jbyteArray bytes, jstring mac) {
    if (!nativeVerifyAssetMac(env, cls, path, bytes, mac)) return nullptr;
    const char* rawPath = env->GetStringUTFChars(path, nullptr);
    if (!rawPath) return nullptr;
    std::string name(rawPath);
    env->ReleaseStringUTFChars(path, rawPath);
    auto ends = [&](const char* ext) {
        size_t n = strlen(ext);
        return name.size() >= n && name.compare(name.size()-n, n, ext) == 0;
    };
    if (!ends(".js") && !ends(".css") && name != "web/index.html") return bytes;
    jsize n = env->GetArrayLength(bytes);
    if (n < 16) return nullptr;
    std::vector<uint8_t> buffer(static_cast<size_t>(n));
    env->GetByteArrayRegion(bytes, 0, n, reinterpret_cast<jbyte*>(buffer.data()));
    uint8_t key[32];
    if (env->ExceptionCheck() || !deriveReleaseKey("77L-CIPHER-V2", key)) return nullptr;
    bool ok = decodeWebAsset(buffer.data(), buffer.size(), key);
    for (volatile uint8_t& byte : key) byte = 0;
    if (!ok) return nullptr;
    jbyteArray result = env->NewByteArray(n-16);
    if (result) env->SetByteArrayRegion(result, 0, n-16, reinterpret_cast<const jbyte*>(buffer.data()+16));
    return result;
}

}  // namespace

JNIEXPORT jint JNICALL JNI_OnLoad(JavaVM* vm, void* /*reserved*/) {
    JNIEnv* env = nullptr;
    if (vm->GetEnv(reinterpret_cast<void**>(&env), JNI_VERSION_1_6) != JNI_OK || env == nullptr) {
        return JNI_ERR;
    }
    // "net/ankio/ledger/security/SecurityGuard" ^ 0x23
    static const uint8_t CLS_GUARD[] = {
        0x4d, 0x46, 0x57, 0x0c, 0x42, 0x4d, 0x48, 0x4a, 0x4c, 0x0c, 0x4f, 0x46, 0x47, 0x44, 0x46, 0x51,
        0x0c, 0x50, 0x46, 0x40, 0x56, 0x51, 0x4a, 0x57, 0x5a, 0x0c, 0x70, 0x46, 0x40, 0x56, 0x51, 0x4a,
        0x57, 0x5a, 0x64, 0x56, 0x42, 0x51, 0x47
    };
    std::string clsName = decodeXor(CLS_GUARD, sizeof(CLS_GUARD), 0x23);
    jclass cls = env->FindClass(clsName.c_str());
    if (cls == nullptr) {
        return JNI_ERR;
    }
    static const JNINativeMethod METHODS[] = {
        { "n0", "(Landroid/content/Context;ZLjava/lang/String;)I", reinterpret_cast<void*>(nativeAuditEnvironment) },
        { "n1", "([B)Z", reinterpret_cast<void*>(nativeVerifySealTable) },
        { "n2", "(Ljava/lang/String;[BLjava/lang/String;)Z", reinterpret_cast<void*>(nativeVerifyAssetMac) },
        { "n3", "(Ljava/lang/String;[BLjava/lang/String;)[B", reinterpret_cast<void*>(nativeOpenAsset) },
    };
    if (env->RegisterNatives(cls, METHODS, sizeof(METHODS) / sizeof(METHODS[0])) != 0) {
        env->DeleteLocalRef(cls);
        return JNI_ERR;
    }
    env->DeleteLocalRef(cls);
    return JNI_VERSION_1_6;
}
