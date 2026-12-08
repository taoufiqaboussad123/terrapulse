# HCP Indicator Catalog

This research utility fetches the HCP Data-Territoires indicator API and builds
an auditable catalog inventory. The catalog contains 783 distinct indicator
codes. Requests run concurrently with a bounded default of four workers; each
response is validated against its requested code before it is saved as its
original JSON bytes. Progress is printed as each request completes.

The publisher is the Haut-Commissariat au Plan du Maroc (HCP). The catalog is
the local `indicators_overview.json`; the captured endpoint is
`GET https://bds.hcp.ma/api/v1/indicators/{code}` with
`Accept: application/json`. No `If-None-Match` header is sent on an initial
request. Archive files and the fetch manifest are written under `archive/`.
Successful archives are reused by default. Use `--refresh` to make a new
request; a failed refresh does not replace an earlier valid archive. Transient
HTTP and connection failures use bounded retries, and `Retry-After` is honored
when supplied.

## Fetch a pilot

Run commands from the repository root:

```powershell
python research\hcp\hcp_catalog.py fetch --codes I1587 I1428 I238 I1662 I4213 I1725 I4002 I4166
```

`--codes` accepts either separate codes or comma-separated values. Codes must
exist in the local catalog. With no `--codes` argument, the command fetches all
distinct catalog codes:

```powershell
python research\hcp\hcp_catalog.py fetch
```

Optional fetch controls:

```powershell
python research\hcp\hcp_catalog.py fetch --codes I4166 --timeout 30 --attempts 3 --retry-delay 1
python research\hcp\hcp_catalog.py fetch --codes I4166 --refresh
python research\hcp\hcp_catalog.py fetch --workers 8
```

`--workers` sets the maximum number of concurrent requests. The default is 4;
increase it only if the HCP endpoint can handle the additional request rate.

Per-code outcome history, request URL, timestamps, HTTP status, response size,
SHA-256, archive location, retries, and unexpected-response paths are recorded
in `archive\manifest.json`. Empty bodies, invalid JSON, code mismatches, empty
data maps, and unexpected response shapes remain visible. Unexpected response
bodies are retained under `archive\unexpected\`; only valid JSON with a
matching code is stored as the code's reusable `.json` archive.

## Build the offline inventory

Inventory generation never makes a network request. It uses the catalog and
local archives. The supplied `output_I4166.json` response is used as an
offline fixture only when no valid I4166 archive is present:

```powershell
python research\hcp\hcp_catalog.py inventory
```

The command writes `inventory.json` and a filterable, one-indicator-per-row
`inventory.tsv`. Each indicator contains only its `id`, `name`, `filters`,
and `metaData`. Filters show the periods and dimension options present in the
response; dimensions retain their HCP names and option IDs/labels (for
example, `Villes` and its city options). These options describe the data; API
request-side filtering behavior is unverified. `metaData` is copied from the
response without normalizing its labels or null values. Indicators without a
local response have empty filters and `metaData: null`.

## Offline fixture check

The existing CPI fixture `output_I4166.json` is intentionally unchanged. It
provides I4166's metadata and filter choices offline: 113 periods, two
dimensions, and 310,072 data entries in the original response. The compact
inventory lists the periods and dimension options; original response bytes
remain in the archive or fixture for detailed data-map inspection.

Run the focused offline regression checks with:

```powershell
python -m unittest discover -s research\hcp -p "test_*.py"
```
