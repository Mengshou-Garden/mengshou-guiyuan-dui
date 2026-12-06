"""Reproduce the four reviewed build-only JPEG files; never edit source PNGs.

This maintenance command needs Pillow and Node. Creator's normal build hook
uses the checked-in cache and Node built-ins, so the user needs no Python.
"""
from __future__ import annotations

import argparse
import hashlib
import io
import json
import math
from pathlib import Path
import subprocess

from PIL import Image, ImageChops, ImageStat, __version__ as pillow_version


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument('--project', type=Path, default=Path(__file__).resolve().parents[2])
    args = parser.parse_args()
    project = args.project.resolve()
    js = """
const fs = require('fs'), path = require('path');
const root = process.argv[1];
const { SPECS, opaquePngKey } = require(path.join(root, 'tools/wechat/jpeg-derivatives.cjs'));
process.stdout.write(JSON.stringify(SPECS.map(spec => ({...spec,
  sourceContentKey: opaquePngKey(fs.readFileSync(path.join(root, spec.source)), spec)}))));
"""
    specs = json.loads(subprocess.check_output(['node', '-e', js, str(project)], text=True))
    entries, files = {}, {}
    for spec in specs:
        source = project / spec['source']
        original_bytes = source.read_bytes()
        with Image.open(io.BytesIO(original_bytes)) as original:
            assert original.mode == 'RGB' and original.size == (spec['width'], spec['height'])
            assert not original.info, 'Image color/provenance metadata changed; review the encoder explicitly.'
            encoded = io.BytesIO()
            original.save(encoded, format='JPEG', quality=92, subsampling=0,
                          optimize=True, progressive=False)
            jpeg = encoded.getvalue()
            with Image.open(io.BytesIO(jpeg)) as decoded:
                decoded.load()
                assert decoded.size == original.size and decoded.mode == original.mode
                rms = ImageStat.Stat(ImageChops.difference(original, decoded)).rms
                mse = sum(value * value for value in rms) / 3
                psnr = 10 * math.log10(255 * 255 / mse)
            name = spec['uuid'] + '.jpg'
            files[name] = jpeg
            entries[spec['uuid']] = {
                'source': spec['source'], 'sourceSha256': hashlib.sha256(original_bytes).hexdigest(),
                'sourceContentKey': spec['sourceContentKey'], 'file': name,
                'sha256': hashlib.sha256(jpeg).hexdigest(), 'bytes': len(jpeg),
                'width': spec['width'], 'height': spec['height'],
                'psnrDb': round(psnr, 4), 'pixelIdentical': False,
            }
        assert source.read_bytes() == original_bytes, 'Source changed during JPEG preparation.'
    manifest = {
        'kind': 'registered-rgb-jpeg-derivatives', 'version': 1,
        'purpose': 'Build-only opaque background encoding; original PNGs and UUIDs are retained.',
        'encoding': {'format': 'JPEG', 'quality': 92, 'subsampling': '4:4:4',
                     'optimize': True, 'progressive': False, 'encoder': 'Pillow', 'encoderVersion': pillow_version},
        'entries': entries,
    }
    output = project / 'tools/wechat/jpeg-cache'
    output.mkdir(parents=True, exist_ok=True)
    for name, data in files.items():
        target = output / name
        if target.exists():
            assert target.read_bytes() == data, 'Existing cache differs; review and version a new encoding first.'
        else:
            target.write_bytes(data)
    data = (json.dumps(manifest, ensure_ascii=False, indent=2) + '\n').encode()
    target = output / 'manifest.json'
    if target.exists():
        assert target.read_bytes() == data, 'Existing manifest differs; do not overwrite an unknown encoding.'
    else:
        target.write_bytes(data)
    print(json.dumps({'files': len(files), 'encodedBytes': sum(map(len, files.values())),
                      'sourcePngsChanged': False, 'encoding': manifest['encoding']}, ensure_ascii=False, indent=2))


if __name__ == '__main__':
    main()
