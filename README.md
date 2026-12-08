# TERRAPULSE AI

A provincial observatory for eight territories in Tanger–Tétouan–Al Hoceïma, built for the HCP Data-Territoires Datathon. It helps analysts compare territories, identify unusual rainfall patterns, and decide where field verification or agricultural monitoring is warranted.

## Team

| Participant | Discipline |
| --- | --- |
| Mohsine MAIET | Data and software engineering, repository maintenance |
| Taoufik Aboussad | Data science |
| Hamza Zhiri | Applied economics |

## Project status · November 23, 2026

The [technical report](docs/reports/TERRAPULSE_AI_Bilan_Technique_Medallion_23_11_2026.pdf) records later Bronze/Silver/Gold pipelines queryable in DuckDB. The Medallion implementation and database are separate deliverables. The [functional specification](docs/product/CAHIER_DES_CHARGES_FONCTIONNEL.md) proposes territory profiles, comparisons, rainfall anomalies, and signals for field verification.

The first demo milestone is a CHIRPS territory profile that displays monthly rainfall, provenance, and quality. Cross-source joins depend on a geographic compatibility audit. Official HCP figures retain their published regional annual grain. Forecasting depends on an observed target and out-of-sample validation.

## Download the lakehouse

After cloning, run this from the repository root with the Hugging Face CLI installed (`python -m pip install "huggingface_hub>=1,<3"`):

```sh
hf download mohsiss/terrapulse-data --repo-type dataset --revision e51b7095a9c58061262a41a04776a821c7ad5a86 --include "silver/*" --include "gold/*" --exclude "gold/smooth_expansion/*" --exclude "gold/smooth_expansion_city/*" --exclude "silver/climate_analytics/*" --exclude "silver/nightlights_analytics/*" --local-dir data/lakehouse
```

The command downloads Silver and Gold files from the [public Hugging Face snapshot](https://huggingface.co/datasets/mohsiss/terrapulse-data/tree/e51b7095a9c58061262a41a04776a821c7ad5a86) into the lakehouse and excludes the retired experimental smoothing outputs and duplicate Silver climate and nightlights files. You can rerun it after an interruption. Run it in a fresh checkout or save local edits to matching files first. See the [data inventory](data/README.md#hugging-face-snapshot) for coverage.

## Repository map

The platform has three components in one repository. The initial data flow is **source documents → acquisition and parsing → cleaning and validation → published Parquet → backend analytics and API → frontend**. Research experiments can feed this flow through documented dataset or API contracts.

Read [AGENTS.md](AGENTS.md) before contributing or asking an AI tool to make changes.

| Path | Contents |
| --- | --- |
| [docs/product](docs/product/) | Functional requirements, use cases, traceability, and editable UML |
| [docs/decisions](docs/decisions/) | Decisions and rationale |
| [docs/meetings](docs/meetings/) | Meeting notes and action items |
| [docs/datathon](docs/datathon/) | Organizer brief and submission materials |
| [Shared acquisition research](data-acquisition/research/shared/) | Verified scripts and indicator research |
| [data](data/README.md) | Source inventory, data contracts, and fixtures |
| [data-acquisition](data-acquisition/README.md) | Fetching, parsing, cleaning, validating, and publishing data |
| [backend](backend/README.md) | Analytical queries, serving, and API |
| [frontend](frontend/README.md) | Dashboard and API integration |
| [tests](tests/README.md) | Pipeline, data quality, and application checks |

## Initial backlog

| Work item | Completion criterion |
| --- | --- |
| Recover and reproduce the two Medallion pipelines | Source, dependency setup, and run commands are in the repository. DuckDB checks reproduce the published counts or explain any differences. |
| Audit CHIRPS and Black Marble geography | Boundary versions and polygon comparisons are recorded, with a decision on which joins are supported. |
| Inventory official HCP indicators | Each candidate has a definition, source, published geography and frequency, available periods, and any known release dates. |
| Build the first CHIRPS territory profile | The profile shows a monthly series with units, source, period, and quality, including an explicit unavailable state. |
