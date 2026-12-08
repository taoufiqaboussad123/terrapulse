# Overture buildings: TTA candidate acquisition

Research workflow; no Silver/Gold publication or API change. Run from the repository root.

```powershell
python -m pip install -r data-acquisition/research/shared/overture_buildings/requirements.txt
python data-acquisition/research/shared/overture_buildings/build_buildings.py --release 2026-11-18.0 --dry-run
python data-acquisition/research/shared/overture_buildings/build_buildings.py --release 2026-11-18.0
```

The full command needs internet access to public AWS S3. It scans remote Parquet metadata and downloads bounding-box matches in batches. Network speed and upstream partitioning determine duration; this is not a guaranteed instant download. Release `2026-11-18.0` was listed in the Overture buildings documentation when researched; choose another available release explicitly if needed. Never silently substitute a release.

The existing eight-province boundary reference provides the bounding box. Override its directory with `--geography PATH` (must contain `admin_areas.parquet` and `admin_boundaries.geoparquet`). `--input PATH` skips downloading and processes an existing WGS84 Overture GeoParquet; in this mode the operator must verify its release and provenance. `--output PATH` changes the candidate root.

## Outputs

- `data/lakehouse/bronze/overture_maps/buildings/<release>/tta_bbox.geoparquet`: unmodified upstream rows selected by bbox overlap, retaining upstream attributes and source attribution. This is a regional extract, not a copy of the global files.
- Adjacent `manifest.json`: source URI, publisher, release, retrieval timestamp, bbox, row count and SHA-256. Reuse verifies bbox and checksum.
- `data/lakehouse/candidates/overture_buildings/<release>-<fingerprint>/building_footprints.geoparquet`: validated polygons, original IDs and attribution, province assignment and boundary vintage.
- Candidate `manifest.json`: counts per province, validation totals, method, input/output hashes and unknown completeness warning.

The footprint centroid must be covered by exactly one province. Polygons retain their full geometry, including cross-border portions. Invalid geometries, duplicate selected IDs and ambiguous assignments stop the run; they are not silently repaired or dropped. Missing source attribution stays null. Buildings outside TTA are excluded and counted. Candidate folders are staged before renaming; existing candidates are never overwritten. A repeated completed run reports that its candidate already exists.

Review all eight province counts, map samples in urban/rural areas and source attribution before using results. Counts describe mapped footprints, not households or population. Zero detections do not establish zero buildings. There is no known observation date per building: release date is not imagery date. No confidence threshold is imposed across heterogeneous providers. Footprint area/density and access indicators are deferred until coverage and methods are reviewed.

## Source and contract

Publisher: Overture Maps Foundation; theme `buildings`, type `building`, global source filtered to TTA. Geometry: WGS84/CRS84 longitude and latitude in degrees. Observation period: unknown/mixed imagery dates. Release date: date component of pinned release identifier.

- https://docs.overturemaps.org/guides/buildings/
- https://docs.overturemaps.org/attribution/
- https://github.com/OvertureMaps/overturemaps-py
- Schema: `data/contracts-new/overture_building_footprints.yaml`.

Preserve per-feature `sources_json` and comply with the attribution/license requirements of the selected release and its upstream providers before redistribution.

## Offline checks

```powershell
python -m unittest discover -s data-acquisition/research/shared/overture_buildings -p "test_*.py" -v
```

Tests cover centroid assignment, shared-border ambiguity, outside-region exclusion, nullable attribution, candidate writing and preservation on a repeated run. They do not establish live source availability or TTA completeness.

## Existing manual delivery

The teammate delivery is already stored in Silver under `data/lakehouse/silver/overture_maps/manual-ee16f00e790dc5db/`. It contains preserved building and place extracts plus missingness CSVs. See `data/contracts-new/overture_tta_buildings.yaml` and `overture_tta_places.yaml`. These are distinct from the normalized candidate schema above. The source release remains unknown; do not supply an assumed release to the candidate builder. Exact originals are archived in Bronze, and the Silver manifest records hashes, validation and unknown provenance fields.
