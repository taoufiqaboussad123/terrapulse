import { useMemo, useState } from 'react';
import type { EconomyPageData } from '../data/EconomyPageDataContext';
import { validateForecast } from '../utils/forecastValidation';
import { formatNumberFr as f } from '../utils/formatters';

export function ForecastDecisionLab({data}: {data:EconomyPageData}) {
  const [target,setTarget] = useState('port');
  const [horizon,setHorizon] = useState(1);
  const series = useMemo(() => [
    {id:'port',label:'Escales portuaires',unit:'escales / mois',source:'PortWatch · mois complets uniquement',rows:data.industryPortDiagnostics.ports.portWatchMonthly.filter(p => !p.partial).map(p => ({month:p.month,value:p.calls}))},
    {id:'mobility',label:'Coût carburant des navettes',unit:'indice · janvier 2017 = 100',source:'IPC carburant HCP · indice mobilité dérivé',rows:data.mobilityCostIndex.series.map(p => ({month:p.month,value:p.index}))},
    ...data.economyForecasts.cities.map(c => ({id:c.city,label:`IPC · ${c.city}`,unit:'indice · 2017 = 100',source:'HCP · IPC général mensuel',rows:c.history.map(p => ({month:p.date,value:p.value}))})),
  ],[data]);
  const active = series.find(s => s.id === target) ?? series[0];
  const result = useMemo(() => validateForecast(active.rows,horizon),[active,horizon]);
  const exportResults = () => {
    if (!result) return;
    const csv = '\uFEFF' + [['serie','origine','horizon','mois','prevision','bas80','haut80','modele','MAE_test','MAE_reference','couverture_test_pct'],[active.label,result.origin,horizon,result.month,result.value,result.low,result.high,result.selected,result.mae,result.baselineMae,result.coverage]].map(row => row.map(v => `"${String(v).replaceAll('"','""')}"`).join(';')).join('\r\n');
    const url = URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
    const a = document.createElement('a'); a.href=url; a.download=`terrapulse-prevision-${target}-${horizon}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(url),1000);
  };
  return <section id="previsions-verifiees" className="rounded-2xl border border-teal-300/20 bg-[#0D151D] p-5 text-[#E2E8F0] space-y-4">
    <header className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-xs uppercase tracking-widest text-teal-300">Laboratoire de prévision · test chronologique</p><h2 className="mt-1 font-serif text-2xl">Que peut-on anticiper avec nos données ?</h2><p className="mt-2 text-sm text-slate-400">Un modèle choisi sur le passé, puis évalué sur 12 mois séparés. Chaque horizon possède son propre test.</p></div><button onClick={exportResults} disabled={!result} className="rounded-lg border border-white/15 px-3 py-2 text-xs hover:bg-white/5 disabled:opacity-40">Exporter les résultats CSV</button></header>
    <div className="flex flex-wrap gap-4"><label className="text-sm text-slate-300">Indicateur<select aria-label="Indicateur à prévoir" value={target} onChange={e => setTarget(e.target.value)} className="ml-2 rounded-lg bg-[#17232F] p-2">{series.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}</select></label><label className="text-sm text-slate-300">Horizon<select value={horizon} onChange={e => setHorizon(Number(e.target.value))} className="ml-2 rounded-lg bg-[#17232F] p-2">{[1,2,3].map(h => <option key={h} value={h}>+{h} mois</option>)}</select></label></div>
    {!result ? <p className="text-amber-200">Il faut 60 mois consécutifs sans doublon pour séparer sélection et évaluation. Cette série ne permet pas ce protocole.</p> : <>
      <div className="grid gap-3 md:grid-cols-4">{[
        ['Prévision · '+result.month, f(result.value,1),active.unit],
        ['Bande empirique cible 80 %',`${f(result.low,1)} – ${f(result.high,1)}`,'Erreur passée · pas une garantie'],
        ['Gain MAE sur le repère',result.gain == null ? 'n.d.' : `${f(result.gain,1)} %`,result.gain != null && result.gain>0 ? 'Erreur plus faible sur le test' : 'Le modèle ne bat pas le repère'],
        ['Couverture sur le test',`${f(result.coverage,0)} %`,'Part des 12 valeurs dans la bande'],
      ].map(([label,value,note]) => <article key={label} className="rounded-xl bg-[#091018] p-4"><p className="text-xs text-slate-400">{label}</p><p className="my-2 font-mono text-2xl text-teal-300">{value}</p><p className="text-xs text-slate-400">{note}</p></article>)}</div>
      <div className="grid gap-4 lg:grid-cols-2"><div><h3 className="font-medium">Épreuve sur les 12 derniers mois observés</h3><svg viewBox="0 0 560 190" role="img" aria-label="Valeurs observées et prévisions hors sélection" className="w-full mt-2">{(() => {
        const values=result.test.flatMap(p => [p.actual,p.predicted,p.baseline]); const min=Math.min(...values), span=Math.max(1,Math.max(...values)-min);
        const y=(v:number)=>150-(v-min)/span*120; const x=(i:number)=>45+i*43;
        return <>{[0,.5,1].map(t=><g key={t}><line x1={45} x2={520} y1={150-t*120} y2={150-t*120} stroke="#334155"/><text x={40} y={154-t*120} textAnchor="end" fill="#94A3B8" fontSize={10}>{f(min+span*t,1)}</text></g>)}{(['actual','predicted','baseline'] as const).map((key,i)=><polyline key={key} points={result.test.map((p,j)=>`${x(j)},${y(p[key])}`).join(' ')} fill="none" stroke={['#5EEAD4','#FBBF24','#94A3B8'][i]} strokeWidth={2} strokeDasharray={i===2?'4 4':undefined}/>)}<text x={45} y={178} fill="#94A3B8" fontSize={11}>{result.test[0].month}</text><text x={520} y={178} textAnchor="end" fill="#94A3B8" fontSize={11}>{result.test.at(-1)!.month}</text></>;
      })()}</svg><p className="text-xs"><span className="text-teal-300">● Observé</span> · <span className="text-amber-300">● Modèle sélectionné</span> · <span className="text-slate-400">┄ Dernière observation</span></p></div>
      <div className="rounded-xl bg-[#091018] p-4 text-sm"><h3 className="font-medium">{result.selected}</h3><p className="mt-2 text-slate-400">MAE test : {f(result.mae,2)} · repère : {f(result.baselineMae,2)} ({active.unit}).</p><p className="mt-2 text-slate-400">Sélection sur {result.selectionCount} prévisions jusqu’à {result.selectionEnd}. Réajustement à chaque origine, sans utiliser la valeur future à prédire.</p><div className="mt-3 space-y-1">{result.scores.map(s=><div key={s.model} className="flex justify-between gap-2 text-xs"><span>{s.model}</span><span>MAE sélection {f(s.mae,2)}</span></div>)}</div><p className="mt-3 text-xs text-amber-200">{result.origin < new Date().toISOString().slice(0,7) ? `Origine ${result.origin} : ces projections partent de la dernière donnée disponible, pas de la date du jour.` : `Origine ${result.origin}.`} Aucun taux de chômage ou PIB n’est déduit mécaniquement de ces séries.</p></div></div>
      <details className="text-xs text-slate-400"><summary className="cursor-pointer text-teal-300">Sources et protocole reproductible</summary><p className="mt-2 leading-relaxed">{active.source}. {result.n} mois consécutifs. Données reçues du backend économie, calcul déterministe dans cette vue. Trois modèles : persistance, même mois N−1, pente des six derniers mois amortie à 0,8. Sélection par MAE avant les 12 dates de test; aucune sélection sur le test. Bande = quantile corrigé à 80 % des erreurs absolues de sélection; sa couverture est mesurée séparément. Les origines glissantes se chevauchent et ne constituent pas 12 essais indépendants. Les données sont les versions disponibles aujourd’hui : ce test n’évalue pas les révisions ni les délais historiques de publication. Une rupture mensuelle réduit la série à son dernier segment continu.</p></details>
    </>}
  </section>;
}
