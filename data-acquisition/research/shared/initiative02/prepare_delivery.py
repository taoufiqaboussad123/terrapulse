"""Build a portable, candidate-only initiative02 snapshot from the local research tree."""
from pathlib import Path
from datetime import datetime, timezone
import argparse
import hashlib
import json
import shutil
import math
import pandas as pd
import numpy as np

HERE = Path(__file__).resolve().parent
CONTRACT_FILE = HERE / 'DATA_CONTRACTS_INITIATIVE02.json'

# A finite, explicit allowlist: never copy virtualenvs, tokens, caches or raw PDFs.
SCRIPTS = '''acquire_hcp_regional inspect_ole_formats extract_hcp_regional_tables rank_hcp_tables normalize_hcp_regional audit_hcp_regional consolidate_hcp acquire_maadialna diagnose_maadialna ocr_maadialna normalize_maadialna acquire_finance_sources extract_investment normalize_investment inspect_october_excel normalize_air_traffic acquire_geography acquire_agroclimate audit_agroclimate qualify_agroclimate acquire_tangermed normalize_tangermed discover_complementary_sources acquire_complementary_history extract_ipai_history prepare_ipai_blocks extract_bam_history inspect_ompic_history normalize_bam_history normalize_ompic_history normalize_ipai_history normalize_ipai_history_v2 normalize_ipai_history_v3 reconcile_ipai_parsers qualify_bam_history derive_ompic_monthly audit_economic_coverage build_dataset_catalog audit_business_keys consolidate_finance'''.split()
REPORTS = '''hcp_regional_manifest.json hcp_regional_inventory.csv hcp_regional_errors.json hcp_normalized_tables.csv hcp_normalization_rejected.json hcp_regional_coverage.csv hcp_same_vintage_conflicts.csv hcp_historical_revisions.csv hcp_accounting_checks.csv hcp_exact_value_duplicates.csv maadialna_manifest.json maadialna_inventory.csv maadialna_errors.json maadialna_page_index.csv maadialna_ocr_inventory.csv maadialna_ocr_errors.json maadialna_normalization_errors.json maadialna_coverage.csv geography_manifest.json geography_inventory.csv agroclimate_quality.csv agroclimate_coverage_audit.csv modis_low_quality_observations.csv modis_quality_by_province.csv agroclimate_errors_2001_2025_all.json tangermed_manifest.json tangermed_inventory.csv tangermed_errors.json tangermed_coverage.csv complementary_source_links.csv complementary_source_manifest.json complementary_source_errors.json historical_document_queue.csv historical_document_manifest.json historical_document_inventory.csv historical_archive_pages.json historical_followup_links.csv historical_acquisition_errors.json ipai_tanger_page_inventory.csv ipai_table_blocks_inventory.csv ipai_v2_accepted.csv ipai_v2_rejected.csv ipai_v2_conflicts.csv ipai_v3_accepted.csv ipai_v3_rejected.csv ipai_v3_conflicts.csv ipai_parser_reconciliation.csv bam_historical_document_summary.csv bam_historical_extraction_errors.json bam_normalization_rejected.csv bam_historical_conflicts.csv bam_entity_coverage.csv bam_banking_area_panel.csv ompic_page_inventory.csv ompic_errors.json ompic_normalization_rejected.csv ompic_conflicts.csv ompic_monthly_issues.csv economic_temporal_coverage.csv economic_missing_periods.csv initiative02_dataset_catalog.json initiative02_dataset_catalog.csv initiative02_business_keys_audit.csv initiative02_contracts_draft.json finance_consolidation_conflicts.csv'''.split()
EXTRA = '''staging/consolidated/hcp/hcp_observation_provenance.parquet staging/consolidated/finance/finance_observation_provenance.parquet staging/geography/tta_provinces_candidates.geojson staging/finance/source_manifest.json staging/investment/source_manifest.json staging/investment/extraction_errors.json staging/investment/investment_table_inventory.csv staging/october_economics/source_manifest.json staging/october_economics/sheet_inventory.csv staging/air_traffic/air_traffic_quality_checks.csv raw/geography/ADM1_metadata.json raw/geography/ADM2_metadata.json'''.split()
REQUIRED_EXTRA = set(EXTRA[:3])

def sha(path):
    h = hashlib.sha256()
    with path.open('rb') as f:
        for chunk in iter(lambda:f.read(1024*1024), b''):
            h.update(chunk)
    return h.hexdigest()

def require(condition,message):
    if not condition:
        raise ValueError(message)

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('--base',type=Path,required=True)
    parser.add_argument('--output',type=Path,required=True)
    args=parser.parse_args()
    base=args.base.resolve(); out=args.output.resolve()
    require(base.is_dir(),f'Local research tree missing: {base}')
    require(not out.exists(),f'Output already exists: {out}; use a new path or review/remove the old delivery manually')
    require(base!=out and base not in out.parents and out not in base.parents,'Output must be outside local research tree')
    spec=json.loads(CONTRACT_FILE.read_text(encoding='utf-8'))
    audits=[]; checked=[]; optional_missing=[]
    # Validate every primary table before creating output.
    for c in spec['contracts']:
        f=base/c['path']; name=c['dataset_id']; require(f.is_file(),f'Missing required dataset: {f}')
        df=pd.read_parquet(f)
        require(len(df)==c['expected_snapshot_rows'],f'{name}: row count differs from closeout snapshot: {len(df)}')
        require(set(c['required_columns'])<=set(df.columns),f'{name}: missing columns {set(c["required_columns"])-set(df.columns)}')
        keys=c['business_key']
        require(not df[keys].isna().any().any(),f'{name}: null business key')
        require(not df.duplicated(keys).any(),f'{name}: duplicate business key')
        for k in keys:
            if pd.api.types.is_string_dtype(df[k]) or df[k].dtype==object:
                require(not df[k].astype(str).str.strip().eq('').any(),f'{name}: blank key {k}')
        if c['layout']=='long':
            v=pd.to_numeric(df['value'],errors='coerce')
            require(not (df['value'].notna() & v.isna()).any(),f'{name}: nonnumeric value')
            require(np.isfinite(v.dropna()).all(),f'{name}: infinite value')
            require(int(v.isna().sum())==c['value_null_count_snapshot'],f'{name}: unexpected missing value count')
            unknown=set(df.indicator.dropna())-set(c['metrics'])
            require(not unknown,f'{name}: unknown indicators {unknown}')
            mismatched=df['unit'].astype(str)!=df['indicator'].map(c['metrics'])
            require(not mismatched.any(),f'{name}: unexpected units for {df.loc[mismatched,["indicator","unit"]].drop_duplicates().to_dict("records")}')
            numeric=int(v.notna().sum())
        else:
            numeric=0
            for field in c['metrics']:
                v=pd.to_numeric(df[field],errors='coerce')
                require(not (df[field].notna() & v.isna()).any(),f'{name}: nonnumeric {field}')
                require(np.isfinite(v.dropna()).all(),f'{name}: infinite {field}')
                if name in ('era5','modis'):
                    require(not v.isna().any(),f'{name}: missing {field}')
                numeric+=int(v.notna().sum())
        if name in ('era5','modis'):
            require(df.boundary_sha256.eq(spec['boundary_sha256']).all(),f'{name}: geometry version differs')
            require(set(df.province_code.astype(str))=={'1511','1227','1573','1571','1331','1151','1405','1051'} and df.period.nunique()==300,f'{name}: incomplete grid')
            require(set(df.period.astype(str))==set(pd.period_range('2001-01','2025-12',freq='M').astype(str)),f'{name}: unexpected months')
        if name=='era5':
            require((df.temperature_min_c<=df.temperature_mean_c).all() and (df.temperature_mean_c<=df.temperature_max_c).all(),'ERA5 temperature order')
            require(df.precipitation_mm.ge(0).all(),'ERA5 negative precipitation')
            for col in [x for x in c['metrics'] if x.startswith('soil_moisture')]:
                require(df[col].between(0,1).all(),f'ERA5 invalid {col}')
        if name=='modis':
            require(df.ndvi_mean.between(-.2,1).all() and df.evi_mean.between(-.2,1).all(),'MODIS invalid index')
            require(df.valid_pixel_pct.between(0,100).all(),'MODIS invalid coverage')
            expected=np.select([df.valid_pixel_pct.lt(50),df.valid_pixel_pct.lt(80)],['LOW','MODERATE'],default='HIGH')
            require((df.pixel_quality_class==expected).all(),'MODIS inconsistent quality class')
            require((df.feature_eligible_candidate==df.valid_pixel_pct.ge(50)).all(),'MODIS inconsistent eligibility')
        audits.append({'dataset_id':name,'path':c['path'],'rows':len(df),'numeric_metric_cells':numeric,'key_audit':'PASS','semantic_status':'pending_homologation','sha256':sha(f),'schema':[{'column':x,'dtype':str(df[x].dtype),'null_count':int(df[x].isna().sum())} for x in df.columns]})
        checked.append(c['path'])
    for f in REQUIRED_EXTRA:
        require((base/f).is_file(),f'Missing required provenance/geometry: {f}')
    require(sha(base/EXTRA[2])==spec['boundary_sha256'],'Geometry SHA-256 differs from acquisition hash')
    geo=json.loads((base/EXTRA[2]).read_text(encoding='utf-8-sig'))
    require(geo.get('type')=='FeatureCollection' and len(geo.get('features',[]))==8,'Unexpected geometry collection')
    require({str(x['properties']['province_code_candidate']) for x in geo['features']}=={'1511','1227','1573','1571','1331','1151','1405','1051'},'Unexpected geometry codes')
    for rel,n,mainrel in [(EXTRA[0],2016,spec['contracts'][0]['path']),(EXTRA[1],9028,spec['contracts'][1]['path'])]:
        provenance=pd.read_parquet(base/rel); consolidated=pd.read_parquet(base/mainrel)
        require(len(provenance)==n,f'Unexpected provenance count: {rel}')
        require(set(provenance.observation_id)==set(consolidated.observation_id),f'Orphan provenance/observations: {rel}')
        counts=provenance.groupby('observation_id').size()
        require(consolidated.observation_id.map(counts).eq(consolidated.source_record_count).all(),f'Provenance count mismatch: {rel}')
    # Only now create output. All source files remain untouched.
    out.mkdir(parents=True)
    def copy_rel(rel):
        src=base/rel
        if not src.is_file():
            optional_missing.append(rel); return
        dst=out/rel; dst.parent.mkdir(parents=True,exist_ok=True); shutil.copy2(src,dst)
    for rel in checked+EXTRA+[f'scripts/{x}.py' for x in SCRIPTS]+[f'reports/{x}' for x in REPORTS]:
        copy_rel(rel)
    for name in ['TERRAPULSE_INITIATIVE02_PASSATION.md','DATA_CONTRACTS_INITIATIVE02.json','prepare_delivery.py','publish_initiative02.ps1']:
        shutil.copy2(HERE/name,out/name)
    (out/'DELIVERY_VALIDATION.json').write_text(json.dumps({'generated_at':datetime.now(timezone.utc).isoformat(),'status':'candidate_structural_audit_only','publication_allowed':False,'datasets':audits,'optional_files_missing':optional_missing,'raw_archives_included':False},indent=2,ensure_ascii=False),encoding='utf-8')
    pd.DataFrame([{k:v for k,v in x.items() if k!='schema'} for x in audits]).to_csv(out/'DELIVERY_DATASET_CATALOG.csv',index=False,encoding='utf-8-sig')
    inventory=[{'path':f.relative_to(out).as_posix(),'bytes':f.stat().st_size,'sha256':sha(f)} for f in sorted(out.rglob('*')) if f.is_file()]
    (out/'DELIVERY_MANIFEST.json').write_text(json.dumps(inventory,indent=2,ensure_ascii=False),encoding='utf-8')
    print('===== INITIATIVE02 DELIVERY =====')
    print('Datasets:',len(audits),'Rows:',sum(x['rows'] for x in audits))
    print('Structural key checks: PASS; semantic approval: PENDING')
    print('Optional files not found:',len(optional_missing))
    print('Raw archives excluded; keep local research tree intact.')
    print('Output:',out)

if __name__=='__main__':
    main()
