"""Budgeted, metadata-first gate for the existing central Pages workflow."""
import argparse
import datetime as dt
import hashlib
import json
import os
import re
from pathlib import Path
import time
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
POLICY = json.loads((ROOT/'website/api/v2/update-policy.json').read_text())
SOURCES = ('ecmwf_ifs025','ecmwf_wam025','meteofrance_wave','meteofrance_currents')


def timestamp(value):
    try:
        return dt.datetime.fromisoformat(value).timestamp()
    except (TypeError, ValueError):
        return 0


def recipe():
    paths = [Path(__file__), ROOT/'scripts/refresh_atlas.py', ROOT/'scripts/refresh_marine.py',
             ROOT/'scripts/central_products.py', ROOT/'scripts/central_pipeline.py',
             ROOT/'website/api/v2/update-policy.json', ROOT/'website/pocasi/atlas-config.json',
             ROOT/'website/pocasi/marine-config.json', ROOT/'scripts/data/ne_110m_ocean.geojson']
    digest = hashlib.sha256()
    for path in paths:
        digest.update(hashlib.sha256(path.read_bytes()).digest())
    return digest.hexdigest()


def read(url):
    try:
        request=Request(url,headers={'User-Agent':'Atmos data availability (+https://github.com/michaltichygoole-ui/atmos-opendata)',
                                     'Cache-Control':'no-cache'})
        with urlopen(request,timeout=6) as response:
            payload = response.read(65537)
            if len(payload)>65536:
                return {}, {}
            data=json.loads(payload)
            return (data if isinstance(data,dict) else {}),response.headers
    except (OSError,ValueError):
        return {}, {}


def markers():
    result={}
    for source in SOURCES:
        model,headers = read(f'https://api.open-meteo.com/data/{source}/static/meta.json')
        revision = model.get('last_run_modification_time')
        if type(revision) is int and revision>0:
            result[source]={'revision':revision,'initialization':model.get('last_run_initialisation_time'),
                            'etag':headers.get('ETag'),'lastModified':headers.get('Last-Modified')}
    return result


def choose_mode(requested, budget):
    modes=POLICY['modes']
    ordering=['economy','balanced','extended']
    cap=budget-POLICY['budget']['reserveMiB']
    for name in reversed(ordering[:ordering.index(requested)+1]):
        if modes[name]['estimateMiB']<=cap:
            return name
    return None


def decision(previous, source_marks, mode, algorithm, now, scheduled):
    if mode is None:
        return 'capacity'
    if not scheduled:
        return 'build'
    horizon = timestamp(previous.get('expiresAt')) - now
    age = now-timestamp(previous.get('processedAt'))
    if horizon>POLICY['budget']['minimumHorizonHours']*3600:
        previous_build=previous.get('adaptive') or {}
        same_sources=set(source_marks)==set(SOURCES) and source_marks==previous_build.get('sourceMarkers')
        if same_sources and previous_build.get('recipe')==algorithm and previous_build.get('mode')==mode:
            return 'unchanged'
        if age<POLICY['budget']['scheduledMinimumHours']*3600:
            return 'request-budget'
    return 'build'


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--base-url',required=True)
    parser.add_argument('--mode',choices=POLICY['modes'],default='balanced')
    parser.add_argument('--site-mib',type=int,default=POLICY['budget']['siteMiB'])
    parser.add_argument('--scheduled',action='store_true')
    parser.add_argument('--reuse-site',action='store_true')
    parser.add_argument('--published-only',action='store_true')
    parser.add_argument('--plan',type=Path,required=True)
    args=parser.parse_args()
    clock=time.perf_counter()
    now=time.time()
    previous,_=read(args.base_url.rstrip('/')+'/api/v2/manifest.json')
    source_marks={} if args.published_only else markers()
    mode=choose_mode(args.mode,args.site_mib)
    algorithm=recipe()
    reason=decision(previous,source_marks,mode,algorithm,now,args.scheduled)
    prior=previous.get('adaptive') or {}
    generation=previous.get('generation','')
    reusable=(args.reuse_site and reason=='build' and isinstance(generation,str) and
              re.fullmatch(r'\d{8}T\d{6}Z',generation) and prior.get('recipe')==algorithm and
              prior.get('mode')==mode and timestamp(previous.get('expiresAt'))-now>3*3600)
    state={'mode':mode,'requestedMode':args.mode,'recipe':algorithm,'sourceMarkers':source_marks,
           'decision':reason,'publishedGeneration':generation,'budgetMiB':args.site_mib,'metadataRequests':1 if args.published_only else 1+len(SOURCES),
           'metadataSeconds':round(time.perf_counter()-clock,3)}
    message=json.dumps(state,ensure_ascii=False)
    args.plan.write_text(message)
    print(message)
    if output:=os.environ.get('GITHUB_OUTPUT'):
        with open(output,'a') as stream:
            print('build='+('true' if reason=='build' else 'false'),file=stream)
            if reusable:
                print(f'reuse={generation}',file=stream)
    if summary:=os.environ.get('GITHUB_STEP_SUMMARY'):
        with open(summary,'a') as stream:
            print(f'Weather atlas: {reason} · mode {mode} · {state["metadataRequests"]} metadata requests in {state["metadataSeconds"]} s',file=stream)


if __name__=='__main__':
    main()
