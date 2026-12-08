# Data acquisition

## Source folders

| Source folder | Where the input comes from |
| --- | --- |
| `data_gov_ma` | [Morocco’s open data portal](https://data.gov.ma/) |
| `hcp_website` | Publications retrieved directly from the HCP website |
| `bds_hcp_api` | Data retrieved through the HCP statistical database API |

Use `research/local/<source>/` for experiments. The repository includes a placeholder for `research/local/`, and Git ignores local scripts, data, and outputs inside it. Share verified scripts in `research/shared/<source>/<dataset>/` with their inputs, run instructions, and expected output. Keep acquisition tests in `tests/`.

## Pipeline

Owns the path from external publications to datasets that the backend can query. Start with one adapter per distinct source format, such as the HCP monthly IPC bulletin. Each adapter can keep its fetch, parse, and normalization code together until there is shared logic to extract.

1. **Acquire.** Save the original PDF, spreadsheet, or other payload with its URL, retrieval time, checksum, and known publication date.
2. **Parse.** Extract source rows with page or table references. Keep the original labels and values available for diagnosis.
3. **Clean and validate.** Normalize decimals, units, dates, and geographic identifiers. Check required fields, uniqueness at the dataset grain, and source-specific expectations. Preserve blank and suppressed entries.
4. **Publish.** Write typed datasets to Parquet as the initial exchange format. Stage and validate the complete output before replacing the published version. Retain source vintages and make repeated processing of the same input safe.

Define each output in [data contracts](../data/contracts/). Include the key, grain, units, null semantics, method or index base, vintage, and provenance. Keep a small permitted regression fixture for PDF layouts where an extraction mistake would silently change a value.

See the [shared economics research](research/shared/economics/README.md) for indicator sources and the [Medallion technical report](../docs/reports/TERRAPULSE_AI_Bilan_Technique_Medallion_23_11_2026.pdf) for the earlier pipeline handoff.

## Hugging Face releases

The [lakehouse download](../README.md#download-the-lakehouse) pins a Hugging Face
dataset revision. To refresh it, stage the files cleared for redistribution
with their provenance manifests, preserving paths relative to `data/lakehouse/`.
Upload the staged tree to the team dataset repository with a write-authorized
account. Download the new commit into a temporary directory and verify its
files against the staged release before updating the root command and
[coverage notes](../data/README.md#hugging-face-snapshot).
