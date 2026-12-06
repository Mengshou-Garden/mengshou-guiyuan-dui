"""Reproducible resolution/encoding derivatives. Original AI sources remain intact.

The user explicitly approved texture resolution tiers and compression. This is
the build-time encoding step, not painting or reconstructing a target screen.
"""
from pathlib import Path
import hashlib, json, shutil, uuid
from PIL import Image

ROOT = Path(__file__).resolve().parents[3]
SOURCE = ROOT / 'art/v61-ui-sources'
DEST = ROOT / 'assets/ui-v61'
DEST.mkdir(parents=True, exist_ok=True)
namespace = uuid.UUID('a3e1cb00-4f0a-4c2a-9dea-c23c82976cf1')
sizes = {'home-scenery':(768,1664), 'brand-title':(1024,384), 'npc-portraits':(1152,768),
         'item-icons':(1024,768), 'building-vignettes':(1152,768), 'ui-surfaces':(768,512),
         'loading-scenery':(768,1664), 'home-mode-vignettes':(1024,512),
         'pharmacy-scenery':(768,576), 'clinic-scenery':(576,768),
         'reference-controls':(768,512), 'reference-icons':(1152,768),
         'campaign-chapter-scenes':(1152,768), 'campaign-map-scenery':(576,1123),
         'campaign-victory-scenery':(576,1248), 'campaign-cosmetic-stage':(768,512),
         'bell-choice-vignettes':(1024,512), 'visitor-scenery':(768,512), 'campaign-station-scenery':(576,1248),
         'save-status-icons':(1024,512),'settings-scenery':(768,1664),
         'care-scenery':(768,576),'bell-story-scenery':(768,576),'campaign-garage':(224,280),
         'park-map-scenery':(576,768),
         'reference-pharmacy':(852,1846),'reference-harvest':(852,1846),
         'reference-chapters':(898,1752),'reference-collection':(852,1846)}
reference_sources = {'home-scenery':'home', 'loading-scenery':'loading', 'home-mode-vignettes':'home',
                     'pharmacy-scenery':'world', 'clinic-scenery':'world',
                     'reference-controls':'shared', 'reference-icons':'shared',
                     'campaign-chapter-scenes':'campaign', 'campaign-map-scenery':'campaign',
                     'campaign-victory-scenery':'campaign', 'campaign-cosmetic-stage':'campaign',
                     'bell-choice-vignettes':'world','visitor-scenery':'world','campaign-station-scenery':'campaign',
                     'save-status-icons':'shared','settings-scenery':'home',
                     'care-scenery':'world','bell-story-scenery':'world','campaign-garage':'campaign',
                     'park-map-scenery':'world',
                     'reference-pharmacy':'approved','reference-harvest':'approved',
                     'reference-chapters':'approved','reference-collection':'approved'}
jpeg_names={'home-scenery','loading-scenery','pharmacy-scenery','clinic-scenery',
            'campaign-chapter-scenes','campaign-map-scenery','campaign-victory-scenery','campaign-cosmetic-stage',
            'visitor-scenery','campaign-station-scenery','settings-scenery','care-scenery','bell-story-scenery','park-map-scenery',
            'reference-pharmacy','reference-harvest','reference-chapters','reference-collection'}

# Approved R4 pages retain source dimensions and load on demand at runtime.
sizes['reference-01']=(852, 1846)
reference_sources['reference-01']='approved'
jpeg_names.add('reference-01')
sizes['reference-02']=(852, 1846)
reference_sources['reference-02']='approved'
jpeg_names.add('reference-02')
sizes['reference-03']=(830, 1896)
reference_sources['reference-03']='approved'
jpeg_names.add('reference-03')
sizes['reference-04']=(830, 1894)
reference_sources['reference-04']='approved'
jpeg_names.add('reference-04')
sizes['reference-05']=(830, 1894)
reference_sources['reference-05']='approved'
jpeg_names.add('reference-05')
sizes['reference-06']=(830, 1895)
reference_sources['reference-06']='approved'
jpeg_names.add('reference-06')
sizes['reference-07']=(830, 1895)
reference_sources['reference-07']='approved'
jpeg_names.add('reference-07')
sizes['reference-08']=(852, 1846)
reference_sources['reference-08']='approved'
jpeg_names.add('reference-08')
sizes['reference-09']=(899, 1750)
reference_sources['reference-09']='approved'
jpeg_names.add('reference-09')
sizes['reference-11']=(852, 1846)
reference_sources['reference-11']='approved'
jpeg_names.add('reference-11')
sizes['reference-12']=(852, 1846)
reference_sources['reference-12']='approved'
jpeg_names.add('reference-12')
sizes['reference-13']=(852, 1846)
reference_sources['reference-13']='approved'
jpeg_names.add('reference-13')
sizes['reference-15']=(852, 1846)
reference_sources['reference-15']='approved'
jpeg_names.add('reference-15')
sizes['reference-16']=(852, 1846)
reference_sources['reference-16']='approved'
jpeg_names.add('reference-16')
sizes['reference-18']=(898, 1751)
reference_sources['reference-18']='approved'
jpeg_names.add('reference-18')
sizes['reference-19']=(863, 1822)
reference_sources['reference-19']='approved'
jpeg_names.add('reference-19')
sizes['reference-20']=(863, 1822)
reference_sources['reference-20']='approved'
jpeg_names.add('reference-20')
sizes['reference-21']=(862, 1824)
reference_sources['reference-21']='approved'
jpeg_names.add('reference-21')
sizes['reference-22']=(852, 1846)
reference_sources['reference-22']='approved'
jpeg_names.add('reference-22')
sizes['reference-23']=(852, 1846)
reference_sources['reference-23']='approved'
jpeg_names.add('reference-23')
sizes['reference-25']=(852, 1846)
reference_sources['reference-25']='approved'
jpeg_names.add('reference-25')
sizes['reference-26']=(899, 1750)
reference_sources['reference-26']='approved'
jpeg_names.add('reference-26')
sizes['reference-27']=(853, 1844)
reference_sources['reference-27']='approved'
jpeg_names.add('reference-27')
sizes['reference-28']=(830, 1894)
reference_sources['reference-28']='approved'
jpeg_names.add('reference-28')
sizes['reference-29']=(852, 1846)
reference_sources['reference-29']='approved'
jpeg_names.add('reference-29')
sizes['reference-30']=(864, 1821)
reference_sources['reference-30']='approved'
jpeg_names.add('reference-30')
sizes['reference-31']=(863, 1823)
reference_sources['reference-31']='approved'
jpeg_names.add('reference-31')
sizes['reference-32']=(830, 1894)
reference_sources['reference-32']='approved'
jpeg_names.add('reference-32')
sizes['reference-33']=(830, 1894)
reference_sources['reference-33']='approved'
jpeg_names.add('reference-33')
sizes['reference-34']=(852, 1847)
reference_sources['reference-34']='approved'
jpeg_names.add('reference-34')
sizes['reference-35']=(852, 1846)
reference_sources['reference-35']='approved'
jpeg_names.add('reference-35')
sizes['reference-36']=(830, 1896)
reference_sources['reference-36']='approved'
jpeg_names.add('reference-36')
sizes['reference-37']=(852, 1846)
reference_sources['reference-37']='approved'
jpeg_names.add('reference-37')
sizes['reference-38']=(934, 1684)
reference_sources['reference-38']='approved'
jpeg_names.add('reference-38')
sizes['cosmetic-illustrations']=(2048,864)
reference_sources['cosmetic-illustrations']='cosmetics'
sizes['bell-porch-unselected']=(354,251)
reference_sources['bell-porch-unselected']='world'
sizes['campaign-brand-cutout']=(662,230)
reference_sources['campaign-brand-cutout']='campaign'
sizes['hint-crown-cutout']=(612,192)
reference_sources['hint-crown-cutout']='campaign'
sizes['campaign-reference-scenery']=(863,1822)
reference_sources['campaign-reference-scenery']='r5/campaign'
jpeg_names.add('campaign-reference-scenery')
sizes['campaign-reference-actors']=(1774,887)
reference_sources['campaign-reference-actors']='r5/campaign'
reference_filenames={'reference-r5-dialogue-zhou': 'dialogue-zhou', 'reference-r5-inventory-empty': 'inventory-empty', 'reference-r5-diary-empty': 'diary-empty', 'reference-r5-journal-history': 'journal-history'}
sizes['reference-r5-dialogue-zhou']=(830, 1894)
reference_sources['reference-r5-dialogue-zhou']='r5/life'
jpeg_names.add('reference-r5-dialogue-zhou')
sizes['reference-r5-inventory-empty']=(852, 1846)
reference_sources['reference-r5-inventory-empty']='r5/life'
jpeg_names.add('reference-r5-inventory-empty')
sizes['reference-r5-diary-empty']=(852, 1846)
reference_sources['reference-r5-diary-empty']='r5/life'
jpeg_names.add('reference-r5-diary-empty')
sizes['reference-r5-journal-history']=(852, 1846)
reference_sources['reference-r5-journal-history']='r5/life'
jpeg_names.add('reference-r5-journal-history')
# R6: the newly uploaded 38-page set is authoritative for these revised pages.
for name in ['reference-pharmacy','reference-harvest','reference-chapters']:
    reference_sources[name]='r6-upload'
for name,size in [('r6-queue-rabbit',(1254,1254)),('r6-queue-penguin',(1254,1254)),('r6-queue-monkey',(1254,1254)),('r6-queue-paper',(2172,724))]:
    sizes[name]=size
    reference_sources[name]='r6/campaign'
# Reference boards and their transparent pieces must sample identical colours.
# Re-encoding an opaque board as JPEG introduced visible rectangular seams
# against the lossless original-PNG cutouts. Preserve these 42 source files.
exact_reference_names={name for name in sizes if name.startswith('reference-') and name not in {'reference-controls','reference-icons'}}
jpeg_names.difference_update(exact_reference_names)
report=[]
for name, size in sizes.items():
    source = ROOT/'art/v61-reference'/reference_sources[name]/(reference_filenames.get(name,name)+'.png') if name in reference_sources else SOURCE/(name+'.png')
    original=Image.open(source)
    image=original.resize(size, Image.Resampling.LANCZOS)
    extension='.jpg' if name in jpeg_names else '.png'
    target=DEST/(name+extension)
    # Exact UI boards retain original bytes as well as source dimensions.
    if name in exact_reference_names:
        if original.size != size: raise ValueError('Reference board dimensions must stay exact: '+name)
        shutil.copyfile(source,target)
    elif extension=='.jpg': image.convert('RGB').save(target,quality=84,subsampling=2,optimize=True)
    else: image.convert('RGBA').save(target,optimize=True,compress_level=9)
    # Only remove this generator's superseded registered encoding.
    superseded=DEST/(name+('.jpg' if extension=='.png' else '.png'))
    for old in [superseded,Path(str(superseded)+'.meta')]:
        if old.exists(): old.unlink()
    asset_uuid=str(uuid.uuid5(namespace,name))
    meta={'ver':'1.0.27','importer':'image','imported':True,'uuid':asset_uuid,'files':['.json',extension],
          'subMetas':{},'userData':{'type':'raw','hasAlpha':extension=='.png','redirect':'','fixAlphaTransparencyArtifacts':False}}
    Path(str(target)+'.meta').write_text(json.dumps(meta,ensure_ascii=False,indent=2)+'\n')
    report.append({'name':name,'path':str(target.relative_to(ROOT)),'sourcePath':str(source.relative_to(ROOT)),'uuid':asset_uuid,'sourceSize':original.size,'size':size,
                   'sourceSHA256':hashlib.sha256(source.read_bytes()).hexdigest(),'sha256':hashlib.sha256(target.read_bytes()).hexdigest(),
                   'bytes':target.stat().st_size,'encoding':'Original reference PNG, byte-identical source' if name in exact_reference_names else 'JPEG Q84 4:2:0' if extension=='.jpg' else 'PNG RGBA8 lossless, continuous alpha; no palette quantization'})
meta={'ver':'1.2.0','importer':'directory','imported':True,'uuid':str(uuid.uuid5(namespace,'bundle')),
      'files':[],'subMetas':{},'userData':{'isBundle':True,'bundleName':'uiv61','priority':1,'compressionType':{},'isRemoteBundle':{},'bundleConfigID':'default'}}
Path(str(DEST)+'.meta').write_text(json.dumps(meta,indent=2)+'\n')
(SOURCE/'asset-manifest.json').write_text(json.dumps({'version':'6.1','assets':report,'totalBytes':sum(r['bytes'] for r in report)},ensure_ascii=False,indent=2)+'\n')
print(json.dumps({'totalBytes':sum(r['bytes'] for r in report),'assets':report},ensure_ascii=False))
