import React from 'react';
import { useEconomyPageData } from '../data/EconomyPageDataContext';
import { formatIntegerFr, formatNumberFr, formatPercentFr } from '../utils/formatters';

interface Props {
  selectedProvince: string;
  onSelectProvince: (name: string) => void;
}

const statusTone: Record<string, string> = {
  'Observation officielle': 'text-[#5EEAD4] border-[#5EEAD4]/30 bg-[#0F5C5E]/15',
  'Calcul dérivé': 'text-[#FBBF24] border-[#FBBF24]/30 bg-[#78350F]/15',
  'Estimation statistique AIS': 'text-[#93C5FD] border-[#93C5FD]/30 bg-[#1E3A8A]/15',
};

export const IndustryPortObservatory: React.FC<Props> = ({ selectedProvince, onSelectProvince }) => {
  const { data: pageData } = useEconomyPageData();
  const diagnostics = pageData.industryPortDiagnostics;
  const selected = diagnostics.provinces.find((row) => row.province === selectedProvince) ?? diagnostics.provinces[0];
  const series = diagnostics.ports.portWatchMonthly;
  const chartWidth = 1000;
  const chartHeight = 240;
  const pad = 36;
  const maxCalls = Math.max(...series.map((row) => row.calls));
  const linePoints = series.map((row, i) => {
    const x = pad + (i / Math.max(1, series.length - 1)) * (chartWidth - 2 * pad);
    const y = chartHeight - pad - (row.calls / maxCalls) * (chartHeight - 2 * pad);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(' ');
  const topYears = ['2019-01', '2021-01', '2023-01', '2025-01', series.at(-1)?.month];

  return (
    <section className="max-w-none w-full px-4 sm:px-6 xl:px-8 pb-8 space-y-5" aria-label="Observatoire industrie et ports">
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-white/10 pb-3">
        <div>
          <div className="text-[10px] uppercase tracking-[0.16em] text-[#5EEAD4]">Observatoire sectoriel · CEE 2023–2024</div>
          <h2 className="mt-1 font-serif text-xl text-[#F2F0EA]">Industrie, spécialisation et connectivité portuaire</h2>
        </div>
        <div className="text-[10px] text-[#8290A0]">Unité CEE : emplois permanents des établissements recensés</div>
      </div>

      <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-3">
        <Metric label="Emplois industriels CEE" value={formatIntegerFr(diagnostics.regional.industrialJobs)} note="TTA · valeur publiée HCP" tone="teal" />
        <Metric label="Concentration provinciale" value={`${formatNumberFr(diagnostics.regional.topTwoProvincesIndustrySharePct, 1)} %`} note="part des deux premières provinces" tone="amber" />
        <Metric label="Tanger Med · ANP S1 2026" value={`${formatNumberFr(diagnostics.ports.anp.tonnes / 1e6, 1)} Mt`} note={`variation publiée ${formatPercentFr(diagnostics.ports.anp.yoyPct)}`} tone="blue" />
        <Metric label="Spécialisation de la province choisie" value={`LQ ${formatNumberFr(selected.industryLq, 2)}`} note="référence régionale TTA = 1" tone="teal" />
      </div>

      <div className="grid xl:grid-cols-[minmax(0,1.6fr)_minmax(360px,1fr)] gap-4">
        <div className="rounded-xl border border-white/10 bg-[#0D151D] p-4 sm:p-5">
          <div className="flex flex-wrap justify-between items-start gap-2">
            <div>
              <h3 className="font-medium text-[#F2F0EA]">Comparaison des huit provinces</h3>
              <p className="text-[10px] text-[#8290A0] mt-1">LQ compare le poids d’un secteur à son poids dans l’emploi CEE régional.</p>
            </div>
            <span className="rounded border border-[#5EEAD4]/25 px-2 py-1 text-[9px] text-[#5EEAD4]">Données officielles + calculs dérivés</span>
          </div>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[800px] text-left text-xs">
              <thead className="text-[9px] uppercase tracking-wide text-[#8290A0] border-b border-white/10">
                <tr><th className="py-2 pr-3">Province</th><th className="py-2 px-3 text-right">Emploi CEE</th><th className="py-2 px-3 text-right">Industrie</th><th className="py-2 px-3 text-right">Part du total TTA</th><th className="py-2 px-3 text-right">LQ ind.</th><th className="py-2 px-3 text-right">Emplois / établissement</th><th className="py-2 pl-3 text-right">Diversification*</th></tr>
              </thead>
              <tbody>
                {diagnostics.provinces.map((row) => (
                  <tr key={row.province} onClick={() => onSelectProvince(row.province)} className={`border-b border-white/5 cursor-pointer hover:bg-white/5 ${row.province === selectedProvince ? 'bg-[#0F5C5E]/15' : ''}`}>
                    <td className="py-2.5 pr-3 font-medium text-[#E2E8F0]">{row.province}</td>
                    <td className="py-2.5 px-3 text-right font-mono text-[#CBD5E1]">{formatIntegerFr(row.permanentJobs)}</td>
                    <td className="py-2.5 px-3 text-right font-mono text-[#FBBF24]">{formatIntegerFr(row.industrialJobs)}</td>
                    <td className="py-2.5 px-3 text-right font-mono text-[#CBD5E1]">{formatNumberFr(row.regionalIndustrialJobsSharePct, 1)} %</td>
                    <td className={`py-2.5 px-3 text-right font-mono ${row.industryLq > 1 ? 'text-[#5EEAD4]' : 'text-[#CBD5E1]'}`}>{formatNumberFr(row.industryLq, 2)}</td>
                    <td className="py-2.5 px-3 text-right font-mono text-[#CBD5E1]">{formatNumberFr(row.jobsPerIndustrialEstablishment, 1)}</td>
                    <td className="py-2.5 pl-3 text-right font-mono text-[#CBD5E1]">{formatNumberFr(row.sectorDiversityEntropy, 2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-[9px] leading-relaxed text-[#738092]">* Entropie normalisée du mix industrie, construction, commerce et services (0–1). Le chiffre emplois/établissement est un ratio d’effectifs, pas une taille moyenne d’entreprise hors champ CEE.</p>
        </div>

        <div className="rounded-xl border border-white/10 bg-[#0D151D] p-4 sm:p-5">
          <div className="text-[10px] uppercase tracking-[0.12em] text-[#FBBF24]">Diagnostic de la province sélectionnée</div>
          <h3 className="mt-1 font-serif text-lg text-[#F2F0EA]">{selected.province}</h3>
          <p className="mt-2 text-xs text-[#CBD5E1] leading-relaxed">
            Cette province rassemble <strong>{formatNumberFr(selected.regionalIndustrialJobsSharePct, 1)} %</strong> des emplois industriels CEE de la TTA. Son quotient de localisation est <strong>{formatNumberFr(selected.industryLq, 2)}</strong> : le poids de l’industrie dans son emploi CEE est {selected.industryLq > 1 ? 'supérieur' : selected.industryLq < 1 ? 'inférieur' : 'égal'} au poids régional.
          </p>
          <div className="mt-4 space-y-3">
            {selected.sectors.map((sector) => (
              <div key={sector.key}>
                <div className="flex justify-between gap-2 text-[10px]">
                  <span className="text-[#CBD5E1]">{sector.label} · {formatIntegerFr(sector.jobs)}</span>
                  <span className="font-mono text-[#E2E8F0]">{formatNumberFr(sector.sharePct, 1)} % <span className="text-[#7C8998]">· régional {formatNumberFr(sector.regionalSharePct, 1)} %</span></span>
                </div>
                <div className="mt-1 h-1.5 rounded bg-white/5 overflow-hidden"><div className="h-full bg-[#2DD4BF] rounded" style={{ width: `${Math.max(0, Math.min(100, sector.sharePct))}%` }} /></div>
              </div>
            ))}
          </div>
          <div className="mt-4 rounded-lg border border-white/10 bg-[#091018] p-3 text-[10px] text-[#95A1AE]">
            <div>Emplois industriels : <strong className="text-[#F2F0EA]">{formatIntegerFr(selected.industrialJobs)}</strong> · établissements industriels recensés : <strong className="text-[#F2F0EA]">{formatIntegerFr(selected.industrialEstablishments)}</strong></div>
            <div className="mt-1">HHI du mix CEE : {formatNumberFr(selected.sectorMixHhi, 3)} · entropie : {formatNumberFr(selected.sectorDiversityEntropy, 3)}</div>
            <div className="mt-2 text-[#7B8795]">Interprétation : concentration du mix dans les quatre secteurs CEE seulement. Ne mesure ni la productivité, ni l’innovation, ni les liens entre entreprises.</div>
          </div>
        </div>
      </div>

      <div className="grid xl:grid-cols-[minmax(0,1.7fr)_minmax(320px,0.8fr)] gap-4">
        <div className="rounded-xl border border-white/10 bg-[#0D151D] p-4 sm:p-5">
          <div className="flex flex-wrap justify-between gap-2">
            <div><h3 className="font-medium text-[#F2F0EA]">Escales mensuelles estimées · Tanger Med</h3><p className="text-[10px] text-[#8290A0] mt-1">IMF PortWatch / AIS · séries journalières agrégées par mois · {diagnostics.ports.portWatchCoverage.firstMonth} à {diagnostics.ports.portWatchCoverage.latestDate}</p></div>
            <span className="text-[9px] text-[#93C5FD] border border-[#93C5FD]/25 rounded px-2 py-1">Estimation statistique AIS</span>
          </div>
          <div className="mt-3 w-full overflow-hidden">
            <svg viewBox={`0 0 ${chartWidth} ${chartHeight}`} role="img" aria-label="Évolution des escales mensuelles estimées à Tanger Med" className="w-full h-[180px] sm:h-[220px]">
              {[0, 0.5, 1].map((fraction) => {
                const y = pad + fraction * (chartHeight - 2 * pad);
                return <line key={fraction} x1={pad} x2={chartWidth - pad} y1={y} y2={y} stroke="#334155" strokeDasharray="3 5" />;
              })}
              <polyline points={linePoints} fill="none" stroke="#38BDF8" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
              {series.map((row, i) => {
                const x = pad + (i / Math.max(1, series.length - 1)) * (chartWidth - 2 * pad);
                const y = chartHeight - pad - (row.calls / maxCalls) * (chartHeight - 2 * pad);
                return <circle key={row.month} cx={x} cy={y} r={row.partial ? 4 : 2} fill={row.partial ? '#FBBF24' : '#7DD3FC'}><title>{`${row.month} · ${formatIntegerFr(row.calls)} escales${row.partial ? ' · mois partiel' : ''}`}</title></circle>;
              })}
              {topYears.map((month) => {
                const i = series.findIndex((row) => row.month === month);
                if (i < 0) return null;
                const x = pad + (i / Math.max(1, series.length - 1)) * (chartWidth - 2 * pad);
                return <text key={month} x={x} y={chartHeight - 8} fill="#8290A0" fontSize="11" textAnchor="middle">{month?.slice(0, 4)}</text>;
              })}
            </svg>
          </div>
          <p className="text-[9px] text-[#738092]">Le dernier mois observé est partiel; comparer les mois complets (dernier : {diagnostics.ports.portWatchCoverage.lastCompleteMonth}). Les escales ne sont pas une mesure de valeur ajoutée produite localement.</p>
        </div>
        <div className="rounded-xl border border-white/10 bg-[#0D151D] p-4 sm:p-5 space-y-3">
          <h3 className="font-medium text-[#F2F0EA]">Rôle portuaire · périmètre et interprétation</h3>
          <p className="text-xs leading-relaxed text-[#CBD5E1]">Tanger Med a traité <strong>{formatNumberFr(diagnostics.ports.anp.tonnes / 1e6, 1)} Mt</strong> au S1 2026, soit {formatPercentFr(diagnostics.ports.anp.yoyPct)} sur un an selon l’ANP. La part du trafic national global affichée ailleurs comprend le transbordement : elle ne doit pas être interprétée comme une part de production de la TTA.</p>
          <div className="text-[10px] text-[#8B98A7]">Sites industriels : repères cartographiques issus des sources indiquées par TerraPulse; les effectifs CEE sont publiés à l’échelle provinciale, pas par zone ou port.</div>
          <div className="border-t border-white/10 pt-3 space-y-2">
            <div className="text-[9px] uppercase tracking-wide text-[#5EEAD4]">Définitions et fiabilité</div>
            {diagnostics.metadata.map((meta) => <details key={meta.key} className="group rounded-md border border-white/5 bg-[#091018] px-2.5 py-2">
              <summary className="cursor-pointer list-none text-[10px] text-[#D1D9E2] flex items-center justify-between gap-2"><span>{meta.label}</span><span className="text-[#687587] group-open:rotate-180">⌄</span></summary>
              <div className="mt-2 space-y-1 text-[9px] text-[#8995A3]"><p>{meta.definition}</p><p><strong className="text-[#C7D0DA]">Lecture :</strong> {meta.interpretation}</p><p><strong className="text-[#C7D0DA]">Source/date :</strong> {meta.source} · {meta.date}</p><p><strong className="text-[#C7D0DA]">Méthode/qualité :</strong> {meta.method} · {meta.reliability}</p><span className={`inline-block rounded border px-1.5 py-0.5 ${statusTone[meta.status] ?? 'text-[#CBD5E1] border-white/10'}`}>{meta.status}</span></div>
            </details>)}
          </div>
        </div>
      </div>
      <p className="text-[9px] leading-relaxed text-[#667384]">Méthodes non calculées : hotspot d’emplois industriels par commune/site (pas d’effectifs industriels infraprovinciaux dans le CEE exploité); Moran provincial d’industrie (8 unités seulement). Le quotient de localisation utilise la TTA comme référence, aucun benchmark national par secteur n’est disponible dans ce jeu.</p>
    </section>
  );
};

const Metric: React.FC<{ label: string; value: string; note: string; tone: 'teal' | 'amber' | 'blue' }> = ({ label, value, note, tone }) => (
  <div className="rounded-xl border border-white/10 bg-[#0D151D] px-4 py-3">
    <div className="text-[9px] uppercase tracking-wide text-[#8290A0]">{label}</div>
    <div className={`mt-1 font-mono text-xl tabular-nums ${tone === 'amber' ? 'text-[#FBBF24]' : tone === 'blue' ? 'text-[#7DD3FC]' : 'text-[#5EEAD4]'}`}>{value}</div>
    <div className="mt-1 text-[9px] text-[#6F7C8C]">{note}</div>
  </div>
);
