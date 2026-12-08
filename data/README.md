# Data inventory

## Lakehouse layout

| Layer | Path | Contents |
| --- | --- | --- |
| Bronze | `lakehouse/bronze/<source>/<dataset>/<release-id>/` | Original source files and retrieval manifests |
| Silver | `lakehouse/silver/<source>/<dataset>/` | Cleaned, validated observations with source provenance and publication versions |
| Gold | `lakehouse/gold/<domain>/` | Published datasets for analytics and the backend |

Bronze and Silver use the source names `data_gov_ma`, `hcp_website`, and `bds_hcp_api`. For example, an HCP IPC release goes under `bronze/hcp_website/ipc/<release-id>/`, its normalized observations under `silver/hcp_website/ipc/`, and its published city-month dataset under `gold/prices/`. Paths are relative to `data/lakehouse/`.

The lakehouse directory and its datasets are eligible for Git tracking. Keep shared dataset definitions under `contracts/<dataset>/` and small shareable test inputs under `fixtures/<source>/`.

The eight approved HCP BDS indicator datasets are published under
`lakehouse/silver/bds_hcp_api/<dataset_id>/`. Their versioned Parquet paths,
source hashes, retrieval timestamps, and source indicator metadata are recorded
in the matching `*.manifest.json` in that source directory.

The [Initiative 02 manifest](lakehouse/silver/initiative02-2026-11-26.manifest.json) records the original delivery paths and SHA-256 hashes. Entries extended in place point to the [Initiative 03 Silver manifest](lakehouse/silver/initiative03-2026-11-26.manifest.json) for the current hashes.

Initiative 03 adds historical rows to HCP regional accounts, BAM banking, IPAI, Tanger Med, and OMPIC cumulative and monthly tables. It also adds tourism, ANP passenger and cruise traffic, OMPIC annual registrations, individual Loukkos dam stocks, and two candidate geography references. The recovery provenance files sit alongside their datasets. These outputs retain their research candidate status pending review.

## Hugging Face snapshot

Use the [root download command](../README.md#download-the-lakehouse) to restore
the public Silver and Gold snapshot. It includes the administrative geography
release, the eight BDS indicator Parquets with their provenance manifest, and
Gold access, climate and nightlights datasets. It also carries Silver
candidate tables and their available provenance files. The file layout and
existing dataset statuses are preserved.

The snapshot excludes Bronze archives, the top-level `candidates/` directory,
and Gold releases absent from the Hub revision, including the daily
hydroclimate table. The download leaves files outside the snapshot in place.

## Local backend datasets

| Dataset | Path under the lakehouse |
| --- | --- |
| CHIRPS v3 daily RNL GeoTIFFs | `bronze/chirps_v3/rnl/` for November 2017 through October 2026 |
| Experimental calibrated population and health/school access | `candidates/regional_population_calibration/` |
| Water and Agriculture MVP handover and its provenance manifests | `candidates/wa_mvp_handover/` |

These datasets are local and Git-ignored. The pinned Hugging Face snapshot
does not include them. See the [backend README](../backend/README.md) for API
coverage and release overrides.

## Available sources

| Source | Reported coverage | Reproduction notes |
| --- | --- | --- |
| CHIRPS | 8 territories × 420 months, January 1991 to December 2025 | Existing pipeline reads a derived province-month export. Recover the export and record its checksum and boundary version. Historical availability dates are unknown. |
| Black Marble via World Bank Space2Stats | 8 territories × 168 months, 2012 to 2025 | Recover the monthly export and upstream manifest. Record the boundary version, checksum, and quality thresholds. |
| HCP official indicators | Regional annual figures. Technical report mentions 2023–2024. | Confirm the exact series, source release, reuse terms, and available periods before integrating. |

Keep dataset access instructions and processing steps here as they become available. Store new source and generated datasets under `lakehouse/` and local DuckDB files under `warehouse/`.

The team feasibility archive contains the original source and derived snapshots. See the archive README for restoration instructions.

The Gold analytics contracts cover [monthly rainfall](contracts/fact_monthly_rainfall/contract.json), [1991–2020 climate normals](contracts/dim_climate_normals_1991_2020/contract.json), [monthly nightlights](contracts/fact_monthly_nightlights/contract.json), and [nightlight quality by territory](contracts/quality_summary_by_territory/contract.json).

Use [contracts](contracts/) for schemas and quality rules and [fixtures](fixtures/) for small test samples that can be shared.

The [education and health intake audit](contracts/education-health-intake.md) documents the draft facility and school-count contracts and the administrative geography they share.

## Overture manual TTA intake

Building footprints (770,027 rows) and places (16,444 rows) are stored in `lakehouse/silver/overture_maps/manual-ee16f00e790dc5db/`. Original attributes, WKB geometry and provider/license attribution are preserved. Contracts: [buildings](contracts-new/overture_tta_buildings.yaml) and [places](contracts-new/overture_tta_places.yaml). The adjacent manifest records exact hashes, validation, null counts and the Bronze archive. Overture release, retrieval date and observation periods remain unknown; these manual extracts retain draft contracts pending provenance and completeness review. The buildings include 40 centroids outside our reference TTA boundary; the original delivery has not been clipped. Missingness CSVs are supplied diagnostics, not analytical datasets.
