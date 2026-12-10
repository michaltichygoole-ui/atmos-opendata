"""Import verified data only from the last publicly published Pages generation."""
import datetime as dt
import json
from pathlib import Path, PurePosixPath
import re
import sys
import tarfile

from verify_cached_atlas import verify

API_FILES = {
    'manifest.json','inventory.json','layers.json','models.json','marine.json','cities.json',
    'radar.json','satellite.json','availability.json','health.json','licenses.json','operations.json',
}
LIMIT = 120*1024**2
DATA_FILE = re.compile(r'^\d{8}T\d{6}Z-[\w-]+\.(?:png|webp|json|bin)$')


def restore(archive, site, expected, metadata_requests):
    if not re.fullmatch(r'\d{8}T\d{6}Z',expected):
        raise ValueError('Public generation missing')
    api = site/'api/v2'
    atlas = site/'pocasi/data/atlas'
    atlas.mkdir(parents=True,exist_ok=False)
    copied = set()
    bytes_copied = 0
    with tarfile.open(archive,mode='r:*') as source:
        for member in source:
            path = PurePosixPath(member.name)
            if path.parent.as_posix()=='api/v2' and path.name in API_FILES:
                target = api/path.name
            elif path.parent.as_posix()=='pocasi/data/atlas' and (
                    path.name=='manifest.json' or DATA_FILE.fullmatch(path.name)):
                target = atlas/path.name
            else:
                continue
            bytes_copied += member.size
            if (not member.isfile() or not 0<member.size<=4*1024**2 or bytes_copied>LIMIT or target in copied):
                raise ValueError('Invalid member in Pages artifact')
            copied.add(target)
            with source.extractfile(member) as stream:
                target.write_bytes(stream.read())
    if not all(api/file in copied for file in API_FILES-{'operations.json'}):
        raise ValueError('Previous public catalogue is incomplete')
    pointer = json.loads((api/'manifest.json').read_text())
    expiry = dt.datetime.fromisoformat(pointer['expiresAt'])
    if expiry<=dt.datetime.now(dt.timezone.utc):
        raise ValueError('Previous generation has expired')
    original = pointer.get('adaptive') or {}
    mode = original.get('mode') or 'balanced'
    pointer['adaptive']={'mode':mode,'budgetMiB':original.get('budgetMiB',120),
                         'publicationMode':'reused-validated-atlas','recipe':original.get('recipe'),
                         'sourceMarkers':original.get('sourceMarkers',{})}
    pointer['policy']='update-policy.json'
    pointer['endpoints']['operations']='operations.json'
    (api/'manifest.json').write_text(json.dumps(pointer,separators=(',',':'))+'\n')
    verify(site,expected)
    index=json.loads((api/'inventory.json').read_text())
    snapshot=json.loads((atlas/'manifest.json').read_text())
    site_bytes=sum(path.stat().st_size for path in site.rglob('*') if path.is_file())
    webp=sum(entry.get('format')=='webp' for entry in index['assets'].values())
    operations={key:pointer[key] for key in ('schemaVersion','generation','processedAt','expiresAt')}
    operations.update(mode=mode,publicationMode='reused-validated-atlas',
        publishedProducts=len(snapshot['layers'])+len(snapshot.get('marine',{}).get('layers',[]))+int(bool(snapshot.get('isobars'))),
        metrics={'forecastRequests':0,'marineRequests':0,'metadataRequests':metadata_requests,'collectSeconds':0,'renderSeconds':0,
                 'siteBytes':site_bytes,'headroomBytes':pointer['adaptive']['budgetMiB']*1024**2-site_bytes,
                 'webpFiles':webp,'webpReused':webp})
    (api/'operations.json').write_text(json.dumps(operations,separators=(',',':'))+'\n')
    print(f'Reused the verified, still-valid public generation {expected} for the site release')


if __name__=='__main__':
    archive,site,plan=sys.argv[1:]
    state=json.loads(Path(plan).read_text())
    restore(Path(archive),Path(site),state['publishedGeneration'],state['metadataRequests'])
