"""Build route-member geometries from a regional OSM extract."""
from collections import Counter, defaultdict
from datetime import datetime
from functools import lru_cache
import json
from pathlib import Path
import re

import osmium

ROUTE_TAGS = set("name ref operator distance ascent descent roundtrip state website wikipedia wikidata network osmc:symbol colour symbol route pilgrimage".split())
WAY_TAGS = set("highway sac_scale trail_visibility surface smoothness incline access foot wheelchair seasonal".split())
SIGN_TAGS = set("information hiking ele name ref destination direction operator".split())
COLORS = dict(red='#d63844', blue='#2875d2', green='#19834f', yellow='#c08203',
              black='#26262b', white='#f7f8fb', orange='#d76820', purple='#8e48a6',
              brown='#825138', gray='#69777f', grey='#69777f')
SIGN_TYPES = {'guidepost', 'board', 'map', 'route_marker'}
ZOOMS = {'iwn': 6, 'nwn': 7, 'rwn': 9, 'lwn': 11}


def tags_for(tags, keys):
    return {k: v for k, v in tags if k in keys or k.startswith('name:')}


def marking(tags):
    parts = tags.get('osmc:symbol', '').lower().split(':')
    colors = [COLORS.get(parts[0])]
    for color in re.split('[;/]', tags.get('colour', '').lower()):
        color = color.strip()
        colors.append(COLORS.get(color, color if re.fullmatch(r'#[0-9a-f]{6}', color) else None))
    selected = list(dict.fromkeys(color for color in colors if color))
    return selected or ['#725879']


class Relations(osmium.SimpleHandler):
    def __init__(self):
        super().__init__()
        self.routes = {}
        self.parents = defaultdict(list)

    def relation(self, item):
        if item.tags.get('type') not in {'route', 'superroute'} or item.tags.get('route') not in {'hiking', 'foot', 'walking'}:
            return
        if item.tags.get('state') in {'proposed', 'abandoned', 'disused', 'construction'}:
            return
        members = [(m.type, m.ref, m.role) for m in item.members]
        self.routes[item.id] = (tags_for(item.tags, ROUTE_TAGS), members)
        for kind, ref, role in members:
            if kind == 'r':
                self.parents[ref].append({'id': item.id, 'role': role})


def route_members(routes, route_id):
    """Expand child relations without connecting their member geometries."""
    stack = [(route_id, frozenset(), '')]
    while stack:
        ref, path, role = stack.pop()
        if ref is None:
            yield path
            continue
        if ref in path or ref not in routes:
            yield 'r', ref, role
            continue
        path = path | {ref}
        for kind, member, member_role in reversed(routes[ref][1]):
            if kind == 'r':
                stack.append((member, path, member_role or role))
            else:
                stack.append((None, (kind, member, member_role or role), ''))


class Geometry(osmium.SimpleHandler):
    def __init__(self, ways, nodes, output):
        super().__init__()
        self.ways = ways
        self.nodes = nodes
        self.output = output
        self.segments = {}
        self.sign_count = 0

    def node(self, item):
        kind = item.tags.get('information')
        if (item.tags.get('tourism') != 'information' or kind not in SIGN_TYPES
                or item.tags.get('hiking') == 'no'
                or (kind in {'board', 'map'} and item.tags.get('hiking') != 'yes' and item.id not in self.nodes)):
            return
        props = tags_for(item.tags, SIGN_TAGS)
        props.update(osm_id=str(item.id), relations=','.join(map(str, sorted(self.nodes.get(item.id, [])))))
        feature(self.output, 'signs', 'Point', point(item.location), props, 10)
        self.sign_count += 1

    def way(self, item):
        if item.id not in self.ways:
            return
        parts, line = [], []
        missing = False
        for node in item.nodes:
            if node.location.valid():
                line.append(point(node.location))
            else:
                missing = True
                if len(line) > 1:
                    parts.append(line)
                line = []
        if len(line) > 1:
            parts.append(line)
        self.segments[item.id] = (tags_for(item.tags, WAY_TAGS), parts, missing)


def point(location):
    return [round(location.lon, 6), round(location.lat, 6)]


def feature(output, layer, kind, coordinates, properties, zoom):
    output.write(json.dumps({'type': 'Feature', 'geometry': {'type': kind, 'coordinates': coordinates},
                             'properties': properties, 'tippecanoe': {'layer': layer, 'minzoom': zoom}},
                            ensure_ascii=False, separators=(',', ':')) + '\n')


def extract(pbf, directory):
    metadata = osmium.io.Reader(str(pbf), osmium.osm.NOTHING)
    header = metadata.header()
    source_time = header.get('osmosis_replication_timestamp')
    metadata.close()
    datetime.fromisoformat(source_time.replace('Z', '+00:00'))
    relations = Relations()
    relations.apply_file(str(pbf))
    members = {ref: list(route_members(relations.routes, ref)) for ref in relations.routes}
    ways, nodes = defaultdict(set), defaultdict(set)
    for route, entries in members.items():
        for kind, ref, _ in entries:
            if kind == 'w':
                ways[ref].add(route)
            elif kind == 'n':
                nodes[ref].add(route)

    details = directory / 'routes'
    details.mkdir(parents=True)
    with (directory / 'features.ndjson').open('w', encoding='utf-8') as output:
        geometry = Geometry(ways, nodes, output)
        locations = osmium.NodeLocationsForWays(osmium.index.create_map('flex_mem'))
        locations.ignore_errors()
        with osmium.io.Reader(str(pbf)) as reader:
            osmium.apply(reader, locations, geometry)
        route_styles = {
            ref: (ZOOMS.get(tags.get('network'), 11), marking(tags))
            for ref, (tags, _) in relations.routes.items()
        }

        @lru_cache(maxsize=4096)
        def way_lanes(member):
            ordered = sorted(ways[member], key=lambda route: (route not in relations.parents, route))
            lanes = {}
            for level in (6, 7, 9, 11):
                colors = list(dict.fromkeys(color for route in ordered
                                            if route_styles[route][0] <= level
                                            for color in route_styles[route][1]))
                lanes[level] = {color: i - (len(colors) - 1) / 2 for i, color in enumerate(colors)}
            return lanes

        count = Counter()
        for ref, (tags, direct) in relations.routes.items():
            properties = dict(tags, osm_id=str(ref))
            segments = []
            missing = []
            seen = set()
            for kind, member, role in members[ref]:
                if kind == 'n':
                    continue
                if kind == 'r' or member not in geometry.segments:
                    missing.append({'type': kind, 'id': member, 'role': role})
                    continue
                attributes, parts, incomplete = geometry.segments[member]
                if not parts or incomplete:
                    missing.append({'type': kind, 'id': member, 'role': role})
                if not parts:
                    continue
                segments.append({'id': member, 'role': role, 'tags': attributes, 'parts': parts})
                if member in seen:
                    continue
                seen.add(member)
                zoom, colors = route_styles[ref]
                # All matching colors use the same lane. Keep each route feature selectable.
                for color in colors:
                    tile_props = dict(properties, **attributes, way_id=str(member), color=color)
                    for level, lanes in way_lanes(member).items():
                        if zoom <= level:
                            tile_props[f'lane{level}'] = lanes[color]
                    feature(output, 'hiking', 'MultiLineString', parts, tile_props, zoom)
                count['ways'] += 1
            if not segments:
                continue
            count['routes'] += 1
            count['incomplete_routes'] += bool(missing)
            detail = {'id': ref, 'tags': tags, 'members': direct, 'segments': segments,
                      'missing': missing, 'parents': relations.parents.get(ref, [])}
            with (details / f'{ref}.json').open('w', encoding='utf-8') as destination:
                json.dump(detail, destination, ensure_ascii=False, separators=(',', ':'))
    return source_time, dict(count, signs=geometry.sign_count)
