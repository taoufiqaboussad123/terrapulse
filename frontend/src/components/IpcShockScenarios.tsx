import { useState } from 'react';
import { useEconomyPageData } from '../data/EconomyPageDataContext';
import { formatMonthFr, formatNumberFr, formatPercentFr } from '../utils/formatters';

const selectClass = 'rounded-md border border-[#E2DDD2] bg-white px-3 py-2 text-sm text-[#1A1917]';

export function IpcShockScenarios() {
  const { data: pageData } = useEconomyPageData();
  const snapshot = pageData.ipcDemoSnapshot;
  const { sourceUrl: source, priorSourceUrl: priorSource, prices, assumptions } = pageData.ipcShockInputs;
  const [cityName, setCityName] = useState('Al Hoceïma');
  const city = snapshot.cities.find(({ name }) => name === cityName) ?? snapshot.cities[0];
  const [month, setMonth] = useState(city.forecast.at(-1)!.month);
  const [shocks, setShocks] = useState<number[]>(assumptions.map(({ shock }) => shock));
  const [coefficients, setCoefficients] = useState<string[]>(assumptions.map(({ coefficient }) => String(coefficient)));
  const baseline = city.forecast.find((point) => point.month === month);
  const valid = coefficients.every((value) => value.trim() !== '' && Number.isFinite(Number(value)) && Number(value) >= 0 && Number(value) <= 0.25);
  const impact = valid ? shocks.reduce((sum, shock, index) => sum + shock * Number(coefficients[index]), 0) : null;

  return (
    <section aria-labelledby="ipc-shocks-heading" className="space-y-4">
      <div>
        <h2 id="ipc-shocks-heading" className="font-serif text-2xl font-medium">Scénarios de chocs sur l’IPC</h2>
        <p className="mt-1 text-sm text-[#5C5952]">Faites varier les cours mondiaux et leurs coefficients de transmission pour explorer la sensibilité de la prévision.</p>
      </div>

      <div className="space-y-5 rounded-lg border border-[#E2DDD2] bg-white p-4 sm:p-5">
        <div className="flex flex-wrap items-end gap-3">
          <label className="grid gap-1 text-xs text-[#5C5952]">Ville du scénario
            <select value={cityName} onChange={(event) => setCityName(event.target.value)} className={selectClass}>
              {snapshot.cities.map(({ name }) => <option key={name}>{name}</option>)}
            </select>
          </label>
          <label className="grid gap-1 text-xs text-[#5C5952]">Mois de prévision
            <select value={month} onChange={(event) => setMonth(event.target.value)} className={selectClass}>
              {city.forecast.map((point) => <option key={point.month} value={point.month}>{formatMonthFr(point.month)}</option>)}
            </select>
          </label>
          <button type="button" onClick={() => {
            setShocks(assumptions.map(({ shock }) => shock));
            setCoefficients(assumptions.map(({ coefficient }) => String(coefficient)));
          }} className="rounded-md border border-[#E2DDD2] px-3 py-2 text-sm text-[#0F5C5E] hover:bg-[#FAF8F4]">Rétablir l’exemple</button>
        </div>

        <div className="grid gap-3 md:grid-cols-3">
          {assumptions.map(({ id, label }, index) => (
            <div key={id} className="space-y-2 rounded-lg border border-[#E2DDD2] bg-[#FAF8F4] p-3">
              <div className="flex justify-between gap-2 text-sm font-medium">
                <label htmlFor={'shock-' + id}>{label}</label>
                <span className="text-[#0F5C5E] tabular-nums">{formatPercentFr(shocks[index], 0)}</span>
              </div>
              <input id={'shock-' + id} type="range" min={-50} max={100} step={1} value={shocks[index]}
                aria-valuetext={formatPercentFr(shocks[index], 0)}
                onChange={(event) => setShocks((previous) => previous.map((value, i) => i === index ? event.target.valueAsNumber : value))}
                className="w-full accent-[#0F5C5E]" />
              <label className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#5C5952]">
                <span>Coefficient<span className="sr-only"> · {label}</span></span>
                <input type="number" min={0} max={0.25} step="any" inputMode="decimal" value={coefficients[index]}
                  onChange={(event) => setCoefficients((previous) => previous.map((value, i) => i === index ? event.target.value : value))}
                  className={selectClass + ' w-24'} />
              </label>
            </div>
          ))}
        </div>

        <div aria-live="polite" className="rounded-lg border border-[#BCD9D2] bg-[#ECF5F2] p-4">
          <p className="text-sm text-[#5C5952]">{city.name} · {formatMonthFr(month)} · IPC base {snapshot.baseYear} = 100</p>
          {baseline && impact !== null ? (
            <>
              <p className="mt-1 text-lg sm:text-2xl font-semibold text-[#0F5C5E] tabular-nums">
                Référence {formatNumberFr(baseline.value, 2)} → Scénario {formatNumberFr(baseline.value * (1 + impact / 100), 2)}
              </p>
              <p className="mt-1 text-sm text-[#5C5952]">Écart hypothétique {formatPercentFr(impact, 2)}</p>
            </>
          ) : <p className="mt-1 text-sm text-[#9A3412]">Saisissez un coefficient entre 0 et 0,25 pour chaque choc.</p>}
        </div>

        <details className="text-xs text-[#5C5952]">
          <summary className="cursor-pointer font-medium text-[#0F5C5E]">Hypothèses de calcul</summary>
          <p className="mt-2">L’indice du scénario est la prévision de référence multipliée par 1 plus la somme des chocs en proportion, chacun pondéré par son coefficient. Un coefficient de 0,01 applique par exemple une hausse de 0,10 % à l’IPC pour un choc de +10 %. Les coefficients sont illustratifs et le résultat représente une simulation conditionnelle. Les cours mondiaux sont des références internationales distinctes des prix payés localement.</p>
        </details>
      </div>

      <div>
        <h3 className="font-serif text-xl font-medium">Cours mondiaux observés</h3>
        <p className="mb-3 text-sm text-[#5C5952]">Moyennes de novembre 2026 et variation par rapport à novembre 2025.</p>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {prices.map(({ name, value, unit, digits, annual }) => (
            <article key={name} className="rounded-lg border border-[#E2DDD2] bg-white p-4">
              <h4 className="text-sm font-medium text-[#5C5952]">{name}</h4>
              <p className="mt-1 text-2xl font-semibold text-[#0F5C5E] tabular-nums">{formatNumberFr(value, digits)} <span className="text-xs font-medium">{unit}</span></p>
              <p className="mt-1 text-xs text-[#5C5952]">{formatPercentFr(annual)} sur un an</p>
            </article>
          ))}
        </div>
        <p className="mt-3 text-xs text-[#5C5952]">
          Banque mondiale · Pink Sheet du <a href={source} target="_blank" rel="noreferrer" className="text-[#0F5C5E] underline underline-offset-2">2 décembre 2026</a> et du <a href={priorSource} target="_blank" rel="noreferrer" className="text-[#0F5C5E] underline underline-offset-2">2 décembre 2025</a>.
        </p>
      </div>
    </section>
  );
}
