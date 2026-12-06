"""Encode the approved first-screen texture tier without changing source art.

Creator's early loading background uses a 576 x 1248 derivative of the same
cart-and-animals scenery as the later loading screens; logo and UI atlas are shared.
The user approved texture tiers/compression. No painting or visual regeneration.
"""
from pathlib import Path
import hashlib
import json
import io
from PIL import Image, __version__ as pillow_version

root = Path(__file__).resolve().parents[2]
registration = json.loads((root / 'art/v61-ui-sources/asset-manifest.json').read_text())
assets = {row['name']: row for row in registration['assets']}
source = root / assets['loading-scenery']['sourcePath']
source_bytes = source.read_bytes()
sha = lambda data: hashlib.sha256(data).hexdigest()
assert sha(source_bytes) == assets['loading-scenery']['sourceSHA256']
image = Image.open(io.BytesIO(source_bytes))
size = (576, 1248)
assert image.width * size[1] == image.height * size[0], 'Preserve the exact artwork aspect.'
encoded = io.BytesIO()
image.convert('RGB').resize(size, Image.Resampling.LANCZOS).save(
    encoded, format='JPEG', quality=88, subsampling=0, optimize=True, progressive=False)
backdrop = encoded.getvalue()
logo_path = root / assets['brand-title']['path']
logo = logo_path.read_bytes()
assert sha(logo) == assets['brand-title']['sha256']
manifest_path = root / 'tools/wechat/brand-cache.json'
old = json.loads(manifest_path.read_text()) if manifest_path.exists() else None
if old:
    assert old['kind'] == 'v61-first-screen-texture-tier' and old['version'] in (1, 2)
files = []
for name, data, original, source_hash, dimensions in [
    ('brand-art.jpg', backdrop, assets['loading-scenery']['sourcePath'], sha(source_bytes), size),
    ('brand-title.png', logo, assets['brand-title']['path'], sha(logo), (1024, 384)),
    ('brand-ui.png', (root / assets['reference-controls']['path']).read_bytes(), assets['reference-controls']['path'], assets['reference-controls']['sha256'], (768,512)),
]:
    target = root / 'build-templates/wechatgame' / name
    if target.exists():
        expected = next((row['sha256'] for row in old['files'] if row['file'] == name), None) if old else assets['home-scenery' if name == 'brand-art.jpg' else 'brand-title']['sha256']
        assert sha(target.read_bytes()) in (expected, sha(data)), 'Refuse to overwrite an unregistered first-screen image.'
    files.append({'file': name, 'source': original, 'sourceSHA256': source_hash, 'sha256': sha(data),
                  'bytes': len(data), 'width': dimensions[0], 'height': dimensions[1]})
    target.write_bytes(data)
assert source.read_bytes() == source_bytes and logo_path.read_bytes() == logo
manifest = {'kind': 'v61-first-screen-texture-tier', 'version': 2,
    'scope': 'Reference 02 loading scenery, original brand title and native nine-slice controls; no flattened UI screen.',
    'encoding': {'background': 'JPEG Q88 4:4:4 baseline, Lanczos 576x1248', 'logo': 'unchanged registered PNG',
                 'encoder': 'Pillow', 'encoderVersion': pillow_version}, 'files': files}
manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + '\n')
print(json.dumps({'files': files, 'totalBytes': sum(row['bytes'] for row in files)}, ensure_ascii=False))
