#pragma once
#include <cstdint>
#include <vector>

// Reads the current signer identity. Full APK signature/content verification is done by
// Android at install time and by apksigner in the release pipeline.
bool apkSignerCertificate(const char* file, int sdk, std::vector<uint8_t>& cert);
