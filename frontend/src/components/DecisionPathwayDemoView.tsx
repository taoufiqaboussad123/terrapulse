import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Activity, ArrowDownRight, ArrowRight, Building2, Droplets, Fuel, GraduationCap, HeartPulse, Info, MapPin, Users } from 'lucide-react';
import { useEconomyPageData } from '../data/EconomyPageDataContext';
import { PROVINCES } from '../data/ttaData';
import { computeLandConsumptionRatio, computeWaterReserveDays } from '../data/costOfLivingData';
import { formatIntegerFr, formatNumberFr } from '../utils/formatters';

type Row = Record<string, any>;
const normalize = (v:string) => v.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
const provinceIdFor = (name:string) => PROVINCES.find(p=>normalize(p.name)===normalize(name))?.id;
const distKm = (a:{lat:number;lon:number},b:{lat:number;lon:number}) => {
  const r=Math.PI/180, dlat=(b.lat-a.lat)*r, dlon=(b.lon-a.lon)*r;
  return Math.max(5,6371*2*Math.asin(Math.sqrt(Math.sin(dlat/2)**2+Math.cos(a.lat*r)*Math.cos(b.lat*r)*Math.sin(dlon/2)**2)));
};

export function DecisionPathwayDemoView() {
  const {data,loading,error}=useEconomyPageData();
  const [destination,setDestination]=useState('Tanger-Assilah');
  const [jobs,setJobs]=useState(5000);
  const [occupancy,setOccupancy]=useState(1.3);
  const [dieselShock,setDieselShock]=useState(10);
  const [accessRows,setAccessRows]=useState<Row[]>([]);
  const [accessLoading,setAccessLoading]=useState(true);

  useEffect(()=>{const controller=new AbortController();fetch('/api/access/territories?geo_type=province',{signal:controller.signal}).then(r=>r.ok?r.json():Promise.reject(new Error(String(r.status)))).then(payload=>setAccessRows(payload.territories??[])).catch(()=>setAccessRows([])).finally(()=>{if(!controller.signal.aborted)setAccessLoading(false);});return()=>controller.abort();},[]);

  const flows=data?.employeeFlows;
  const workplaces=(flows?.workplaces??[]) as Row[];
  const selectedWorkplace=workplaces.find(w=>normalize(w.province)===normalize(destination));
  const gravity=(flows?.gravityMatrix??[]) as Row[];
  const destFlows=gravity.filter(row=>normalize(row.destinationProvince)===normalize(destination));
  const destTotal=destFlows.reduce((sum,row)=>sum+Number(row.workers||0),0);
  const originShares=destFlows.map(row=>({province:row.originProvince,share:destTotal?Number(row.workers||0)/destTotal:0,workers:destTotal?jobs*Number(row.workers||0)/destTotal:0})).sort((a,b)=>b.workers-a.workers);
  const communes=(flows?.communes??[]) as Row[];
  const commute=useMemo(()=>{
    if(!selectedWorkplace||!communes.length||!jobs)return {carWorkers:0,vehicleKm:0,litres:0,communes:[] as Row[]};
    const originTotals=new Map<string,number>();
    for(const c of communes){const key=normalize(c.province);originTotals.set(key,(originTotals.get(key)??0)+Number(c.employedResidents||0));}
    const communeRows:Row[]=[]; let cars=0,km=0;
    for(const c of communes){
      const origin=originShares.find(row=>normalize(row.province)===normalize(c.province));
      const residentTotal=originTotals.get(normalize(c.province))??0;
      const employed=Number(c.employedResidents||0);
      const allocated=residentTotal&&origin?origin.workers*employed/residentTotal:0;
      const carShare=Number(c.modeSharesPct?.['Voiture privée']??0)/100;
      const distance=distKm({lat:Number(c.lat),lon:Number(c.lon)},{lat:Number(selectedWorkplace.lat),lon:Number(selectedWorkplace.lon)});
      const carWorkers=allocated*carShare;
      cars+=carWorkers; km+=carWorkers*distance*2/occupancy;
      if(allocated>0)communeRows.push({name:c.name,province:c.province,workers:allocated,carWorkers,distance});
    }
    return {carWorkers:cars,vehicleKm:km,litres:km*.07,communes:communeRows.sort((a,b)=>b.workers-a.workers)};
  },[communes,selectedWorkplace,jobs,occupancy,originShares]);

  if(loading)return <main className="min-h-screen bg-[#0A1016] p-10 text-slate-300">Chargement des bases territoriales…</main>;
  if(!data||!flows)return <main className="min-h-screen bg-[#0A1016] p-10 text-rose-200">Données économiques indisponibles : {error}</main>;

  const provinceId=provinceIdFor(destination);
  const land=provinceId?data.costOfLivingData.LAND_CONSUMPTION_PROVINCES.find(p=>p.provinceId===provinceId):undefined;
  const landResult=land?computeLandConsumptionRatio(land):null;
  const cereal=provinceId?data.costOfLivingData.CEREAL_PROVINCES.find(p=>p.provinceId===provinceId):undefined;
  const waterId=provinceId==='al-hoceima'?'al-hoceima':provinceId==='tetouan'||provinceId==='mdiq-fnideq'?'tetouan-mdiq':provinceId==='larache'||provinceId==='chefchaouen'||provinceId==='ouezzane'?'larache-ouezzane':'tanger';
  const water=data.costOfLivingData.WATER_ZONES.find(z=>z.id===waterId);
  const waterDays=water?computeWaterReserveDays(water).days:null;
  const access=accessRows.find(r=>normalize(r.name)===normalize(destination));
  const diesel=flows.observed.dieselRetailSnapshot;
  const retail=(Number(diesel?.min??0)+Number(diesel?.max??0))/2;
  const dailyFuelCost=commute.litres*retail;
  const shockCost=dailyFuelCost*dieselShock/100;
  const originTotal=originShares.reduce((s,r)=>s+r.workers,0);
  const sourceCount=communes.length;
  const mapRows=PROVINCES.map(p=>({...p,workers:originShares.find(r=>normalize(r.province)===normalize(p.name))?.workers??0}));
  const maxOrigin=Math.max(1,...mapRows.map(p=>p.workers));

  return <main className="min-h-screen bg-[#0A1016] text-[#F2F0EA]"><div className="mx-auto max-w-[1540px] space-y-5 px-4 py-5 sm:px-6 xl:px-8">
    <header className="flex flex-wrap items-start justify-between gap-4 border-b border-white/10 pb-4"><div><p className="text-[10px] uppercase tracking-[.2em] text-teal-300">TerraPulse AI · parcours de décision territoriale</p><h1 className="mt-1 font-serif text-3xl sm:text-4xl">Si une zone industrielle se développe, quels territoires sont concernés ?</h1><p className="mt-2 max-w-4xl text-sm text-slate-400">Une démonstration multisectorielle à l’échelle TTA → province → commune, à partir des bases existantes et d’un scénario ajustable.</p></div><div className="max-w-sm rounded-xl border border-amber-300/30 bg-amber-300/[.07] p-3 text-[11px] leading-relaxed text-amber-100"><b className="block text-xs">Démonstration de scénario, pas prévision</b>Les données de référence proviennent des jeux disponibles. Les emplois ajoutés, leur répartition et les coûts induits sont calculés sous hypothèses ; aucune causalité sur santé, éducation, habitat, eau ou récoltes n’est postulée.</div></header>

    <section className="grid gap-3 lg:grid-cols-[.9fr_1.1fr]"><article className="rounded-2xl border border-white/10 bg-[#0D151D] p-4"><Overline>1 · DÉCISION À EXAMINER</Overline><h2 className="mt-1 font-serif text-xl">Scénario d’expansion d’un pôle</h2><div className="mt-4 grid gap-3 sm:grid-cols-2"><label className="text-xs text-slate-400">Province d’implantation<select value={destination} onChange={e=>setDestination(e.target.value)} className="mt-1 w-full rounded-lg border border-white/10 bg-[#091018] px-3 py-2 text-white">{workplaces.map(w=><option key={w.province}>{w.province}</option>)}</select></label><label className="text-xs text-slate-400">Emplois hypothétiques : <b className="text-teal-200">{formatIntegerFr(jobs)}</b><input type="range" min={1000} max={20000} step={500} value={jobs} onChange={e=>setJobs(Number(e.target.value))} className="mt-2 w-full accent-teal-300"/><span className="flex justify-between text-[9px]"><span>1 000</span><span>20 000</span></span></label><label className="text-xs text-slate-400">Occupation moyenne voiture : {formatNumberFr(occupancy,1)}<input type="range" min={1} max={3} step={.1} value={occupancy} onChange={e=>setOccupancy(Number(e.target.value))} className="mt-2 w-full accent-teal-300"/></label><label className="text-xs text-slate-400">Choc diesel hypothétique : +{dieselShock}%<select value={dieselShock} onChange={e=>setDieselShock(Number(e.target.value))} className="mt-1 w-full rounded-lg border border-white/10 bg-[#091018] px-3 py-2 text-white"><option value={0}>0 %</option><option value={10}>10 %</option><option value={20}>20 %</option></select></label></div><p className="mt-3 text-[10px] leading-relaxed text-slate-500">Emplois de scénario = paramètre choisi par l’utilisateur. L’allocation domicile–travail reprend les parts de la matrice gravitaire existante ; elle ne prédit pas le recrutement réel.</p></article>
      <article className="rounded-2xl border border-white/10 bg-[#0D151D] p-4"><Overline>2 · BASE TERRITORIALE ACTUELLE</Overline><h2 className="mt-1 font-serif text-xl">Ce que les données décrivent déjà</h2><div className="mt-3 grid gap-2 sm:grid-cols-3"><DataStat label="Emplois permanents CEE · TTA" value={formatIntegerFr(flows.observed.ceePermanentJobs)} /><DataStat label="Emplois industriels CEE · TTA" value={formatIntegerFr(flows.observed.ceeIndustrialJobs)} /><DataStat label="Communes représentées dans le modèle" value={`${formatIntegerFr(sourceCount)} / ${formatIntegerFr(flows.model?.communeMatchCount??sourceCount)}`} /></div><div className="mt-3 flex flex-wrap gap-2 text-[9px] text-slate-500"><span className="rounded-full border border-white/10 px-2 py-1">CEE · emplois au lieu de travail</span><span className="rounded-full border border-white/10 px-2 py-1">RGPH · actifs résidents</span><span className="rounded-full border border-white/10 px-2 py-1">Matrice gravitaire · estimation spatiale</span></div></article></section>

    <section className="rounded-2xl border border-white/10 bg-[#0D151D] p-4 sm:p-5"><div className="flex flex-wrap items-end justify-between gap-3"><div><Overline>3 · CHEMIN DE TRANSMISSION · TTA → PROVINCE → COMMUNE</Overline><h2 className="mt-1 font-serif text-xl">Comment cette décision peut toucher les autres domaines</h2></div><span className="text-[10px] text-slate-500">Ligne pleine : calculable · pointillé : contexte à surveiller</span></div><div className="mt-4 flex flex-wrap items-stretch gap-2">{[
      {title:'Industrie & économie',sub:`+${formatIntegerFr(jobs)} emplois supposés`,type:'scenario',icon:<Building2 size={16}/>},
      {title:'Population active',sub:`${formatIntegerFr(originTotal)} actifs alloués par origine`,type:'derived',icon:<Users size={16}/>},
      {title:'Mobilité & carburant',sub:`${formatIntegerFr(commute.vehicleKm)} véhicule-km / jour · ${formatIntegerFr(commute.litres)} L`,type:'derived',icon:<Fuel size={16}/>},
      {title:'Bâti & pression urbaine',sub:landResult?`Bâti ${formatNumberFr(landResult.builtAnnualPct,2)} %/an · pop. ${formatNumberFr(landResult.popAnnualPct,2)} %/an`:'Série provinciale non disponible',type:'context',icon:<Building2 size={16}/>},
      {title:'Éducation & santé',sub:access?`École ${formatNumberFr(access.school_any_pop_share_within_30min,1)} % · soins ${formatNumberFr(access.health_primary_pop_share_within_30min,1)} % à 30 min`:accessLoading?'Chargement accessibilité…':'Accessibilité provinciale non chargée',type:'context',icon:<GraduationCap size={16}/>},
      {title:'Eau & agriculture',sub:`${waterDays==null?'Donnée de réserve n.d.':`≈ ${formatIntegerFr(waterDays)} jours de besoin potable`} · ${cereal?`rendement ref. ${formatNumberFr(cereal.avgYieldQxHa,1)} qx/ha`:'repère agricole régional'}`,type:'context',icon:<Droplets size={16}/>},
    ].map((step,i)=><div key={step.title} className={`flex min-w-[190px] flex-1 items-center gap-2 rounded-xl border p-3 ${step.type==='context'?'border-dashed border-sky-300/20 bg-sky-300/[.035]':'border-teal-300/20 bg-teal-300/[.045]'}`}><span className={step.type==='context'?'text-sky-300':'text-teal-300'}>{step.icon}</span><div><p className="text-[11px] font-semibold">{step.title}</p><p className="mt-1 text-[9px] leading-relaxed text-slate-400">{step.sub}</p></div>{i<5&&<ArrowRight size={13} className="ml-auto hidden shrink-0 text-slate-600 2xl:block"/>}</div>)}</div><p className="mt-3 text-[10px] text-slate-500">Les données d’éducation, santé, bâti, eau et agriculture décrivent l’exposition territoriale de référence. Le scénario n’en prédit pas l’évolution.</p></section>

    <section className="grid gap-4 xl:grid-cols-[1.1fr_.9fr]"><article className="rounded-2xl border border-white/10 bg-[#0D151D] p-4 sm:p-5"><Overline>4 · RÉSIDENTS CONCERNÉS · RÉPARTITION MODÉLISÉE</Overline><h2 className="mt-1 font-serif text-xl">D’où pourraient venir les nouveaux actifs ?</h2><p className="mt-1 text-[10px] text-slate-500">Répartition provinciale tirée de la matrice gravitaire ; ventilation communale distribuée selon les actifs résidents RGPH.</p><div className="mt-3 grid gap-3 lg:grid-cols-[1fr_.85fr]"><div className="rounded-xl bg-[#091018] p-2"><svg viewBox="0 0 800 540" role="img" aria-label="Carte des provinces TTA et part estimée des origines de travailleurs" className="w-full">{mapRows.map(p=>{const intensity=p.workers/maxOrigin;const fill=intensity>.5?'#0F766E':intensity>.2?'#155E75':'#17232F';return <g key={p.id} onClick={()=>setDestination(p.name)} className="cursor-pointer"><path d={p.path} fill={fill} fillOpacity={.42+intensity*.52} stroke={normalize(p.name)===normalize(destination)?'#FBBF24':'#526171'} strokeWidth={normalize(p.name)===normalize(destination)?3:1.5}/><text x={p.labelPos[0]} y={p.labelPos[1]} textAnchor="middle" fill="#E2E8F0" fontSize="12" fontWeight="600">{p.name.split('-')[0]}</text><text x={p.labelPos[0]} y={p.labelPos[1]+15} textAnchor="middle" fill="#AAB6C4" fontSize="10">{formatIntegerFr(p.workers)}</text></g>})}</svg><div className="flex justify-between px-2 pb-1 text-[9px] text-slate-500"><span>Origine potentielle estimée</span><span>Destination : {destination}</span></div></div><div className="rounded-xl bg-[#091018] p-3"><p className="text-xs font-medium">Principales origines provinciales</p><div className="mt-3 space-y-2">{originShares.slice(0,8).map(r=><div key={r.province}><div className="flex justify-between text-[10px]"><span className="text-slate-300">{r.province}</span><span className="font-mono text-teal-200">≈ {formatIntegerFr(r.workers)}</span></div><div className="mt-1 h-1.5 rounded bg-white/10"><div className="h-full rounded bg-teal-400" style={{width:`${Math.min(100,r.share*100)}%`}}/></div></div>)}</div><div className="mt-4 border-t border-white/10 pt-3"><p className="text-[10px] font-medium">Communes d’origine les plus représentées</p>{commute.communes.slice(0,5).map(c=><div key={c.name} className="mt-1 flex justify-between gap-2 text-[9px] text-slate-400"><span>{c.name} · {c.province}</span><span>{formatIntegerFr(c.workers)}</span></div>)}</div></div></div></article>

      <div className="space-y-4"><article className="rounded-2xl border border-teal-300/15 bg-[#0D151D] p-4"><Overline>5 · IMPACT CALCULABLE SOUS HYPOTHÈSES</Overline><h2 className="mt-1 font-serif text-xl">Mobilité quotidienne simulée</h2><div className="mt-3 grid grid-cols-2 gap-2"><DataStat label="Actifs en voiture" value={`≈ ${formatIntegerFr(commute.carWorkers)}`} /><DataStat label="Distance aller-retour" value={`${formatIntegerFr(commute.vehicleKm)} véhicule-km`} /><DataStat label="Carburant estimé" value={`${formatIntegerFr(commute.litres)} L / jour`} /><DataStat label="Coût au prix indicatif actuel" value={`≈ ${formatIntegerFr(dailyFuelCost)} DH / jour`} /><DataStat label={`Surcoût diesel +${dieselShock}%`} value={`≈ ${formatIntegerFr(shockCost)} DH / jour`} /><DataStat label="Coût par actif ajouté" value={jobs?`≈ ${formatNumberFr(dailyFuelCost/jobs,2)} DH / jour`:'n.d.'} /></div><p className="mt-3 text-[9px] leading-relaxed text-slate-500">Calcul sur les coordonnées communales et parts de voiture RGPH, distance à vol d’oiseau plancher 5 km, aller-retour, 7 L/100 km et prix diesel national indicatif du {diesel?.date??'relevé n.d.'}. Le coût par emploi n’est pas une mesure du pouvoir d’achat des ménages.</p></article>
        <article className="rounded-2xl border border-sky-300/15 bg-[#0D151D] p-4"><Overline>6 · CONTEXTE MULTISECTORIEL · PAS D’EFFET CAUSAL ESTIMÉ</Overline><h2 className="mt-1 font-serif text-xl">Ce qu’un décideur doit vérifier ensuite</h2><div className="mt-3 space-y-2">{[
          {icon:<Activity size={15}/>,title:'Industrie',text:`Base ${formatIntegerFr(selectedWorkplace?.industrialJobs??0)} emplois industriels CEE recensés à ${destination}. Le scénario ajoute ${formatIntegerFr(jobs)} emplois par hypothèse.`},
          {icon:<Building2 size={15}/>,title:'Bâti & population',text:landResult?`Sur 2015–2025, bâti ${formatNumberFr(landResult.builtAnnualPct,2)} %/an face à population ${formatNumberFr(landResult.popAnnualPct,2)} %/an. À surveiller avant d’augmenter la pression urbaine.`:'Indicateur bâti/population non disponible pour cette province.'},
          {icon:<HeartPulse size={15}/>,title:'Éducation & santé',text:access?`Accès réseau de la population : école ${formatNumberFr(access.school_any_pop_share_within_30min,1)} % et soins primaires ${formatNumberFr(access.health_primary_pop_share_within_30min,1)} % à 30 min. Valeurs de référence, pas capacité future.`:'Indicateurs d’accessibilité non disponibles dans l’API.'},
          {icon:<Droplets size={15}/>,title:'Eau & agriculture',text:`Réserve potable théorique ${waterDays==null?'n.d.':`≈ ${formatIntegerFr(waterDays)} jours`} dans la zone de référence ; ${cereal?`rendement céréalier estimé de référence ${formatNumberFr(cereal.avgYieldQxHa,1)} qx/ha.`:'pas de rendement provincial raccordé.'} Ce scénario n’impute pas d’eau industrielle.`},
        ].map(item=><div key={item.title} className="flex gap-2 rounded-lg bg-[#091018] p-2.5"><span className="mt-0.5 text-sky-300">{item.icon}</span><div><p className="text-[10px] font-semibold text-slate-200">{item.title}</p><p className="mt-0.5 text-[9px] leading-relaxed text-slate-400">{item.text}</p></div></div>)}</div></article></div></section>

    <section className="rounded-2xl border border-white/10 bg-[#0D151D] p-4"><div className="flex items-start gap-2"><Info size={15} className="mt-0.5 text-amber-300"/><div><p className="text-xs font-medium text-amber-100">Lecture de la démonstration</p><p className="mt-1 text-[10px] leading-relaxed text-slate-400">Cette page utilise les échelles réelles des jeux TerraPulse : une région, {workplaces.length} provinces d’emploi et {sourceCount} communes dans l’expérience de flux. Le nombre d’emplois et les effets de mobilité sont un scénario reproductible. Bâti, accessibilité, eau et agriculture sont des indicateurs de contexte observés/estimés à leurs échelles propres ; ils ne sont pas modifiés par un coefficient inventé. Pas de prédiction stricte, de causalité ou de recommandation automatique.</p></div></div></section>
    <footer className="flex flex-wrap justify-between gap-2 border-t border-white/10 pt-3 text-[9px] text-slate-500"><span>Sources de base : données du backend économie TerraPulse · CEE · RGPH · accessibilité réseau · GHSL · CHIRPS</span><span>Scénario de démonstration · comparer avant de décider</span></footer>
  </div></main>;
}

function Overline({children}:{children:ReactNode}){return <p className="text-[9px] uppercase tracking-[.16em] text-teal-300">{children}</p>}
function DataStat({label,value}:{label:string;value:string}){return <div className="rounded-lg bg-[#091018] p-2.5"><p className="text-[9px] leading-snug text-slate-500">{label}</p><p className="mt-1 text-sm font-semibold text-slate-100">{value}</p></div>}
