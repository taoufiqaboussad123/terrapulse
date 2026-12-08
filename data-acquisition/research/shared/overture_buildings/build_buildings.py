"""Download a pinned Overture release and build a TTA research candidate."""
from __future__ import annotations

import argparse
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
import re
import tempfile

import numpy as np
import pyarrow as pa
import pyarrow.dataset as ds
import pyarrow.fs as fs
import pyarrow.parquet as pq
import shapely

ROOT = Path(__file__).resolve().parents[4]
DEFAULT_GEO = ROOT / 'data/lakehouse/silver/administrative_geography/tta-local-v1-bff6f82cc0895ee1'
METHOD = 'overture_buildings_centroid_v1'


def sha256(path):
    h = hashlib.sha256()
    with Path(path).open('rb') as f:
        for block in iter(lambda: f.read(4 * 1024 * 1024), b''):
            h.update(block)
    return h.hexdigest()


def write_json(path, value):
    Path(path).write_text(json.dumps(value, indent=2, ensure_ascii=False), encoding='utf-8')


def load_boundaries(directory):
    areas = pq.read_table(directory / 'admin_areas.parquet').to_pylist()
    provinces = {r['geo_id']: r for r in areas if r['geo_type'] in ('province', 'prefecture')}
    rows = pq.read_table(directory / 'admin_boundaries.geoparquet').to_pylist()
    rows = [r for r in rows if r['geo_id'] in provinces]
    if len(rows) != 8 or len({r['geo_id'] for r in rows}) != 8:
        raise ValueError('Expected exactly eight unique TTA province/prefecture boundaries')
    metadata = json.loads(pq.read_schema(directory / 'admin_boundaries.geoparquet').metadata[b'geo'])
    crs = metadata['columns']['geometry'].get('crs')
    # GeoParquet defaults to CRS84 when crs is omitted; explicit null is unknown.
    if 'crs' in metadata['columns']['geometry'] and crs is None:
        raise ValueError('Boundary CRS is unknown')
    if crs is not None and not any(x in json.dumps(crs) for x in ('4326', 'CRS84')):
        raise ValueError('Boundaries must use WGS84 longitude/latitude')
    geometries = shapely.from_wkb([r['geometry'] for r in rows])
    if not np.all(shapely.is_valid(geometries)) or np.any(shapely.is_empty(geometries)):
        raise ValueError('Invalid or empty administrative boundary')
    shapely.prepare(geometries)
    versions = {r['boundary_version'] for r in rows}
    if len(versions) != 1:
        raise ValueError('Mixed boundary versions')
    return rows, geometries, versions.pop()


def assign(geometries, boundaries):
    """Assign by original footprint centroid; ambiguous borders remain unassigned."""
    points = shapely.centroid(geometries)
    matches = np.zeros(len(points), dtype=np.int16)
    assigned = np.full(len(points), -1, dtype=np.int16)
    for i, polygon in enumerate(boundaries):
        hit = shapely.covers(polygon, points)
        matches += hit
        assigned[hit] = i
    assigned[matches != 1] = -1
    return assigned, matches


def download(args, bbox):
    archive = ROOT / 'data/lakehouse/bronze/overture_maps/buildings' / args.release
    archive.mkdir(parents=True, exist_ok=True)
    path = archive / 'tta_bbox.geoparquet'
    manifest_path = archive / 'manifest.json'
    if path.exists() or manifest_path.exists():
        if not (path.exists() and manifest_path.exists()):
            raise ValueError('Incomplete existing archive; inspect it before retrying')
        manifest = json.loads(manifest_path.read_text(encoding='utf-8'))
        if manifest['bbox'] != bbox or manifest['sha256'] != sha256(path):
            raise ValueError('Existing archive does not match bbox or checksum')
        return path, manifest
    remote = f'overturemaps-us-west-2/release/{args.release}/theme=buildings/type=building'
    print(f'Downloading s3://{remote}, bbox={bbox}', flush=True)
    dataset = ds.dataset(remote, filesystem=fs.S3FileSystem(anonymous=True, region='us-west-2'), format='parquet')
    west, south, east, north = bbox
    field = lambda name: ds.field(('bbox', name))
    selection = ((field('xmin') <= east) & (field('xmax') >= west)
                 & (field('ymin') <= north) & (field('ymax') >= south))
    scanner = dataset.scanner(filter=selection, batch_size=25000, batch_readahead=2, fragment_readahead=2)
    count = 0
    with tempfile.TemporaryDirectory(dir=archive) as temporary:
        staged = Path(temporary) / path.name
        with pq.ParquetWriter(staged, scanner.projected_schema, compression='zstd') as writer:
            for batch in scanner.to_batches():
                writer.write_batch(batch)
                count += batch.num_rows
        if not count:
            raise ValueError('Download returned no buildings')
        manifest = dict(publisher='Overture Maps Foundation', release=args.release,
                        source_uri=f's3://{remote}/', bbox=bbox, rows=count,
                        retrieved_at=datetime.now(timezone.utc).isoformat(), sha256=sha256(staged),
                        source_document='https://docs.overturemaps.org/guides/buildings/',
                        attribution_document='https://docs.overturemaps.org/attribution/',
                        observation_period=None, release_date=args.release[:10],
                        archive_kind='Unmodified upstream rows selected by bounding-box overlap; not the entire global source')
        staged.replace(path)
        write_json(manifest_path, manifest)
    return path, manifest


def prepare(args, raw, provenance, rows, boundaries, version):
    fingerprint = hashlib.sha256((sha256(raw) + sha256(args.geography / 'admin_boundaries.geoparquet')
                                  + METHOD + args.release).encode()).hexdigest()[:16]
    target = args.output / f'{args.release}-{fingerprint}'
    if target.exists():
        raise ValueError(f'Candidate already exists: {target}')
    args.output.mkdir(parents=True, exist_ok=True)
    geo = dict(version='1.0.0', primary_column='geometry', columns={
        'geometry': dict(encoding='WKB', geometry_types=['Polygon', 'MultiPolygon'])})
    schema = pa.schema([
        pa.field('building_id', pa.string(), nullable=False),
        pa.field('geo_id', pa.string(), nullable=False),
        pa.field('release', pa.string(), nullable=False),
        pa.field('boundary_version', pa.string(), nullable=False),
        pa.field('sources_json', pa.string()),
        pa.field('geometry', pa.binary(), nullable=False),
    ], metadata={b'geo': json.dumps(geo).encode()})
    counts = {r['geo_id']: 0 for r in rows}
    seen = set()
    audit = dict(input_rows=0, invalid_geometry=0, outside=0, ambiguous=0, duplicate_id=0, accepted=0)
    with tempfile.TemporaryDirectory(dir=args.output) as temporary:
        staged = Path(temporary) / 'candidate'
        staged.mkdir()
        with pq.ParquetWriter(staged / 'building_footprints.geoparquet', schema, compression='zstd') as writer:
            for batch in pq.ParquetFile(raw).iter_batches(batch_size=25000):
                records = batch.to_pylist()
                audit['input_rows'] += len(records)
                geometries = shapely.from_wkb([r['geometry'] for r in records], on_invalid='ignore')
                valid = (shapely.is_valid(geometries) & ~shapely.is_empty(geometries)
                         & np.isin(shapely.get_type_id(geometries), [3, 6]))
                audit['invalid_geometry'] += int((~valid).sum())
                if not np.all(valid):
                    raise ValueError('Invalid source polygons found; candidate not published')
                assignments, matches = assign(geometries, boundaries)
                audit['outside'] += int((matches == 0).sum())
                audit['ambiguous'] += int((matches > 1).sum())
                if np.any(matches > 1):
                    raise ValueError('Ambiguous province assignment; candidate not published')
                output = []
                for r, index in zip(records, assignments):
                    if index < 0:
                        continue
                    identifier = r.get('id')
                    if not isinstance(identifier, str) or not identifier:
                        raise ValueError('Missing building ID')
                    if identifier in seen:
                        audit['duplicate_id'] += 1
                        raise ValueError('Duplicate building ID; inspect source before deduplication')
                    seen.add(identifier)
                    geo_id = rows[index]['geo_id']
                    counts[geo_id] += 1
                    output.append(dict(building_id=identifier, geo_id=geo_id, release=args.release,
                                       boundary_version=version, geometry=r['geometry'],
                                       sources_json=json.dumps(r['sources'], default=str) if r.get('sources') is not None else None))
                if output:
                    writer.write_table(pa.Table.from_pylist(output, schema=schema))
                    audit['accepted'] += len(output)
        if not audit['accepted']:
            raise ValueError('No buildings matched TTA')
        write_json(staged / 'manifest.json', dict(status='research_candidate', method=METHOD,
            source=provenance, release=args.release, observation_period=None,
            raw_sha256=sha256(raw), boundary_version=version,
            boundary_sha256=sha256(args.geography / 'admin_boundaries.geoparquet'),
            created_at=datetime.now(timezone.utc).isoformat(), audit=audit,
            province_counts=counts, completeness='unknown; zero detections do not prove absence of buildings',
            parquet_sha256=sha256(staged / 'building_footprints.geoparquet')))
        staged.replace(target)
    print(json.dumps(dict(candidate=str(target), audit=audit, province_counts=counts), indent=2))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--release', required=True, help='Pinned Overture release, e.g. 2026-11-18.0')
    parser.add_argument('--geography', type=Path, default=DEFAULT_GEO)
    parser.add_argument('--output', type=Path, default=ROOT / 'data/lakehouse/candidates/overture_buildings')
    parser.add_argument('--input', type=Path, help='Reuse an existing WGS84 Overture GeoParquet instead of downloading')
    parser.add_argument('--dry-run', action='store_true', help='Show the boundary-derived bbox without network access')
    args = parser.parse_args()
    if not re.fullmatch(r'\d{4}-\d{2}-\d{2}\.\d+', args.release):
        parser.error('Expected release YYYY-MM-DD.N')
    rows, boundaries, version = load_boundaries(args.geography)
    bbox = shapely.total_bounds(boundaries).tolist()
    if args.dry_run:
        print(json.dumps(dict(release=args.release, bbox=bbox, boundary_version=version, provinces=len(rows)), indent=2))
        return
    if args.input:
        raw = args.input
        metadata = json.loads(pq.read_schema(raw).metadata[b'geo'])
        geometry_info = metadata['columns']['geometry']
        crs = geometry_info.get('crs')
        if ('crs' in geometry_info and crs is None) or (crs is not None and not any(x in json.dumps(crs) for x in ('4326', 'CRS84'))):
            raise ValueError('Input must declare WGS84 or use the GeoParquet CRS84 default')
        provenance = dict(local_input=str(raw.resolve()), release=args.release,
                          release_basis='operator supplied; verify against download manifest')
    else:
        raw, provenance = download(args, bbox)
    prepare(args, raw, provenance, rows, boundaries, version)


if __name__ == '__main__':
    main()
