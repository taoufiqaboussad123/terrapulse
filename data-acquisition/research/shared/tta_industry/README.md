# TTA industrial and textile atlas

Open [the atlas](map/index.html) directly in a browser. The offline snapshot is generated from the same features served as GeoJSON over HTTP. The optional OpenStreetMap basemap requires connectivity. Toggle communes, provinces and sites independently, filter sites by territory, sector or textile sub-sector, and select a feature for provenance and metadata. The entries below the map controls have source evidence but no verified point.

## Rebuild

From this directory, run:

```powershell
python -m pip install -r requirements.txt
python scripts/build_dataset.py
python -m http.server 8765
```

The HTTP view is at [localhost:8765/map/](http://localhost:8765/map/). A rebuild uses the archived raw files, with no network dependency. The ETL validates joins and geometries before replacing outputs and writes each file atomically. To regenerate the raw boundaries from the repository's pinned Silver release, pass `--refresh-boundaries`.

## Sources and scope

| Input | Publisher and locator | Geography, period and units |
| --- | --- | --- |
| `hcp_cee.xlsx` | [HCP TTA workbook, CEE sheet](https://www.hcp.ma/region-tanger/attachment/2815882/), with source row references in each feature | Communes and arrondissements, April 2023 to May 2024. Counts of establishments, active weekly souks and permanent jobs. |
| `hcp_cee_regional.pdf` | [HCP TTA regional note, Table 1 on page 2](https://www.hcp.ma/region-tanger/attachment/2804762/), March 2025 | Province and prefecture totals and regional context. |
| `rgph2024_population_legale.xlsx` | [HCP RGPH 2024 downloads](https://www.hcp.ma/downloads/RGPH-2024_t22752.html), reused from the repo local archive. Worksheet and row references are retained. | Legal population in persons and households in 2024. |
| `tta_communes.geojson`, `tta_provinces.geojson` | TERRAPULSE Silver release `tta-local-v1-bff6f82cc0895ee1`; source feature references and hashes on polygons | 146 commune polygons and eight province or prefecture polygons. GeoJSON longitude and latitude in decimal degrees. |
| Estate and tenant HTML, `site_evidence.psv` | Ministry of Industry and Commerce, MEDZ, APDN, Commune de Tanger, [Tanger Med industrial platform](https://www.tangermed.ma/fr/pole-industriel/), [Tanger Med Zones textile directory](https://www.tangermedzones.com/en/client_list/textile-2/) (all three pages) and company sites | Listings retrieved 2026-12-03. Individual listing dates and operating status vary. Area in hectares where the source describes estate area, employment in persons where reported by the publisher. |
| `osm_geofabrik.json` | OpenStreetMap contributors via an existing [Geofabrik Morocco](https://download.geofabrik.de/africa/morocco.html) PBF, replication timestamp 2026-12-01 20:58:13 UTC | Tags and original IDs from the requested bounding box. Area geometries are clipped to TTA before deriving map points. ODbL 1.0. |

The Overpass query is archived as `data/raw/osm.overpass`. Kumi and Private Coffee returned runtime errors, overpass-api.de returned HTTP 406 and the Japan mirror was unreachable. The build uses the existing PBF extract. The [manifest](data/processed/manifest.json) records its PBF checksum. If that PBF is available locally, run `python scripts/extract_osm_pbf.py PATH_TO_PBF data/raw/osm_geofabrik.json` to regenerate the small snapshot. If Overpass is available, run `python scripts/build_dataset.py --overpass https://overpass-api.de/api/interpreter --retrieved-date YYYY-MM-DD`. A valid snapshot takes precedence over the Geofabrik fallback. An invalid HTTP or JSON response leaves the archived snapshot intact.

## Interpretation

- The commune layer joins on HCP geographic code. It sums four CEE arrondissement observations for Tanger and uses the published RGPH total for that commune. Three CEE spelling variants with matching codes are listed in the validation log. The statistical workbook does not break commune industry counts down by textile sub-sector, so those indicators are null.
- An estate flagged for textile reports a textile vocation or listed activity. It cannot establish how many tenants manufacture textiles. Textile includes textile processing, apparel, leather and footwear under this project definition. Null classification reflects insufficient sector evidence.
- Approximate estate pins use published map centers. The Iyadstyle point is the center of the short Plus Code from its website, recovered with Gzenaya as the same-zone reference. OSM coordinates come from tagged nodes or clipped footprint centroids and interior points. Province and commune assignments for mapped features use polygon coverage.
- Directory entries without usable coordinates remain as null-geometry features. Operator listing geography is left null when the directory gives no individual address. Spot checks link six clearly matched estates and consolidate the two Renault-Nissan footprints. OSM industrial land use and tenant listings include types of records with different coverage and remain unsuitable as a census. Unknown headcounts, registration IDs and other attributes remain null.

See the [output contract](../../../../data/contracts/tta_industry/contract.json), [manifest](data/processed/manifest.json) and [validation log](data/processed/validation_log.json).

