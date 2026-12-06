"""Prepare the offline texture derivatives consumed by the Creator build hook."""

import argparse
import hashlib
import io
import json
import re
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from PIL import Image, ImageChops, ImageStat


IMAGE_SUFFIXES = {".png", ".jpg", ".jpeg"}
NATIVE_PATH = re.compile(
    r"(?:assets|subpackages)/([A-Za-z0-9_-]+)/native/[a-f0-9]{2}/"
    r"([a-f0-9-]{36})(\.png|\.jpe?g)"
)
STARTUP_PNGS = {"assets/ui-v61/brand-title.png", "assets/ui-v61/reference-controls.png"}


def sha256(data):
    return hashlib.sha256(data).hexdigest()


def sources_by_uuid(project):
    sources = {}
    for meta in (project / "assets").rglob("*.meta"):
        image_path = meta.with_suffix("")
        if image_path.suffix.lower() not in IMAGE_SUFFIXES or not image_path.is_file():
            continue
        item = json.loads(meta.read_text(encoding="utf-8-sig"))
        if item.get("importer") != "image":
            continue
        if item["uuid"] in sources:
            raise ValueError(f"Duplicate image UUID: {item['uuid']}")
        sources[item["uuid"]] = image_path
    return sources


def encode(source, exported, quality, alpha_quality):
    with Image.open(io.BytesIO(source)) as original, Image.open(io.BytesIO(exported)) as native:
        rgba = original.convert("RGBA")
        alpha = rgba.getchannel("A")
        has_alpha = alpha.getextrema() != (255, 255)
        if source != exported:
            raw = native.convert("RGBA")
            if rgba.size != raw.size or raw.getchannel("A").tobytes() != alpha.tobytes():
                return None
            # Ignore only unobservable RGB underneath completely transparent pixels.
            visible = alpha.point(lambda value: 255 if value else 0)
            difference = ImageChops.difference(rgba.convert("RGB"), raw.convert("RGB"))
            if any(maximum for _, maximum in Image.composite(
                    difference, Image.new("RGB", raw.size), visible).getextrema()):
                return None
        color = rgba if has_alpha else rgba.convert("RGB")
        result = io.BytesIO()
        selected_quality = alpha_quality if has_alpha else quality
        color.save(result, "WEBP", quality=selected_quality, method=4, alpha_quality=100, exact=True)
        payload = result.getvalue()
        if len(exported) - len(payload) < 2048:
            return None
        with Image.open(io.BytesIO(payload)) as decoded:
            actual = decoded.convert("RGBA")
            if actual.size != rgba.size or actual.getchannel("A").tobytes() != alpha.tobytes():
                raise ValueError("WebP derivative changed image dimensions or alpha")
            # Compare visible raster colors on a neutral background independently of alpha.
            background = Image.new("RGB", rgba.size, "#ddded7")
            before = Image.composite(rgba.convert("RGB"), background, alpha)
            after = Image.composite(actual.convert("RGB"), background, alpha)
            channel_mae = ImageStat.Stat(ImageChops.difference(before, after)).mean
        return payload, rgba.size, selected_quality, has_alpha, sha256(alpha.tobytes()), round(sum(channel_mae) / 3, 3)


def build(project, raw, destination, quality, alpha_quality):
    sources = sources_by_uuid(project)
    work = sorted(file for file in raw.rglob("*") if file.is_file()
                  and file.suffix.lower() in IMAGE_SUFFIXES and file.stat().st_size >= 10000)

    def process(file):
        match = NATIVE_PATH.fullmatch(file.relative_to(raw).as_posix())
        if match is None:
            return None
        bundle, uuid, extension = match.groups()
        source = sources.get(uuid)
        if source is None:
            return None
        relative = source.relative_to(project).as_posix()
        if relative in STARTUP_PNGS:
            return None
        source_bytes, native_bytes = source.read_bytes(), file.read_bytes()
        encoded = encode(source_bytes, native_bytes, quality, alpha_quality)
        if encoded is None:
            return None
        payload, size, selected_quality, has_alpha, alpha_hash, visible_error = encoded
        return {
            "bundle": bundle, "uuid": uuid, "source": relative, "extension": extension,
            "sourceSha256": sha256(source_bytes), "exportSha256": sha256(native_bytes),
            "width": size[0], "height": size[1], "quality": selected_quality,
            "hasAlpha": has_alpha, "alphaSha256": alpha_hash, "visibleMeanError": visible_error,
            "file": uuid + ".webp", "sha256": sha256(payload), "bytes": len(payload),
            "exportBytes": len(native_bytes),
        }, payload

    destination.mkdir(parents=True, exist_ok=False)
    entries = []
    with ThreadPoolExecutor(max_workers=7) as pool:
        for result in pool.map(process, work):
            if result is None:
                continue
            entry, payload = result
            (destination / entry["file"]).write_bytes(payload)
            entries.append(entry)
    if not entries:
        raise ValueError("No matching native textures found in the Creator export")
    manifest = {"kind": "wechat-local-webp-textures", "version": 1, "entries": entries}
    (destination / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    saved = sum(entry["exportBytes"] - entry["bytes"] for entry in entries)
    total = sum(file.stat().st_size for file in raw.rglob("*") if file.is_file())
    print(f"Textures: {len(entries)}, alpha: {sum(e['hasAlpha'] for e in entries)}, savings: {saved}, remaining: {total - saved}")
    print(f"Visible composite mean error: max {max(e['visibleMeanError'] for e in entries)}, "
          f"mean {sum(e['visibleMeanError'] for e in entries) / len(entries):.3f} on a 0–255 scale")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--project", required=True, type=Path)
    parser.add_argument("--build", required=True, type=Path)
    parser.add_argument("--out", required=True, type=Path)
    parser.add_argument("--quality", type=int, default=74)
    parser.add_argument("--alpha-quality", type=int, default=80)
    args = parser.parse_args()
    build(args.project.resolve(), args.build.resolve(), args.out.resolve(), args.quality, args.alpha_quality)
