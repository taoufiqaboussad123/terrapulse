# Education and health intake for Tanger–Tétouan–Al Hoceïma

This pass covers education and health files in `data-acquisition/research/local/new/`. Ready for staging means the input has the grain and identifiers needed to normalize it into the draft schema. The inputs remain in local research and the contracts have publication disabled.

## Tables and joins

| Contract | Grain and join |
| --- | --- |
| [Administrative geography](administrative_geography/contract.json) | One unit per reference vintage. Region → province or prefecture → commune → arrondissement where applicable. Parent links are verified within the same vintage. |
| [Education facilities](education_facilities/contract.json) and [health facilities](health_facilities/contract.json) | One source facility or mapped object per release. Join via `(geography_vintage, geo_id)` at the most detailed verified level. Keep source locality and leave the canonical link null when unresolved. |
| [Public school counts](education_public_school_counts/contract.json) | One count per source release, province or prefecture, reference year and school level. Join at province or prefecture level. |

To compare domains, aggregate each facility table independently to the requested level through the geography hierarchy, then join on geography. Keep observation periods and source coverage visible. A province-level count cannot be allocated to its communes from these inputs.

## Readiness

| Input | Status | Evidence and remaining work |
| --- | --- | --- |
| Carte Sanitaire `dashboard/tta_facilities.csv` | Ready for source-level staging | The Ministry of Health and Social Protection's March 2025 `ws_etab_csv.ashx` extract has 365 unique facility codes, 364 valid coordinate pairs and one missing pair. All 365 rows matched exactly one Ministry locality using trimmed delegation and locality labels. Preserve the facility code, network, category, source labels and null coordinates. Release date is unknown. |
| Carte Sanitaire locality and delegation lists | Candidate geography mapping | The commune endpoint has 149 unique source codes, including four labels marked arrondissement. The province endpoint has eight delegation codes. Verify equivalence and arrondissement parents against the administrative reference. The 98 health districts are service geographies. |
| 2026 provincial public school CSV | Ready for source-level staging | Region `01.` contains eight unique province/prefecture codes. All eight totals equal primary + lower secondary + upper secondary, yielding 32 count records at the draft grain. Ministry attribution is in the file. Confirm the original release, reuse terms and code equivalence before publication. The polygon publisher and vintage are unspecified. |
| Regional OSM school and health extracts | Ready for staging as mapped objects | The November 30, 2026 OSM snapshot yielded 1,575 school-sector and 879 health-sector unique object IDs, all with valid coordinate pairs. Keep the ODbL attribution and coordinate method. School objects include building-only tags and health objects include pharmacies. Validate boundaries for finer assignments and reconcile objects before counting physical sites. |
| Standalone OSM health CSV and raw OSM JSON | Source inputs | The standalone CSV has 748 unique OSM IDs and an unknown snapshot date. The research extractor uses it to supplement matching IDs. The raw JSON underlies the derived map exports. Use the regional derivatives for staging and preserve the upstream provenance. |
| Education statistics workbook | Outside the draft grains | The `Stat 2024-2025` sheet contains aggregate education measures such as students and classrooms. It requires its own indicator definitions and source-grain review. The local inputs provide no official school-by-school roster. |
| Other Carte Sanitaire tables | Separate grains need their own contracts | All eight facility-detail CSVs link to a registry code, with multiple metric rows per facility possible. Staffing, equipment and service variables need explicit metric definitions and units. Private-sector count tables and territorial indicators need source-specific geography and denominators. The browser exports use overlapping coverage or fewer identifiers. The accessibility file contains model outputs. |

The existing eight-province candidate reference covers the same names as the provincial school counts, and their code suffixes agree after preserving leading zeros. Both that reference and the existing crosswalk are drafts. A verified region, province, commune and arrondissement reference is still needed for canonical cross-domain joins. RGPH ingestion is outside this pass.
