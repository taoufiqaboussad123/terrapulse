"""Prepare and verify an immutable research-only delivery; never edit source trees."""
from pathlib import Path
from datetime import datetime, timezone
import argparse, hashlib, json, re, shutil, subprocess, tempfile
import pandas as pd
import numpy as np

HERE = Path(__file__).resolve().parent
SPEC = json.loads((HERE/'DATA_CONTRACTS_INITIATIVE03.json').read_text(encoding='utf-8'))
SCRIPTS = '''recover_hcp_history build_hcp_complement audit_hcp_complement recover_ipai_history build_ipai_complement acquire_tangermed_complement discover_anp_history extract_tourism_history acquire_anp_history ocr_tourism_history normalize_tourism_v1 normalize_anp_v1 normalize_tourism_v2 consolidate_tourism ocr_anp_history consolidate_anp discover_onda_history discover_ompic_complement acquire_ompic_annual build_ompic_complement recover_bam_counts recover_dam_stocks align_bam_complement'''.split()
PROVENANCE = '''hcp/hcp_recovery_provenance.parquet ipai/ipai_recovery_provenance.parquet tourism/tourism_complement_provenance.parquet anp/anp_complement_provenance.parquet bam/bam_count_recovery_provenance.parquet maadialna/dam_stock_provenance.parquet'''.split()
REPORTS = '''hcp_recovery_accepted.csv hcp_recovery_rejected.csv hcp_initiative02_comparison.csv hcp_cross_initiative_conflicts.csv hcp_recovery_internal_conflicts.csv hcp_complement_accounting_checks.csv ipai_recovery_accepted.csv ipai_recovery_rejected.csv ipai_complement_comparison.csv ipai_cross_initiative_conflicts.csv ipai_recovery_internal_conflicts.csv tangermed_complement_manifest.json tangermed_complement_errors.json tangermed_text_verification.csv tangermed_complement_comparison.csv tourism_document_inventory.csv tourism_page_inventory.csv tourism_document_coverage.csv tourism_extraction_errors.csv tourism_ocr_inventory.csv tourism_ocr_errors.csv tourism_v1_rejected.csv tourism_v1_conflicts.csv tourism_v2_rejected.csv tourism_v2_variation_checks.csv tourism_consolidated_conflicts.csv tourism_consolidated_coverage.csv anp_document_discovery.csv anp_discovery_manifest.json anp_discovery_errors.json anp_document_manifest.json anp_document_inventory.csv anp_page_inventory.csv anp_acquisition_errors.json anp_ocr_inventory.csv anp_ocr_errors.csv anp_v1_rejected.csv anp_v1_conflicts.csv anp_v1_passenger_checks.csv anp_v2_rejected.csv anp_v2_accounting_checks.csv anp_consolidated_conflicts.csv ompic_missing_periods.csv ompic_complement_discovery.csv ompic_annual_manifest.csv ompic_annual_page_inventory.csv ompic_annual_errors.csv ompic_complement_comparison.csv ompic_monthly_comparison.csv ompic_monthly_quarantine.csv bam_recovery_missing_pages.csv bam_count_recovery_rejected.csv bam_unmapped_localities.csv bam_complement_comparison.csv dam_stock_rejected.csv dam_stock_conflicts.csv onda_document_discovery.csv onda_discovery_manifest.json onda_discovery_errors.json onda_complement_manifest.csv onda_complement_errors.csv'''.split()

def require(ok,msg):
    if not ok: raise ValueError(msg)
def sha(p):
    with p.open('rb') as f: return hashlib.file_digest(f,'sha256').hexdigest()
def write_json(p,o): p.write_text(json.dumps(o,indent=2,ensure_ascii=False,default=str)+'\n',encoding='utf-8')
def write_csv(p,df): df.to_csv(p,index=False,encoding='utf-8-sig',lineterminator='\n')
def read(base,rel):
    p=base/rel; require(p.is_file(),f'Missing {p}'); return pd.read_parquet(p)
def keyframe(df,keys):
    d=df[keys].copy()
    for k in keys:
        d[k]=d[k].astype('string').str.strip()
    return d

def assert_delta(new,old,keys,label,month_period=False):
    a=keyframe(new,keys); b=keyframe(old,keys)
    if month_period:
        for d in (a,b): d['period']=d['period'].str[:7]
    overlap=a.merge(b.drop_duplicates(),on=keys,how='inner')
    require(overlap.empty,f'{label}: {len(overlap)} overlapping business keys with initiative02')
    return dict(dataset=label,previous_rows=len(old),new_rows=len(new),overlap=0,status='PASS',keys=keys)

def correct_ompic(base,previous,frames,logs):
    y=frames['ompic_ytd']; m=frames['ompic_monthly']; a=frames['ompic_annual']
    old=read(previous,'staging/ompic_history/ompic_ytd_candidates.parquet')
    oldm=read(previous,'staging/ompic_history/ompic_monthly_derived_candidates.parquet')
    mapping={'new_legal_entities':6292,'new_natural_person_businesses':5155,'new_businesses_total':11447}
    nov={'new_legal_entities':7009,'new_natural_person_businesses':5706,'new_businesses_total':12715}
    bad=y[y['period_end'].astype(str).eq('2023-12-31')].copy()
    require(len(bad)==3 and bad.set_index('indicator')['value'].to_dict()==nov,'Unexpected December OMPIC snapshot')
    require(bad['sha256'].str.startswith('18642778').all(),'Unexpected December source')
    nv=old[old['period_end'].astype(str).eq('2023-11-30')]
    require(len(nv)==3 and nv.set_index('indicator')['value'].to_dict()==nov,'Previous November OMPIC source differs')
    inv=pd.read_csv(base/'reports/ompic_annual_page_inventory.csv',dtype={'sha256':str})
    src=inv[inv['sha256'].str.startswith('16263b5d') & inv['source_page'].eq(3)]
    require(len(src)==1,'October OMPIC source not unique')
    src=src.iloc[0]; text=(base/src['text_file']).read_text(encoding='utf-8-sig')
    require('31/10/2023' in text and re.search(r'6\s*292',text) and re.search(r'5\s*155',text),'October source evidence differs')
    dec=inv[inv['sha256'].str.startswith('18642778') & inv['source_page'].eq(3)]
    require(len(dec)==1 and '30/11/2023' in (base/dec.iloc[0]['text_file']).read_text(encoding='utf-8-sig'),'December source period evidence differs')
    octo=bad.copy(); octo['period_end']='2023-10-31'; octo['publication_vintage']='2023-11'; octo['value']=octo['indicator'].map(mapping)
    octo['sha256']=src['sha256']; octo['source_url']=src['source_url']; octo['source_page']=3
    octo['quality_status']='pending_semantic_review'; octo['extraction_method']='manual_period_header_review'
    frames['ompic_ytd']=pd.concat([y.drop(index=bad.index),octo],ignore_index=True)
    extra=[]
    for _, row in nv.iterrows():
        indicator=row['indicator']; prev=mapping[indicator]
        extra.append(dict(publisher='OMPIC',geo_type='region',geography=row['geography'],indicator=indicator,period='2023-11',aggregation='monthly',value=int(row['value'])-prev,unit='count',current_source_sha256=row['sha256'],previous_source_sha256=src['sha256'],current_ytd=row['value'],previous_ytd=prev,observation_type='derived_candidate',derivation_method='consecutive_ytd_difference',quality_status='pending_semantic_review'))
    require(not m['period'].eq('2023-12').any(),'December monthly quarantine must be applied before delivery')
    frames['ompic_monthly']=pd.concat([m,pd.DataFrame(extra)],ignore_index=True)
    logs.extend([dict(dataset='ompic_ytd',key='2023-12',old_value=12715,new_value=None,action='quarantine_wrong_reference_period',source_sha256=bad.iloc[0]['sha256'],source_page=3,reason='RCC section ends 30/11/2023, already available in initiative02'),dict(dataset='ompic_ytd',key='2023-10',old_value=None,new_value=11447,action='recover_correct_period',source_sha256=src['sha256'],source_page=3,reason='November bulletin RCC section ends 31/10/2023; PM 6292, PP 5155'),dict(dataset='ompic_monthly',key='2023-11',old_value=None,new_value=1268,action='derive_consecutive_ytd',source_sha256=nv.iloc[0]['sha256'],source_page=3,reason='12715 - 11447; PM 717, PP 551; no December estimate')])
    return bad, nv, old, oldm

def correct_dam(df,logs):
    d=df.copy(); mask=d['geo_code'].eq('DAR_KHROUFA') & d['period'].astype(str).eq('2026-11-18')
    require(mask.sum()==1,'Dar Khroufa correction target not unique')
    row=d.loc[mask].iloc[0]
    require(row['sha256']=='cbb38b82d2d2bd4bddca7fa7ee5ed92e9f3333595954b8eae0fa0250a98d3386' and float(row['value'])==569.39,'Unexpected Dar Khroufa source/value')
    d['value_before_review']=np.nan; d.loc[mask,'value_before_review']=569.39; d.loc[mask,'value']=369.39
    d.loc[mask,'extraction_method']='ocr_text_visual_correction'; d.loc[mask,'quality_status']='visual_correction_pending_semantic_review'
    logs.append(dict(dataset='dam',key='DAR_KHROUFA/2026-11-18',old_value=569.39,new_value=369.39,action='visual_ocr_correction',source_sha256=row['sha256'],source_page=5,reason='Visually checked Loukkos graphic, stock column reads 369.39 Mm3; raw OCR preserved'))
    return d

def validate(c,d):
    name=c['dataset_id']; keys=c['business_key']
    require(len(d)==c['expected_snapshot_rows'],f'{name}: unexpected row count {len(d)}')
    require(set(c['required_columns'])<=set(d),f'{name}: missing fields {set(c["required_columns"])-set(d)}')
    k=keyframe(d,keys); require(not k.isna().any().any() and not k.eq('').any().any(),f'{name}: null/blank key')
    require(not k.duplicated().any(),f'{name}: duplicate key')
    v=pd.to_numeric(d['value'],errors='coerce'); require(not (d['value'].notna() & v.isna()).any() and np.isfinite(v.dropna()).all(),f'{name}: invalid numeric value')
    require(int(v.isna().sum())==c['value_null_count_snapshot'],f'{name}: unexpected missing values')
    require(d['indicator'].map(c['metrics']).eq(d['unit']).all(),f'{name}: indicator/unit mismatch')
    for field in ('sha256','current_source_sha256','previous_source_sha256'):
        if field in d:
            require(d[field].dropna().astype(str).str.fullmatch('[0-9a-fA-F]{64}').all(),f'{name}: invalid source hash in {field}')
    if name=='tourism': require(v[d['indicator'].eq('hotel_occupancy_rate')].between(0,100).all(), 'Tourism occupancy range')
    if name in ('bam','dam','anp','tangermed') or name.startswith('ompic'): require(v.dropna().ge(0).all(),f'{name}: negative stock/count')
    if name=='bam': require(set(d.geo_code.astype(str))=={'151','156'},'BAM unexpected native codes')
    return dict(dataset_id=name,path=c['path'],rows=len(d),numeric_values=int(v.notna().sum()),null_values=int(v.isna().sum()),business_key=keys,key_audit='PASS',semantic_status='pending_homologation',schema=[dict(column=x,dtype=str(d[x].dtype),null_count=int(d[x].isna().sum())) for x in d])

def manifest_verify(out,staged=False):
    entries=json.loads((out/'DELIVERY_MANIFEST.json').read_text(encoding='utf-8')); declared={x['path']:x for x in entries}
    require(len(entries)==len(declared),'Duplicate manifest entries')
    actual={x.relative_to(out).as_posix():x for x in out.rglob('*') if x.is_file() and x.name!='DELIVERY_MANIFEST.json'}
    require(set(actual)==set(declared),'Unexpected or missing files in delivery')
    for rel,p in actual.items():
        e=declared[rel]; require(p.stat().st_size==e['bytes'] and sha(p)==e['sha256'],f'Hash mismatch: {rel}')
    if staged:
        root=Path(subprocess.check_output(['git','rev-parse','--show-toplevel'],text=True).strip()).resolve()
        for p in [*actual.values(),out/'DELIVERY_MANIFEST.json']:
            path=p.resolve().relative_to(root).as_posix()
            blob=subprocess.check_output(['git','cat-file','blob',':'+path]); require(hashlib.sha256(blob).hexdigest()==sha(p),f'Staged Git bytes differ: {path}')
    print('Manifest entries:',len(entries),'Integrity: PASS' + (' (staged Git bytes)' if staged else ''))

def main():
    parser=argparse.ArgumentParser(); parser.add_argument('--base',type=Path); parser.add_argument('--previous',type=Path); parser.add_argument('--output',type=Path,required=True); parser.add_argument('--verify',action='store_true'); parser.add_argument('--staged',action='store_true'); args=parser.parse_args()
    out=args.output.resolve()
    if args.verify: manifest_verify(out,args.staged); return
    base=args.base.resolve(); previous=args.previous.resolve(); require(not out.exists(),'Destination exists: do not overwrite; review or move aside')
    require(base not in out.parents and previous not in out.parents and out not in base.parents and out not in previous.parents,'Output must be outside local inputs')
    frames={}; corrections=[]; audits=[]; delta_checks=[]
    for c in SPEC['contracts']:
        d=read(base,c['path']); require(len(d)==c['local_snapshot_rows'],f'{c["dataset_id"]}: unexpected local row count {len(d)}'); frames[c['dataset_id']]=d
    bad,nv,oldy,oldm=correct_ompic(base,previous,frames,corrections)
    frames['dam']=correct_dam(frames['dam'],corrections)
    hcp=read(previous,'staging/consolidated/hcp/hcp_regional_consolidated.parquet'); finance=read(previous,'staging/consolidated/finance/finance_consolidated_candidates.parquet'); port=read(previous,'staging/tangermed/tangermed_observations_candidates.parquet')
    bam=frames['bam']; b_old=finance[finance['geo_type'].eq('banking_locality')]; cat=b_old[b_old['indicator'].eq('bank_branches')]['category'].dropna().unique(); require(len(cat)==1,'BAM category in initiative02 not unique; review mapping'); bam['category']=cat[0]
    for label,prior in [('hcp',hcp),('ipai',finance[finance['geo_type'].eq('city')]),('bam',b_old),('tangermed',port),('ompic_ytd',oldy),('ompic_monthly',oldm)]:
        c=next(x for x in SPEC['contracts'] if x['dataset_id']==label); delta_checks.append(assert_delta(frames[label],prior,c['business_key'],label,label=='bam'))
    refs=[]
    for c in SPEC['reference_tables']:
        p=base/c['path']; d=pd.read_csv(p,dtype=str) if p.suffix=='.csv' else pd.read_parquet(p)
        require(len(d)==c['rows'] and not d[c['key']].isna().any().any() and not d.duplicated(c['key']).any(),f'Reference validation failed: {p}')
        refs.append((c,p,d))
    geo=refs[0][2]; codes=set(geo['province_code_candidate'].astype(str)); require(codes=={'1511','1227','1571','1573','1331','1151','1051','1405'},'Unexpected candidate province codes')
    require(geo['geometry_file_sha256'].eq('cf3ddf1c7ffea698dbb61c4ca2905f145b0137c69fbbdd44922c796046ecd5ab').all(),'Geometry hash mismatch')
    require(set(refs[1][2]['parent_province_code_candidate'].dropna())<=codes,'Unmapped crosswalk code')
    for c in SPEC['contracts']: audits.append(validate(c,frames[c['dataset_id']]))
    require(sum(x['rows'] for x in audits)==3097,'Unexpected total')
    # Create temporary sibling; publish complete snapshot atomically, never overwrite.
    out.parent.mkdir(parents=True,exist_ok=True); tmp=Path(tempfile.mkdtemp(prefix='initiative03_build_',dir=out.parent))
    missing=[]
    try:
        (tmp/'reports').mkdir(); (tmp/'scripts').mkdir()
        def copy(rel,required=False):
            src=base/rel
            if not src.is_file():
                if required: raise FileNotFoundError(src)
                missing.append(rel); return
            dst=tmp/rel; dst.parent.mkdir(parents=True,exist_ok=True)
            if src.suffix in ('.py','.ps1','.md'): dst.write_text('\n'.join(l.rstrip() for l in src.read_text(encoding='utf-8-sig').splitlines()).rstrip()+'\n',encoding='utf-8')
            else: shutil.copy2(src,dst)
        for c,audit in zip(SPEC['contracts'],audits):
            dst=tmp/c['path']; dst.parent.mkdir(parents=True,exist_ok=True); frames[c['dataset_id']].to_parquet(dst,index=False); audit['sha256']=sha(dst); audit['input_sha256']=sha(base/c['path'])
        for c,p,d in refs: copy(c['path'],True)
        for rel in PROVENANCE: copy('staging/'+rel,True)
        # Original OCR provenance intentionally unmodified; correction ledger links it to corrected candidate.
        for n in SCRIPTS: copy('scripts/'+n+'.py')
        for n in REPORTS: copy('reports/'+n)
        write_csv(tmp/'reports/ompic_ytd_wrong_period_quarantine.csv',bad)
        write_csv(tmp/'reports/ompic_november_existing_reference.csv',nv)
        write_csv(tmp/'reports/DELIVERY_CORRECTIONS.csv',pd.DataFrame(corrections))
        write_json(tmp/'reports/CROSS_INITIATIVE_KEY_AUDIT.json',delta_checks)
        # Reports and provenance are evidence, never additional ingestion datasets.
        for n in ['DATA_CONTRACTS_INITIATIVE03.json','TERRAPULSE_INITIATIVE03_PASSATION.md','prepare_delivery.py','publish_initiative03.ps1','README.md']:
            shutil.copy2(HERE/n,tmp/n)
        (tmp/'.gitattributes').write_text('* -text\n*.csv whitespace=cr-at-eol\n',encoding='ascii')
        write_json(tmp/'DELIVERY_VALIDATION.json',dict(generated_at=datetime.now(timezone.utc).isoformat(),status='candidate_structural_audit_only',publication_allowed=False,economic_rows=3097,reference_rows=22,numeric_values=sum(a['numeric_values'] for a in audits),datasets=audits,cross_initiative_checks=delta_checks,optional_files_missing=missing,raw_archives_included=False,semantic_status='pending_homologation'))
        write_csv(tmp/'DELIVERY_DATASET_CATALOG.csv',pd.DataFrame([{k:v for k,v in a.items() if k not in ('schema','business_key')} for a in audits]))
        entries=[dict(path=p.relative_to(tmp).as_posix(),bytes=p.stat().st_size,sha256=sha(p)) for p in sorted(tmp.rglob('*')) if p.is_file()]
        write_json(tmp/'DELIVERY_MANIFEST.json',entries); manifest_verify(tmp)
        require(not out.exists(),'Destination created concurrently'); tmp.rename(out)
    except Exception:
        shutil.rmtree(tmp,ignore_errors=True); raise
    print('===== INITIATIVE03 DELIVERY ====='); print('Datasets:',len(audits),'Economic rows:',3097,'Numeric values:',sum(a['numeric_values'] for a in audits)); print('Reference rows: 22'); print('Structural key checks: PASS; semantic approval: PENDING'); print('Optional files not found:',len(missing)); print('Output:',out)
if __name__=='__main__': main()
