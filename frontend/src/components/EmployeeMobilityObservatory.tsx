import React from 'react';
import { useEconomyPageData } from '../data/EconomyPageDataContext';
import { formatIntegerFr, formatNumberFr, formatPercentFr } from '../utils/formatters';

interface Props {
  selectedProvince: string;
  onSelectProvince: (name: string) => void;
  selectedShift: '06:00' | '14:00' | '22:00';
  onSelectShift: (value: '06:00' | '14:00' | '22:00') => void;
  shiftSharePct: number;
  onShiftShareChange: (value: number) => void;
  fuelShockPct: 0 | 10 | 20;
  onFuelShockChange: (value: 0 | 10 | 20) => void;
  flowLimit: 10 | 20 | 40;
  onFlowLimitChange: (value: 10 | 20 | 40) => void;
  showCommuneOrigins: boolean;
  onToggleOrigins: () => void;
  showFuelStations: boolean;
  onToggleStations: () => void;
}

const statusStyle = {
  official: 'border-[#5EEAD4]/30 bg-[#0F5C5E]/15 text-[#5EEAD4]',
  calculated: 'border-[#FBBF24]/30 bg-[#78350F]/15 text-[#FBBF24]',
  estimate: 'border-[#93C5FD]/30 bg-[#1E3A8A]/15 text-[#93C5FD]',
  simulation: 'border-[#FB923C]/30 bg-[#7C2D12]/15 text-[#FDBA74]',
};

export const EmployeeMobilityObservatory: React.FC<Props> = (props) => {
  const { data: pageData } = useEconomyPageData();
  const mobility = pageData.employeeFlows;
  const mobilityCost = pageData.mobilityCostIndex;
  const { observed, model } = mobility;
  const origin = mobility.originByProvince.find((row) => row.province === props.selectedProvince);
  const workplace = mobility.workplaces.find((row) => row.province === props.selectedProvince);
  const mode = origin?.modeSharesPct ?? observed.modeSharesPct;
  const shiftJobs = Math.round(observed.ceeIndustrialJobs * props.shiftSharePct / 100);
  const fuel = observed.dieselRetailSnapshot;
  const shockCostMin = observed.modeledCarLitresDay * fuel.min * props.fuelShockPct / 100;
  const shockCostMax = observed.modeledCarLitresDay * fuel.max * props.fuelShockPct / 100;
  const originRank = [...mobility.originByProvince].sort((a, b) => b.employedResidents - a.employedResidents);
  const jobsRank = [...mobility.workplaces].sort((a, b) => b.permanentJobs - a.permanentJobs);
  const matrix = mobility.gravityMatrix;
  const jobRetentionByProvince = mobility.workplaces.map(({ province }) => {
    const originFlows = matrix.filter((row) => row.originProvince === province);
    const modeledWorkers = originFlows.reduce((sum, row) => sum + row.workers, 0);
    const localWorkers = originFlows
      .filter((row) => row.destinationProvince === province)
      .reduce((sum, row) => sum + row.workers, 0);
    return {
      province,
      modeledWorkers,
      localWorkers,
      retentionPct: modeledWorkers ? localWorkers / modeledWorkers * 100 : 0,
    };
  }).sort((a, b) => b.retentionPct - a.retentionPct);
  const selectedJobRetention = jobRetentionByProvince.find((row) => row.province === props.selectedProvince);
  const matrixMax = Math.max(...matrix.map((row) => row.workers));
  const topCorridors = mobility.gravityFlows.slice(0, 10);
  const topCommunes = [...mobility.communes].sort((a, b) => b.employedResidents - a.employedResidents).slice(0, 10);
  const provinceCost = mobilityCost.provinces.find((row) => row.province === props.selectedProvince);
  const costSeries = mobilityCost.series.slice(-36);
  const costValues = costSeries.map((row) => row.index);
  const costMin = Math.min(...costValues);
  const costMax = Math.max(...costValues);
  const costSpan = Math.max(1, costMax - costMin);
  const costPoints = costSeries.map((row, index) => {
    const x = costSeries.length < 2 ? 0 : index * 800 / (costSeries.length - 1);
    const y = 174 - ((row.index - costMin) / costSpan) * 150;
    return `${x},${y}`;
  }).join(' ');
  const extraCost = mobilityCost.latest.estimatedFuelCostDhPerWorkdayAtRetailSnapshot.map((value) => value * props.fuelShockPct / 100);
  const modePairs = [
    ['Voiture privée', 'Voiture privée'], ['Transport employeur', 'Transport employeur'],
    ['Bus', 'Bus'], ['Taxi', 'Taxi'], ['À pied', 'À pied'],
  ] as const;

  return (
    <section className="max-w-none w-full px-4 sm:px-6 xl:px-8 pb-8 space-y-5" aria-label="Observatoire flux d'employés et mobilité">
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-white/10 pb-3">
        <div>
          <div className="text-[10px] uppercase tracking-[0.16em] text-[#5EEAD4]">Observatoire mobilité · RGPH 2024 / CEE 2023–2024</div>
          <h2 className="mt-1 font-serif text-xl text-[#F2F0EA]">Origines résidentielles, emplois et pression de déplacement</h2>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-[9px]">
          <Status color="official">Observations officielles</Status><Status color="calculated">Calculs dérivés</Status><Status color="estimate">Estimations</Status><Status color="simulation">Scénarios</Status>
        </div>
      </div>

      <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-3">
        <Metric label="Actifs occupés résidents" value={formatIntegerFr(observed.rgphEmployedResidents)} note="RGPH · TTA · commune d’habitation" status="officiel" />
        <Metric label="Emplois permanents CEE" value={formatIntegerFr(observed.ceePermanentJobs)} note="CEE · établissements recensés" status="officiel" />
        <Metric label="Matrice domicile–travail" value={`${formatIntegerFr(matrix.length)} cellules`} note="modèle gravitaire · origine × destination" status="estimation" />
        <Metric label="Distance aller estimée" value={`${formatNumberFr(observed.modeledAvgDistanceKm, 1)} km`} note="distance géodésique, pas temps routier" status="estimation" />
      </div>

      <div className="rounded-xl border border-white/10 bg-[#0D151D] p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div><h3 className="font-medium text-[#F2F0EA]">Scénarios et couches de mobilité</h3><p className="mt-1 text-[10px] text-[#8290A0]">Les réglages changent la simulation affichée; ils ne représentent pas des horaires observés.</p></div>
          <div className="flex flex-wrap items-center gap-1.5">
            {(['06:00', '14:00', '22:00'] as const).map((shift) => <button key={shift} type="button" onClick={() => props.onSelectShift(shift)} aria-pressed={props.selectedShift === shift} className={`rounded border px-2.5 py-1.5 font-mono text-[10px] ${props.selectedShift === shift ? 'border-[#5EEAD4] bg-[#0F5C5E] text-white' : 'border-white/10 bg-white/5 text-[#CBD5E1]'}`}>{shift}</button>)}
            <span className="mx-1 text-[#475569]">/</span>
            {([0, 10, 20] as const).map((shock) => <button key={shock} type="button" onClick={() => props.onFuelShockChange(shock)} aria-pressed={props.fuelShockPct === shock} className={`rounded border px-2.5 py-1.5 text-[10px] ${props.fuelShockPct === shock ? 'border-[#FB923C] bg-[#7C2D12] text-white' : 'border-white/10 bg-white/5 text-[#CBD5E1]'}`}>Diesel +{shock}%</button>)}
          </div>
        </div>
        <p role="status" aria-live="polite" className="rounded-lg border border-[#FB923C]/20 bg-[#7C2D12]/10 px-3 py-2 text-[11px] text-[#FDBA74]">
          Scénario actif : diesel +{props.fuelShockPct}% · surcoût estimé du carburant des trajets modélisés : +{formatIntegerFr(Math.round(shockCostMin))} à +{formatIntegerFr(Math.round(shockCostMax))} DH/jour.
          {props.fuelShockPct === 0 ? ' À 0 %, le coût supplémentaire est nul.' : ' Il s’agit d’une simulation appliquée au prix de détail indicatif, pas de ventes locales observées.'}
        </p>
        <div className="grid xl:grid-cols-[minmax(300px,0.8fr)_minmax(600px,1.5fr)] gap-4 items-center rounded-lg border border-white/5 bg-[#091018] p-3">
          <div>
            <div className="flex justify-between gap-2 text-[10px]"><label htmlFor="mobility-shift-share" className="text-[#CBD5E1]">Part des emplois industriels pour le poste {props.selectedShift}</label><span className="font-mono text-[#FBBF24]">{props.shiftSharePct}% · ≈ {formatIntegerFr(shiftJobs)} personnes</span></div>
            <input id="mobility-shift-share" type="range" min={0} max={100} value={props.shiftSharePct} onChange={(e) => props.onShiftShareChange(Number(e.target.value))} className="mt-2 w-full accent-[#FBBF24]" />
          </div>
          <div className="flex flex-wrap items-center gap-2 xl:justify-end text-[9px]">
            <span className="text-[#94A3B8]">Flux affichés</span>{([10, 20, 40] as const).map((n) => <button key={n} type="button" onClick={() => props.onFlowLimitChange(n)} aria-pressed={props.flowLimit === n} className={`rounded border px-2 py-1 ${props.flowLimit === n ? 'border-[#5EEAD4] bg-[#0F5C5E] text-white' : 'border-white/10 text-[#CBD5E1]'}`}>{n}</button>)}
            <button type="button" onClick={props.onToggleOrigins} aria-pressed={props.showCommuneOrigins} className="rounded border border-white/10 px-2 py-1 text-[#CBD5E1]">Origines {props.showCommuneOrigins ? 'visibles' : 'masquées'}</button>
            <button type="button" onClick={props.onToggleStations} aria-pressed={props.showFuelStations} className="rounded border border-white/10 px-2 py-1 text-[#CBD5E1]">Stations {props.showFuelStations ? 'visibles' : 'masquées'}</button>
          </div>
        </div>
      </div>

      <div className="grid xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-4">
        <div className="rounded-xl border border-white/10 bg-[#0D151D] p-4 sm:p-5">
          <div className="flex justify-between gap-3 items-start"><div><div className="text-[10px] uppercase tracking-wide text-[#5EEAD4]">Profil territorial sélectionné</div><h3 className="mt-1 font-serif text-lg text-[#F2F0EA]">{props.selectedProvince}</h3></div><span className="text-[9px] text-[#94A3B8]">HCP · RGPH 2024</span></div>
          <div className="grid grid-cols-2 gap-3 mt-3">
            <div className="rounded-lg bg-[#091018] p-3"><div className="text-[9px] text-[#8290A0]">Actifs occupés résidents</div><div className="mt-1 font-mono text-lg text-[#5EEAD4]">{formatIntegerFr(origin?.employedResidents ?? 0)}</div><div className="text-[9px] text-[#687587]">domicile, pas emploi local</div></div>
            <div className="rounded-lg bg-[#091018] p-3"><div className="text-[9px] text-[#8290A0]">Emplois permanents CEE</div><div className="mt-1 font-mono text-lg text-[#FBBF24]">{formatIntegerFr(workplace?.permanentJobs ?? 0)}</div><div className="text-[9px] text-[#687587]">établissements, lieu d’emploi provincial</div></div>
          </div>
          <div className="mt-4 space-y-2">
            {modePairs.map(([modeKey, label]) => <div key={modeKey} className="grid grid-cols-[150px_1fr_48px] items-center gap-2 text-[10px]"><span className="text-[#AEB9C6]">{label}</span><div className="h-1.5 bg-white/5 rounded overflow-hidden"><div className="h-full rounded bg-[#2DD4BF]" style={{ width: `${Math.min(100, mode[modeKey])}%` }} /></div><span className="text-right font-mono text-[#D5DDE5]">{formatNumberFr(mode[modeKey], 1)}%</span></div>)}
          </div>
          <p className="mt-3 text-[9px] text-[#738092]">Parts modales observées par commune au RGPH, agrégées en pondérant par les actifs occupés résidents.</p>
        </div>

        <div className="rounded-xl border border-white/10 bg-[#0D151D] p-4 sm:p-5">
          <div className="flex flex-wrap justify-between gap-2"><div><div className="text-[10px] uppercase tracking-wide text-[#FBBF24]">Diagnostic automatique</div><h3 className="mt-1 font-serif text-lg text-[#F2F0EA]">Origines résidentielles et pôles d’emploi</h3></div><span className="text-[9px] text-[#8290A0]">observé ≠ modélisé</span></div>
          <p className="mt-3 text-xs leading-relaxed text-[#CBD5E1]">Les origines résidentielles se concentrent surtout à <strong>{originRank[0]?.province}</strong> ({formatIntegerFr(originRank[0]?.employedResidents ?? 0)} actifs occupés recensés). Le plus grand pôle d’emplois CEE est <strong>{jobsRank[0]?.province}</strong> ({formatIntegerFr(jobsRank[0]?.permanentJobs ?? 0)} emplois permanents). Ces deux totaux ont des univers différents et ne sont pas soustraits. Les liens affichés répartissent les actifs sur les destinations provinciales par un modèle gravitaire; ils ne révèlent pas les trajets individuels.</p>
          <div className="mt-3 rounded-lg border border-white/5 bg-[#091018] p-3">
            <div className="flex items-center justify-between gap-2 text-[10px]"><span className="text-[#CBD5E1]">Cluster spatial des actifs résidents (commune)</span><span className="font-mono text-[#5EEAD4]">Moran I = {formatNumberFr(mobility.spatialDiagnostics.globalMoranI, 3)}</span></div>
            <div className="mt-1 text-[9px] text-[#8793A2]">{mobility.spatialDiagnostics.communesWithNeighbors} communes · p unilatérale par permutation = {formatNumberFr(mobility.spatialDiagnostics.globalPUpperTail, 3)} · clusters locaux significatifs après correction FDR : {mobility.spatialDiagnostics.significantLocalClusters}. Ce résultat porte sur la densité des résidents actifs, pas les lieux de travail.</div>
          </div>
          <div className="mt-3 text-[10px] text-[#D1D9E2]">Implication de suivi : prioriser la collecte d’horaires d’équipes, de points de prise en charge et de traces navettes dans les axes reliant les principales communes résidentielles aux zones d’emploi; la carte actuelle sert à cibler cette collecte, pas à déclarer des embouteillages.</div>
        </div>
      </div>

      <section className="rounded-xl border border-white/10 bg-[#0D151D] p-4 sm:p-5" aria-labelledby="job-retention-heading">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="text-[10px] uppercase tracking-wide text-[#FBBF24]">Lecture territoriale dérivée</div>
            <h3 id="job-retention-heading" className="mt-1 font-serif text-lg text-[#F2F0EA]">Part des flux d’emploi qui restent dans leur province</h3>
            <p className="mt-1 max-w-4xl text-[10px] leading-relaxed text-[#AAB6C4]">Pour chaque province d’origine : emplois affectés à la même province ÷ total des emplois affectés à ses actifs dans la matrice gravitaire. Cet indicateur décrit la dépendance spatiale du modèle; ce n’est pas un taux observé de navetteurs.</p>
          </div>
          <div className="rounded-lg border border-[#5EEAD4]/20 bg-[#0F5C5E]/10 px-3 py-2 text-right">
            <div className="text-[9px] text-[#AAB6C4]">{props.selectedProvince} · estimation</div>
            <div className="mt-0.5 font-mono text-xl text-[#5EEAD4]">{formatNumberFr(selectedJobRetention?.retentionPct ?? 0, 1)} %</div>
            <div className="text-[9px] text-[#8290A0]">{formatIntegerFr(selectedJobRetention?.localWorkers ?? 0)} / {formatIntegerFr(selectedJobRetention?.modeledWorkers ?? 0)} flux affectés</div>
          </div>
        </div>
        <div className="mt-4 grid gap-x-5 gap-y-2 md:grid-cols-2">
          {jobRetentionByProvince.map((row) => (
            <button key={row.province} type="button" onClick={() => props.onSelectProvince(row.province)} aria-pressed={props.selectedProvince === row.province} className="grid grid-cols-[minmax(110px,1fr)_2fr_52px] items-center gap-2 rounded px-1 py-1 text-left hover:bg-white/5">
              <span className={`truncate text-[10px] ${props.selectedProvince === row.province ? 'text-[#5EEAD4]' : 'text-[#CBD5E1]'}`}>{row.province}</span>
              <span className="h-2 overflow-hidden rounded bg-white/10"><span className="block h-full rounded bg-[#2DD4BF]" style={{ width: `${Math.max(0, Math.min(100, row.retentionPct))}%` }} /></span>
              <span className="text-right font-mono text-[10px] text-[#CBD5E1]">{formatNumberFr(row.retentionPct, 1)}%</span>
            </button>
          ))}
        </div>
        <p className="mt-3 text-[9px] text-[#8290A0]">Source : matrice domicile–travail gravitaire équilibrée à partir des actifs RGPH et des emplois CEE. Cliquez une province pour synchroniser le profil territorial. Les valeurs héritent des hypothèses et limites de ce modèle.</p>
      </section>

      <div className="grid 2xl:grid-cols-[minmax(700px,1.5fr)_minmax(420px,1fr)] gap-4">
        <div className="rounded-xl border border-white/10 bg-[#0D151D] p-4 sm:p-5">
          <div className="flex flex-wrap justify-between gap-3"><div><h3 className="font-medium text-[#F2F0EA]">Matrice origine–destination provinciale</h3><p className="mt-1 text-[9px] text-[#8290A0]">Flux formels simulés · cellules sombres = valeurs plus faibles</p></div><Status color="estimate">Modèle gravitaire équilibré</Status></div>
          <div className="mt-3 overflow-x-auto"><table className="min-w-[850px] w-full text-[9px] border-separate border-spacing-1"><thead><tr><th className="p-2 text-left text-[#7C8998]">Origine ↓ / destination →</th>{mobility.workplaces.map((w) => <th key={w.province} className="p-2 text-center font-medium text-[#CBD5E1]">{shortName(w.province)}</th>)}</tr></thead><tbody>{mobility.workplaces.map((originRow) => <tr key={originRow.province}><th className="text-left p-2 font-medium text-[#CBD5E1]">{shortName(originRow.province)}</th>{mobility.workplaces.map((dest) => {
            const value = matrix.find((cell) => cell.originProvince === originRow.province && cell.destinationProvince === dest.province)?.workers ?? 0;
            const intensity = Math.sqrt(value / Math.max(1, matrixMax));
            return <td key={dest.province} title={`${originRow.province} → ${dest.province} · ${formatIntegerFr(value)} flux estimés`} className="p-2 text-center font-mono text-[#E2E8F0]" style={{ backgroundColor: `rgba(45,212,191,${0.04 + intensity * 0.42})` }}>{formatIntegerFr(value)}</td>;
          })}</tr>)}</tbody></table></div>
          <p className="mt-3 text-[9px] text-[#738092]">Les marges provinciales de destination sont calées sur les emplois permanents CEE; les origines sont réparties proportionnellement aux actifs RGPH. Référence de distance : centroïdes et distances en ligne droite; les flux ne sont pas observés.</p>
        </div>
        <div className="rounded-xl border border-white/10 bg-[#0D151D] p-4 sm:p-5">
          <h3 className="font-medium text-[#F2F0EA]">Corridors gravitaires les plus importants</h3>
          <div className="mt-3 space-y-1.5">{topCorridors.map((flow, i) => <div key={`${flow.origin}-${flow.destination}`} className="grid grid-cols-[22px_1fr_74px_58px] items-center gap-2 border-b border-white/5 py-1.5 text-[9px]"><span className="text-[#708092]">{i + 1}</span><span className="text-[#CBD5E1] truncate">{flow.origin} → {flow.destination}</span><span className="text-right font-mono text-[#FBBF24]">≈ {formatIntegerFr(flow.workers)}</span><span className="text-right font-mono text-[#94A3B8]">{formatNumberFr(flow.distanceKm, 0)} km</span></div>)}</div>
          <p className="mt-2 text-[9px] text-[#738092]">Les traits restent affichés sur la carte; la distance indiquée est une ligne droite entre centroïdes, pas une distance routière.</p>
        </div>
      </div>

      <div className="grid xl:grid-cols-3 gap-4">
        <div className="rounded-xl border border-white/10 bg-[#0D151D] p-4">
          <h3 className="text-xs font-medium text-[#F2F0EA]">Trafic instrumenté CNER · RN2, 2024</h3>
          <div className="mt-1 text-[9px] text-[#8290A0]">Moyenne journalière par jour de semaine aux postes couverts</div>
          <div className="mt-3 flex items-end gap-2 h-16">{Object.entries(observed.cnerWeekdayProfile).map(([day, value]) => <div key={day} className="flex-1 flex flex-col items-center gap-1" title={`${day}: ${formatIntegerFr(value)} véhicules/jour`}><div className="w-full max-w-8 rounded-t bg-[#38BDF8]/75" style={{ height: `${Math.max(5, 48 * value / Math.max(...Object.values(observed.cnerWeekdayProfile)))}px` }} /><span className="text-[8px] text-[#8290A0]">{day.slice(0,2)}</span></div>)}</div>
          <p className="mt-2 text-[9px] text-[#738092]">Profil annuel à postes fixes; pas une vitesse ou mesure temps réel pour l’ensemble du réseau.</p>
        </div>
        <div className="rounded-xl border border-white/10 bg-[#0D151D] p-4">
          <h3 className="text-xs font-medium text-[#F2F0EA]">Pression carburant · scénario aller-retour</h3>
          <div className="mt-2 font-mono text-lg text-[#FBBF24]">≈ {formatIntegerFr(observed.modeledCarVehicleKmDay)} véhicules-km/j</div>
          <div className="text-[10px] text-[#CBD5E1]">≈ {formatIntegerFr(observed.modeledCarLitresDay)} L/j · scénario diesel {props.fuelShockPct}% : +{formatIntegerFr(shockCostMin)}–{formatIntegerFr(shockCostMax)} DH/j</div>
          <p className="mt-2 text-[9px] text-[#738092]">7 L/100 km, 1,3 personne/voiture, toutes voitures supposées diesel, prix Sadiqi national. Simulation de coût, pas ventes ni demande mesurées.</p>
        </div>
        <div className="rounded-xl border border-white/10 bg-[#0D151D] p-4">
          <h3 className="text-xs font-medium text-[#F2F0EA]">Sources complémentaires</h3>
          <div className="mt-2 space-y-1.5 text-[9px] text-[#A4AFBC]"><div>Stations : {formatIntegerFr(observed.osmFuelStations)} points OSM · localisation, pas fréquentation.</div><div>Accidents CNER 2024 : {formatIntegerFr(observed.roadAccidents2024)} · {formatIntegerFr(observed.roadDeaths2024)} décès.</div><div>VIIRS : {observed.viirsLatest.date} · radiance régionale QA0 {formatNumberFr(observed.viirsLatest.value, 2)}.</div><div>NO₂ Sentinel‑5P : {observed.no2Latest.date} · signal de qualité atmosphérique, pas compteur d’activité direct.</div><div>Google Trends : {observed.googleTrendsOffer.legacyRegion}, périmètre hérité incomplet; indicateur relatif avec zéros/suppression.</div></div>
        </div>
      </div>

      <div className="grid xl:grid-cols-[minmax(0,1.6fr)_minmax(280px,0.8fr)] gap-4">
        <div className="rounded-xl border border-white/10 bg-[#0D151D] p-4 sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="font-medium text-[#F2F0EA]">Indice dynamique du coût carburant des navettes</h3>
              <p className="mt-1 text-[9px] text-[#8290A0]">IPC carburants HCP appliqué aux flux formels domicile-travail simulés · janvier 2017 = 100</p>
            </div>
            <Status color="estimate">Calcul dérivé + simulation</Status>
          </div>
          <svg className="mt-4 h-44 w-full overflow-visible" viewBox="0 0 800 200" preserveAspectRatio="none" role="img" aria-label="Évolution mensuelle de l’indice estimé du coût carburant des navettes">
            <line x1="0" y1="174" x2="800" y2="174" stroke="#334155" strokeWidth="1" />
            <line x1="0" y1="24" x2="800" y2="24" stroke="#1E293B" strokeWidth="1" />
            <polyline points={costPoints} fill="none" stroke="#5EEAD4" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
          </svg>
          <div className="flex justify-between text-[9px] text-[#8290A0]"><span>{costSeries[0]?.month}</span><span>Échelle {formatNumberFr(costMin, 0)}–{formatNumberFr(costMax, 0)}</span><span>{costSeries[costSeries.length - 1]?.month}</span></div>
          <p className="mt-3 text-[9px] leading-relaxed text-[#738092]">Prix observés : HCP BDS, trois villes jusqu’à {mobilityCost.latest.cpiObservationThrough}. Pour les autres provinces, le prix est approché par la moyenne non pondérée de ces villes. Le tracé est un indice de pression de coût, pas un IPC régional officiel.</p>
        </div>
        <div className="rounded-xl border border-white/10 bg-[#0D151D] p-4 sm:p-5">
          <div className="text-[9px] uppercase tracking-wide text-[#8290A0]">TTA · {mobilityCost.latest.month}</div>
          <div className="mt-1 font-mono text-3xl text-[#5EEAD4]">{formatNumberFr(mobilityCost.latest.index, 1)}</div>
          <div className="text-[10px] text-[#CBD5E1]">Indice coût carburant · janvier 2017 = 100</div>
          <div className="mt-4 border-t border-white/10 pt-3">
            <div className="text-[9px] text-[#8290A0]">{props.selectedProvince} · proxy de prix</div>
            <div className="mt-1 font-mono text-xl text-[#F2F0EA]">{formatNumberFr(provinceCost?.costIndexBaseJan2017 ?? mobilityCost.latest.index, 1)}</div>
          </div>
          <div className="mt-3 rounded-lg border border-white/5 bg-[#091018] p-3">
            <div className="text-[9px] text-[#A4AFBC]">Surcoût simulé · diesel +{props.fuelShockPct}%</div>
            <div className="mt-1 font-mono text-sm text-[#FDBA74">+{formatIntegerFr(extraCost[0])}–{formatIntegerFr(extraCost[1])} DH / jour ouvré</div>
            <div className="mt-1 text-[8px] text-[#738092]">Prix de détail de référence : {mobilityCost.latest.retailPriceReferenceDate}. Volume fixe, aucune réaction des trajets simulée.</div>
          </div>
          <p className="mt-3 text-[9px] leading-relaxed text-[#738092]">Navetteurs formels estimés en voiture : {formatIntegerFr(mobilityCost.latest.estimatedPrivateCarCommuters)}. La carte utilise les parts modales RGPH et les distances géodésiques du modèle gravitaire.</p>
        </div>
      </div>

      <div className="rounded-xl border border-white/10 bg-[#0D151D] p-4 sm:p-5">
        <div className="flex flex-wrap justify-between gap-2"><h3 className="font-medium text-[#F2F0EA]">Répartition des actifs occupés résidents · 10 principales communes</h3><Status color="official">HCP RGPH 2024 · résidence</Status></div>
        <div className="mt-3 grid sm:grid-cols-2 lg:grid-cols-5 gap-3">{topCommunes.map((commune, index) => <button type="button" key={commune.code} onClick={() => props.onSelectProvince(commune.province)} className="text-left rounded-lg border border-white/5 bg-[#091018] p-3 hover:border-[#5EEAD4]/30"><div className="flex justify-between text-[9px] text-[#8290A0]"><span>{index + 1}. {commune.province}</span><span>{formatNumberFr(commune.residentWorkerDensityPerKm2, 0)}/km²</span></div><div className="mt-1 text-[10px] text-[#CBD5E1] truncate">{commune.name}</div><div className="mt-1 font-mono text-sm text-[#5EEAD4]">{formatIntegerFr(commune.employedResidents)}</div></button>)}</div>
      </div>

      <div className="rounded-xl border border-white/10 bg-[#0D151D] p-4 sm:p-5">
        <h3 className="font-medium text-[#F2F0EA]">Dictionnaire des indicateurs, méthodes et limites</h3>
        <div className="mt-3 grid md:grid-cols-2 xl:grid-cols-3 gap-2.5">
          <Evidence title="Actifs occupés résidents" status="Observation officielle HCP" source="RGPH 2024 · commune" method="Compte HCP des personnes actives occupées de 15 ans et plus selon le domicile." interpretation="Ne localise pas leur lieu de travail." reliability="Élevée pour le recensement; une unité d’écart entre somme communale et total régional." />
          <Evidence title="Emplois permanents CEE" status="Observation officielle HCP" source="CEE 2023–2024 · province" method="Effectifs permanents déclarés par les établissements couverts." interpretation="Univers distinct des actifs résidents RGPH; n’inclut pas nécessairement l’informel." reliability="Élevée dans le champ publié; non comparable par soustraction directe au RGPH." />
          <Evidence title="Flux origine–destination" status="Estimation gravitaire" source="RGPH + CEE + WorldPop 100 m" method="Équilibrage itératif des marges; attraction par emplois et décroissance distance^-1,35 entre centroïdes." interpretation="Une carte de scénarios d’allocation, pas une enquête de déplacements." reliability="Faible à moyenne sans matrice OD observée ni horaires d’entreprise." />
          <Evidence title="Modes de transport" status="Observation officielle HCP" source="RGPH 2024 · mode déclaré, commune" method="Parts modales pondérées par le nombre d’actifs occupés résidents." interpretation="Décrit les déclarations au recensement, sans charge de trafic par route." reliability="Élevée pour les valeurs publiées; les catégories ne mesurent ni distance ni fréquence." />
          <Evidence title="Pression routière" status="Référence annuelle" source="CNER · 41 tronçons/postes · 2024" method="TMJA et profils hebdomadaires des postes routiers disponibles." interpretation="Échantillon annuel de routes; non géocodé à chaque commune dans l’interface." reliability="Moyenne pour les points couverts, faible pour une extrapolation réseau/région." />
          <Evidence title="Carburant / choc prix" status="Simulation" source="HCP IPC mensuel + prix Sadiqi national" method="Véhicules-km gravitaires aller-retour × 7 L/100 km ÷ occupation 1,3; variation du prix diesel national." interpretation="Stress-test de coût de navettage; pas d’inflation générale ni ventes de stations." reliability="Faible; dépend de l’OD, du carburant réellement utilisé et des hypothèses techniques." />
        </div>
        <p className="mt-3 text-[9px] text-[#718093]">Autocorrélation et clusters sont calculés uniquement sur la densité de résidents actifs par commune (géométrie RGPH/OSM), jamais sur les emplois de site. Pas de hotspot local significatif après FDR dans le test courant. Le diagnostic ne suggère pas de causalité.</p>
      </div>
    </section>
  );
};

const Metric: React.FC<{ label: string; value: string; note: string; status: 'officiel' | 'estimation' }> = ({ label, value, note, status }) => <div className="rounded-xl border border-white/10 bg-[#0D151D] px-4 py-3"><div className="flex justify-between gap-2 text-[9px] uppercase tracking-wide text-[#8290A0]"><span>{label}</span><span className={status === 'officiel' ? 'text-[#5EEAD4]' : 'text-[#93C5FD]'}>{status}</span></div><div className="mt-1 font-mono text-xl text-[#F2F0EA] tabular-nums">{value}</div><div className="mt-1 text-[9px] text-[#6F7C8C]">{note}</div></div>;
const Status: React.FC<{ children: React.ReactNode; color: keyof typeof statusStyle }> = ({ children, color }) => <span className={`inline-flex rounded border px-2 py-1 text-[9px] ${statusStyle[color]}`}>{children}</span>;
const Evidence: React.FC<{ title: string; status: string; source: string; method: string; interpretation: string; reliability: string }> = ({ title, status, source, method, interpretation, reliability }) => <article className="rounded-lg border border-white/5 bg-[#091018] p-3"><div className="flex flex-wrap justify-between gap-1"><h4 className="text-[10px] font-medium text-[#E2E8F0]">{title}</h4><span className="text-[8px] text-[#5EEAD4]">{status}</span></div><p className="mt-2 text-[9px] text-[#A4AFBC]">{interpretation}</p><p className="mt-1 text-[8px] leading-relaxed text-[#738092]">Source/date : {source}. Méthode : {method} Fiabilité : {reliability}</p></article>;
const shortName = (name: string) => name.replace('Tanger-Assilah', 'Tanger').replace('Chefchaouen', 'Chefch.').replace('M’diq-Fnideq', 'M’diq-Fnideq').replace('Al Hoceima', 'Al Hoceima');
