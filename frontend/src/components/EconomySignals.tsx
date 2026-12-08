import { useMemo, useState } from 'react';
import { useEconomyPageData } from '../data/EconomyPageDataContext';
import { formatMonthFr, formatNumberFr, formatPercentFr } from '../utils/formatters';
import { EconomicRegimes } from './EconomicRegimes';

const card = 'rounded-xl border border-white/10 bg-[#0D151D] p-4 text-[#E2E8F0]';
export function EconomySignals() {
  const { data: pageData } = useEconomyPageData();
  const data = pageData.economyResults;
  const commodities = data.commodities;
  const [shockPct, setShockPct] = useState(10);
  const latestIpcMonth = data.fuelCpi.latestMonth;
  const generation = data.ieaNationalEnergy.filter((x) => x.indicator === 'Electricity generation');
  const totalGeneration = data.ieaNationalEnergy.find((x) => x.indicator === 'Total electricity production')?.value ?? 0;
  const selectedFuelCity = data.fuelCpi.cities.find((x) => x.city === 'Tanger') ?? data.fuelCpi.cities[0];
  const shockCases = useMemo(() => commodities.map((item) => ({
    ...item,
    shocked: item.value * (1 + shockPct / 100),
  })), [shockPct]);

  return (
    <section className="space-y-8" aria-label="Signaux économiques, carburants et spatial">
      <section aria-labelledby="fuel-cpi-heading" className="space-y-3">
        <div>
          <h2 id="fuel-cpi-heading" className="font-serif text-2xl font-medium">Carburants · IPC HCP (0722)</h2>
          <p className="text-sm text-[#AAB6C4]">Indice officiel par ville, base 2017 = 100 · dernière période disponible : {formatMonthFr(latestIpcMonth)}.</p>
        </div>
        <div className="grid gap-3 md:grid-cols-3">
          {data.fuelCpi.cities.map((city) => {
            const latest = city.latest;
            return <article key={city.city} className={card}>
              <h3 className="text-sm font-medium text-[#AAB6C4]">{city.city}</h3>
              <p className="my-1 text-2xl font-semibold tabular-nums text-[#5EEAD4]">{formatNumberFr(latest.value, 1)}</p>
              <p className="text-xs text-[#AAB6C4]">{formatMonthFr(latest.month)} · variation annuelle {city.annualChangePct === null ? 'n.d.' : formatPercentFr(city.annualChangePct, 1)}</p>
              <div className="mt-3 flex h-12 items-end gap-1" aria-label={`Historique récent IPC carburants ${city.city}`}>
                {city.series.slice(-12).map((point) => {
                  const values = city.series.slice(-12).map((x) => x.value);
                  const min = Math.min(...values); const max = Math.max(...values);
                  const height = max === min ? 50 : 20 + ((point.value - min) / (max - min)) * 80;
                  return <span key={point.month} title={`${formatMonthFr(point.month)} : ${formatNumberFr(point.value, 1)}`} className="min-w-1 flex-1 rounded-t bg-[#0F5C5E]/70" style={{ height: `${height}%` }} />;
                })}
              </div>
            </article>;
          })}
        </div>
        <p className="text-xs text-[#AAB6C4]">HCP I4166, catégorie « carburants et lubrifiants pour véhicules de tourisme ». Le fichier s’arrête à août 2026 : aucun nowcast postérieur n’est affiché. {selectedFuelCity?.series.length ?? 0} observations mensuelles disponibles dans la fenêtre Tanger.</p>
        <p className="text-xs"><a className="text-[#5EEAD4] underline underline-offset-2" href={data.fuelCpi.sourceUrl} target="_blank" rel="noreferrer">Jeu de données officiel HCP · BDS I4166</a></p>
      </section>

      <section aria-labelledby="spatial-heading" className="space-y-3">
        <div>
          <h2 id="spatial-heading" className="font-serif text-2xl font-medium">Activité spatiale · lumières nocturnes</h2>
          <p className="text-sm text-[#AAB6C4]">NASA Black Marble · {data.spatial.date} · moyenne radiance des pixels QA0 par province.</p>
        </div>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {[...data.spatial.provinces].sort((a, b) => b.relativeIndex - a.relativeIndex).map((province) => (
            <article key={province.province} className={card + ' p-3'}>
              <div className="flex justify-between gap-3 text-sm"><h3 className="font-medium">{province.province}</h3><span className="tabular-nums text-[#5EEAD4]">{formatNumberFr(province.relativeIndex, 0)}</span></div>
              <div className="mt-2 h-2 rounded bg-white/10"><div className="h-full rounded bg-[#0F5C5E]" style={{ width: `${province.relativeIndex}%` }} /></div>
              <p className="mt-1 text-xs text-[#AAB6C4]">{formatNumberFr(province.radiance, 2)} nW/cm²/sr · couverture QA0 {formatNumberFr(province.qa0CoveragePct, 0)} %</p>
            </article>
          ))}
        </div>
        <p className="text-xs text-[#AAB6C4]">{data.spatial.caveat} Les fortes différences de couverture imposent la prudence pour les rangs des zones côtières.</p>
      </section>

      <EconomicRegimes />

      <section aria-labelledby="shock-heading" className="space-y-3">
        <div>
          <h2 id="shock-heading" className="font-serif text-2xl font-medium">Chocs mondiaux · scénario de sensibilité</h2>
          <p className="text-sm text-[#AAB6C4]">Appliquez un choc uniforme aux derniers cours observés. La simulation ne convertit pas le choc en inflation ou PIB TTA.</p>
        </div>
        <div className={card}>
          <label className="flex flex-wrap items-center gap-3 text-sm">Choc appliqué aux cours suivis
            <input type="range" min={-30} max={50} step={1} value={shockPct} onChange={(e) => setShockPct(e.currentTarget.valueAsNumber)} className="w-48 accent-[#0F5C5E]" />
            <strong className="tabular-nums text-[#5EEAD4]">{formatPercentFr(shockPct, 0)}</strong>
          </label>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {shockCases.map((item) => <article key={item.series} className="rounded border border-white/10 p-3">
              <h3 className="text-sm font-medium">{item.series}</h3>
              <p className="mt-1 text-xs text-[#AAB6C4]">Observé {item.date}: {formatNumberFr(item.value, 2)} {item.unit}</p>
              <p className="text-sm font-semibold text-[#5EEAD4]">Scénario: {formatNumberFr(item.shocked, 2)} {item.unit}</p>
              <p className="text-xs text-[#AAB6C4]">Variation observée sur un an: {item.yoy_pct == null ? 'n.d.' : formatPercentFr(item.yoy_pct, 1)}</p>
            </article>)}
          </div>
          <p className="mt-3 text-xs text-[#AAB6C4]">Cours mondiaux Banque mondiale · Pink Sheet. Les coefficients de transmission par secteur et ville restent à estimer; cette étape affiche le choc externe, pas un impact causal local.</p>
        </div>
      </section>

      <section aria-labelledby="energy-heading" className="space-y-3">
        <div>
          <h2 id="energy-heading" className="font-serif text-2xl font-medium">Énergie · référence nationale IEA</h2>
          <p className="text-sm text-[#AAB6C4]">Maroc · 2024 · contexte structurel, non ventilé pour TTA.</p>
        </div>
        <div className="grid gap-3 md:grid-cols-[2fr_1fr]">
          <div className={card + ' grid grid-cols-2 gap-3 sm:grid-cols-4'}>
            {generation.map((item) => <article key={item.category} className="rounded bg-[#091018] p-3">
              <h3 className="text-xs text-[#AAB6C4]">{item.category}</h3>
              <p className="font-semibold tabular-nums">{formatNumberFr(item.value / totalGeneration * 100, 1)} %</p>
              <p className="text-xs text-[#AAB6C4]">{formatNumberFr(item.value, 0)} GWh</p>
            </article>)}
          </div>
          <article className={card}>
            <h3 className="text-sm font-medium">Électricité finale consommée par l’industrie</h3>
            <p className="my-1 text-3xl font-semibold text-[#5EEAD4]">{formatNumberFr(data.ieaNationalEnergy.find((x) => x.indicator === 'Final electricity consumption share' && x.category === 'Industry')?.value ?? 0, 0)} %</p>
            <p className="text-xs text-[#AAB6C4]">Part nationale · IEA · 2024</p>
          </article>
        </div>
        <p className="text-xs text-[#AAB6C4]">Le croisement futur avec VIIRS sert à comparer l’intensité lumineuse des provinces; il ne permet pas à lui seul de répartir les GWh nationaux ou d’estimer la part TTA.</p>
      </section>

      <section aria-labelledby="comparators-heading" className="space-y-3">
        <div>
          <h2 id="comparators-heading" className="font-serif text-2xl font-medium">Références de comparaison à harmoniser</h2>
          <p className="text-sm text-[#AAB6C4]">Candidats pour tester des liens macroéconomiques; aucune série étrangère n’est encore injectée dans le modèle TTA.</p>
        </div>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {[
            ['Turquie', 'automobile et régions exportatrices'],
            ['Tunisie', 'textile et industrie exportatrice'],
            ['Portugal', 'ports, tourisme et industrie'],
            ['Andalousie', 'agriculture, ports et tourisme'],
            ['Roumanie', 'industrie automobile'],
            ['Vietnam', 'manufacture exportatrice'],
          ].map(([place, rationale]) => <article key={place} className={card + ' p-3'}>
            <h3 className="text-sm font-medium">{place}</h3><p className="mt-1 text-xs text-[#AAB6C4]">{rationale} · candidat à harmoniser</p>
          </article>)}
          <article className={card + ' p-3 sm:col-span-2 lg:col-span-2'}>
            <h3 className="text-sm font-medium">Danemark · référence méthodologique</h3>
            <p className="mt-1 text-xs text-[#AAB6C4]">À utiliser pour la diffusion rapide, la qualité et la révision des statistiques; pas comme économie jumelle de TTA.</p>
          </article>
        </div>
      </section>

      <section className="border-t border-white/10 pt-3 text-xs text-[#AAB6C4]">
        Données régénérées le {new Date(data.generatedAt).toLocaleString('fr-MA')}. Sources et périmètres : HCP, NASA Black Marble, Banque mondiale et IEA.
      </section>
    </section>
  );
}
