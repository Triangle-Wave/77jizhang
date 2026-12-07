#!/usr/bin/env python3
"""Build on-demand signed ZIP theme packs and slim APK bundled web/themes assets.

Keeps in the APK:
  - Full `classic` and `theme-2` (default free theme + base layout)
  - All executable/style `.js` and `.css` across every theme (so Release ChaCha20 + HMAC seal covers 100% of code)
  - Catalog mascots & fallback object icons needed by the Theme Boutique poster wall
  - Curated 8 first-use onboarding themes' 4 preview scenes (`home`, `ledger`, `manual`, `plans`)
  - Compact 380px-wide WebP `previews/home.webp` poster thumbnails for all other themes
  - `web/themes/pack-manifest.json` (cryptographically sealed by prepare-assets.cjs)

Writes downloadable `<theme-id>.zip` archives and `manifest.json` into `backend/theme-packs/`.
"""
from __future__ import annotations

import argparse
import hashlib
import io
import json
import os
import re
import shutil
import zipfile
from pathlib import Path

try:
    from PIL import Image
except ImportError:
    Image = None

BUNDLED_THEME_IDS = {"classic", "theme-0", "theme-2", "theme-3"}
CURATED_FIRST_USE_THEMES = {
    "theme-2",
    "theme-3",
}
CURATED_SCENES = ("home", "ledger", "manual", "plans")
EXCLUDED_EXTS = {".md", ".markdown", ".map", ".ts", ".mts"}
CODE_EXTS = {".js", ".css", ".html"}
ALREADY_COMPRESSED_EXTS = {".webp", ".png", ".jpg", ".jpeg", ".woff2", ".mp3", ".ogg"}
POSTER_MAX_WIDTH = 380
POSTER_WEBP_QUALITY = 76


def sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(256 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def collect_catalog_keep_paths(source_themes: Path) -> dict[str, set[str]]:
    """Return {theme_id: {rel_path_inside_theme, ...}} that must remain in base APK."""
    keeps: dict[str, set[str]] = {}

    def add(theme_id: str, rel_inside_theme: str) -> None:
        clean = rel_inside_theme.strip().lstrip("/").replace("\\", "/")
        if clean:
            keeps.setdefault(theme_id, set()).add(clean)

    # 1. Parse THEME_CATALOG & FLAGSHIP_META from theme-2/pages/theme-settings.js
    ts_path = source_themes / "theme-2" / "pages" / "theme-settings.js"
    if ts_path.is_file():
        ts_txt = ts_path.read_text(encoding="utf-8")
        for m in re.finditer(r"'(theme-[a-z0-9-]+)'\s*:\s*\[[^\]]*?'((?:assets|art)/[^']+)'", ts_txt):
            add(m.group(1), m.group(2))
        for m in re.finditer(r"themes/(theme-[a-z0-9-]+)/((?:assets|art)/[^'\"`\s)]+)", ts_txt):
            add(m.group(1), m.group(2))

    # 2. Parse CURATED_THEMES from theme-2/pages/first-use.js
    fu_path = source_themes / "theme-2" / "pages" / "first-use.js"
    if fu_path.is_file():
        fu_txt = fu_path.read_text(encoding="utf-8")
        for m in re.finditer(r"themes/(theme-[a-z0-9-]+)/((?:assets|art)/[^'\"`\s)]+)", fu_txt):
            add(m.group(1), m.group(2))

    # 3. Parse catalogCard() image references in each theme's manifest.js
    for entry in sorted(source_themes.iterdir()):
        if not entry.is_dir() or entry.name in BUNDLED_THEME_IDS:
            continue
        tid = entry.name
        add(tid, "assets/objects/books.webp")
        manifest_js = entry / "manifest.js"
        if manifest_js.is_file():
            txt = manifest_js.read_text(encoding="utf-8")
            for m in re.finditer(r"((?:assets|art)/[A-Za-z0-9_./-]+\.(?:webp|png|svg))", txt):
                window = txt[max(0, m.start() - 280) : min(len(txt), m.end() + 120)]
                if "catalogCard" in window:
                    add(tid, m.group(1))
        if tid in CURATED_FIRST_USE_THEMES:
            for sc in CURATED_SCENES:
                add(tid, f"previews/{sc}.webp")

    return keeps


def iter_theme_pack_files(theme_dir: Path) -> list[tuple[str, Path]]:
    """List all non-code media files inside a downloadable theme directory."""
    items: list[tuple[str, Path]] = []
    for root, dirs, files in os.walk(theme_dir):
        dirs[:] = sorted(d for d in dirs if not d.startswith("."))
        for fname in sorted(files):
            if fname.startswith("."):
                continue
            full = Path(root) / fname
            rel = full.relative_to(theme_dir).as_posix()
            ext = full.suffix.lower()
            if ext in EXCLUDED_EXTS or ext in CODE_EXTS:
                continue
            items.append((rel, full))
    items.sort(key=lambda pair: pair[0])
    return items


def build_or_reuse_pack(
    theme_id: str,
    theme_dir: Path,
    packs_out: Path,
    cache_dir: Path,
) -> dict:
    entries = iter_theme_pack_files(theme_dir)
    stat_sig = "|".join(
        f"{rel}:{p.stat().st_size}:{p.stat().st_mtime_ns}" for rel, p in entries
    )
    fingerprint = sha256_bytes(stat_sig.encode("utf-8"))
    zip_path = packs_out / f"{theme_id}.zip"
    meta_path = cache_dir / f"{theme_id}.meta.json"

    if zip_path.is_file() and meta_path.is_file():
        try:
            cached = json.loads(meta_path.read_text(encoding="utf-8"))
            if (
                cached.get("fingerprint") == fingerprint
                and cached.get("zipBytes") == zip_path.stat().st_size
            ):
                return cached["record"]
        except Exception:
            pass

    packs_out.mkdir(parents=True, exist_ok=True)
    cache_dir.mkdir(parents=True, exist_ok=True)
    tmp_zip = cache_dir / f"{theme_id}.zip.tmp"
    file_hashes: dict[str, str] = {}

    with zipfile.ZipFile(tmp_zip, "w") as zf:
        for rel, full in entries:
            raw = full.read_bytes()
            file_hashes[rel] = sha256_bytes(raw)
            info = zipfile.ZipInfo(filename=rel, date_time=(2026, 1, 1, 0, 0, 0))
            info.compress_type = (
                zipfile.ZIP_STORED
                if full.suffix.lower() in ALREADY_COMPRESSED_EXTS
                else zipfile.ZIP_DEFLATED
            )
            info.external_attr = 0o644 << 16
            zf.writestr(info, raw)

    zip_bytes = tmp_zip.stat().st_size
    zip_sha = sha256_file(tmp_zip)
    shutil.move(str(tmp_zip), str(zip_path))

    record = {
        "zipSha256": zip_sha,
        "zipBytes": zip_bytes,
        "fileCount": len(file_hashes),
        "files": file_hashes,
    }
    meta_path.write_text(
        json.dumps({"fingerprint": fingerprint, "zipBytes": zip_bytes, "record": record}, ensure_ascii=False),
        encoding="utf-8",
    )
    return record


def build_poster_thumbnail(src_webp: Path, cache_dir: Path) -> bytes:
    raw = src_webp.read_bytes()
    if Image is None:
        return raw
    sig = f"poster-v1:{POSTER_MAX_WIDTH}:{POSTER_WEBP_QUALITY}:{src_webp.stat().st_size}:{src_webp.stat().st_mtime_ns}"
    key = sha256_bytes(sig.encode("utf-8"))[:24]
    thumb_cache = cache_dir / "posters" / f"{key}.webp"
    if thumb_cache.is_file():
        return thumb_cache.read_bytes()
    with Image.open(io.BytesIO(raw)) as im:
        w, h = im.size
        if w <= POSTER_MAX_WIDTH:
            out_bytes = raw
        else:
            new_h = max(1, round(h * (POSTER_MAX_WIDTH / float(w))))
            resized = im.resize((POSTER_MAX_WIDTH, new_h), Image.Resampling.LANCZOS)
            buf = io.BytesIO()
            resized.save(buf, format="WEBP", quality=POSTER_WEBP_QUALITY, method=4)
            cand = buf.getvalue()
            out_bytes = cand if len(cand) < len(raw) else raw
    thumb_cache.parent.mkdir(parents=True, exist_ok=True)
    thumb_cache.write_bytes(out_bytes)
    return out_bytes


def remove_empty_dirs(root: Path) -> None:
    for cur, dirs, _ in os.walk(root, topdown=False):
        for d in dirs:
            p = Path(cur) / d
            try:
                if not any(p.iterdir()):
                    p.rmdir()
            except OSError:
                pass


def slim_generated_themes(
    source_themes: Path,
    gen_themes: Path,
    packs_out: Path,
    cache_dir: Path,
) -> None:
    keeps_by_theme = collect_catalog_keep_paths(source_themes)
    packs_manifest: dict[str, dict] = {}
    removed_files = 0
    saved_bytes = 0

    for src_entry in sorted(source_themes.iterdir(), key=lambda p: p.name):
        if not src_entry.is_dir():
            continue
        tid = src_entry.name
        if tid in BUNDLED_THEME_IDS or not tid.startswith("theme-"):
            continue

        record = build_or_reuse_pack(tid, src_entry, packs_out, cache_dir)
        packs_manifest[tid] = record

        gen_theme_dir = gen_themes / tid
        if not gen_theme_dir.is_dir():
            continue

        keep_rels = keeps_by_theme.get(tid, set())
        for root, _, files in os.walk(gen_theme_dir):
            for fname in files:
                full = Path(root) / fname
                rel = full.relative_to(gen_theme_dir).as_posix()
                ext = full.suffix.lower()
                if ext in CODE_EXTS:
                    continue
                if rel in keep_rels:
                    continue
                if rel == "previews/home.webp":
                    src_home = src_entry / "previews" / "home.webp"
                    if src_home.is_file():
                        old_sz = full.stat().st_size
                        thumb = build_poster_thumbnail(src_home, cache_dir)
                        full.write_bytes(thumb)
                        saved_bytes += max(0, old_sz - len(thumb))
                    continue
                saved_bytes += full.stat().st_size
                full.unlink()
                removed_files += 1

        remove_empty_dirs(gen_theme_dir)

    pack_doc = {
        "version": 1,
        "bundledThemes": sorted(BUNDLED_THEME_IDS),
        "packs": packs_manifest,
    }
    encoded_full = json.dumps(pack_doc, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    (gen_themes / "pack-manifest.json").write_bytes(encoded_full)

    public_summary = {
        "version": 1,
        "packs": {
            tid: {
                "zipSha256": info["zipSha256"],
                "zipBytes": info["zipBytes"],
                "fileCount": info["fileCount"],
            }
            for tid, info in packs_manifest.items()
        },
    }
    packs_out.mkdir(parents=True, exist_ok=True)
    (packs_out / "manifest.json").write_bytes(
        json.dumps(public_summary, ensure_ascii=False, indent=2).encode("utf-8")
    )
    print(
        f"Packaged {len(packs_manifest)} on-demand theme packs; "
        f"slimmed {removed_files} files ({saved_bytes / 1048576:.2f} MiB) from bundled APK assets."
    )


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source-web", required=True, type=Path)
    parser.add_argument("--generated-web", required=True, type=Path)
    parser.add_argument("--packs-out", required=True, type=Path)
    parser.add_argument("--cache-dir", required=True, type=Path)
    args = parser.parse_args()

    source_themes = args.source_web.resolve() / "themes"
    gen_themes = args.generated_web.resolve() / "themes"
    if not source_themes.is_dir() or not gen_themes.is_dir():
        raise RuntimeError(f"Invalid themes directories: {source_themes} -> {gen_themes}")

    slim_generated_themes(
        source_themes=source_themes,
        gen_themes=gen_themes,
        packs_out=args.packs_out.resolve(),
        cache_dir=args.cache_dir.resolve(),
    )


if __name__ == "__main__":
    main()
