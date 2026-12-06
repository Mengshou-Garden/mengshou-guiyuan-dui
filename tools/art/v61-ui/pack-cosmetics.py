"""Pack independently generated transparent originals without repainting them.

Run before prepare-assets.py. Source filenames and atlas slots are recorded in
asset-provenance.json; source originals are never overwritten.
"""
from pathlib import Path
import hashlib
import json
from PIL import Image

ROOT = Path(__file__).resolve().parents[3]
SOURCE = ROOT / 'art/v61-reference/cosmetics'
manifest = json.loads((SOURCE / 'asset-provenance.json').read_text())
layout = manifest['layout']
width, height = layout['size']
cell_width, cell_height = layout['cell']
atlas = Image.new('RGBA', (width, height), (0, 0, 0, 0))
for item in manifest['assets']:
    path = SOURCE / item['sourceFile']
    if hashlib.sha256(path.read_bytes()).hexdigest() != item['sourceSHA256']:
        raise ValueError('Original changed: ' + item['sourceFile'])
    original = Image.open(path).convert('RGBA')
    bounds = original.getchannel('A').getbbox()
    if not bounds:
        raise ValueError('Empty original: ' + item['sourceFile'])
    image = original.crop(bounds)
    image.thumbnail((cell_width - 8, cell_height - 8), Image.Resampling.LANCZOS)
    index = item['index']
    x = index % layout['columns'] * cell_width + (cell_width - image.width) // 2
    y = index // layout['columns'] * cell_height + (cell_height - image.height) // 2
    atlas.alpha_composite(image, (x, y))
atlas.save(SOURCE / 'cosmetic-illustrations.png', optimize=True)
print(json.dumps({'independentOriginals': len(manifest['assets']), 'atlas': 'cosmetic-illustrations.png', 'size': layout['size']}))
