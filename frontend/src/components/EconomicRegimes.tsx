import { useEconomyPageData } from '../data/EconomyPageDataContext';
import { formatNumberFr, formatPercentFr } from '../utils/formatters';

const colors = ['#FBBF24', '#2DD4BF', '#60A5FA'];
export function EconomicRegimes() {
  const { data } = useEconomyPageData();
  const regimes = data.economicRegimes;
  const labels = regimes.states.map((state) => state.label);
  const history = regimes.history;
  const values = history.map((row) => row.yoyLogGrowthPct);
  const min = Math.min(-10, ...values);
  const max = Math.max(10, ...values);
  const x = (i: number) => 12 + (i / Math.max(1, history.length - 1)) * 696;
  const y = (value: number) => 112 - ((value - min) / (max - min)) * 96;
  const line = history.map((row, i) => `${x(i)},${y(row.yoyLogGrowthPct)}`).join(' ');
  const currentProbability = regimes.current.probabilities[regimes.current.state] ?? 0;

  return (
    <section className="space-y-4" aria-labelledby="regimes-heading">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-[#5EEAD4]">Moteur expérimental · HMM</p>
          <h2 id="regimes-heading" className="font-serif text-2xl font-medium">Régimes du signal portuaire</h2>
          <p className="mt-1 text-sm text-[#AAB6C4]">Prototype probabiliste sur les escales AIS mensuelles, distinct d’un nowcast du PIB ou de l’économie régionale.</p>
        </div>
        <span className="rounded border border-[#B45309]/30 bg-[#B45309]/10 px-2 py-1 text-xs text-amber-200">Non calibré sur le PIB HCP</span>
      </header>

      <div className="grid gap-3 lg:grid-cols-[minmax(0,1.5fr)_minmax(330px,1fr)]">
        <article className="rounded-lg border border-white/10 bg-[#0D151D] p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-xs text-[#AAB6C4]">État le plus probable · {regimes.current.month}</p>
              <p className="mt-1 text-2xl font-semibold text-[#5EEAD4]">{regimes.current.label}</p>
              <p className="text-xs text-[#AAB6C4]">Signal observé : {formatNumberFr(regimes.current.observedYoYGrowthPct, 1)} % · probabilité conditionnelle HMM : {formatPercentFr(currentProbability * 100, 1)}</p>
            </div>
            <div className="text-right text-xs text-[#AAB6C4]">{regimes.signal.observationsUsed} variations annuelles mensuelles<br />{regimes.signal.firstMonth} — {regimes.signal.lastMonth}</div>
          </div>
          <svg viewBox="0 0 720 145" className="mt-3 w-full" role="img" aria-label="Évolution de la croissance annuelle des escales estimées de Tanger Med">
            <line x1="12" x2="708" y1={y(0)} y2={y(0)} stroke="#475569" strokeDasharray="4 4" />
            <polyline points={line} fill="none" stroke="#2DD4BF" strokeWidth="2" />
            {history.map((row, i) => <circle key={row.month} cx={x(i)} cy={y(row.yoyLogGrowthPct)} r="2.2" fill={colors[row.state]}><title>{row.month} · {formatNumberFr(row.yoyLogGrowthPct, 1)} % · {labels[row.state]} · prob. {formatPercentFr(row.probabilities[row.state] * 100, 0)}</title></circle>)}
            <text x="12" y="138" fontSize="10" fill="#78716C">{regimes.signal.firstMonth}</text>
            <text x="708" y="138" textAnchor="end" fontSize="10" fill="#78716C">{regimes.signal.lastMonth}</text>
          </svg>
          <div className="mt-2 flex flex-wrap gap-3 text-xs text-[#AAB6C4]">
            {regimes.states.map((state) => <span key={state.id} className="inline-flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: colors[state.id] }} />{state.label} · moyenne HMM {formatNumberFr(state.meanYoYGrowthPct, 1)} %</span>)}
          </div>
          <p className="mt-2 text-xs text-[#AAB6C4]">Mesure : différence logarithmique des escales estimées sur 12 mois; dernier mois complet, {regimes.signal.latestCompleteMonth}. La probabilité décrit l’état latent de ce signal portuaire, pas la probabilité d’une crise économique.</p>
        </article>

        <article className="rounded-lg border border-white/10 bg-[#0D151D] p-4">
          <h3 className="font-medium">Transitions estimées entre états</h3>
          <p className="mt-1 text-xs text-[#AAB6C4]">Probabilité conditionnelle au modèle · intervalle crédible 90 %.</p>
          <div className="mt-3 space-y-3">
            {regimes.transitionMatrix.map((row) => <div key={row.fromState}>
              <p className="mb-1 text-xs font-medium">Depuis : {labels[row.fromState]}</p>
              <div className="space-y-1.5">
                {row.transitions.map((transition) => <div key={transition.toState} className="grid grid-cols-[1fr_54px] items-center gap-2 text-[11px]">
                  <div><div className="mb-0.5 flex justify-between text-[#AAB6C4]"><span>{labels[transition.toState]}</span><span>{formatPercentFr(transition.probability * 100, 1)}</span></div><div className="h-1.5 rounded bg-white/10"><div className="h-1.5 rounded" style={{ width: `${transition.probability * 100}%`, backgroundColor: colors[transition.toState] }} /></div></div>
                  <span className="text-right tabular-nums text-[#8290A0]">[{formatPercentFr(transition.ci90Low * 100, 0)}–{formatPercentFr(transition.ci90High * 100, 0)}]</span>
                </div>)}
              </div>
            </div>)}
          </div>
        </article>
      </div>

      <div className="grid gap-3 md:grid-cols-3">
        <article className="rounded-lg border border-white/10 bg-[#091018] p-3"><h3 className="text-sm font-medium">Émissions actuellement utilisées</h3><p className="mt-1 text-xs text-[#AAB6C4]">PortWatch · appels de navires AIS estimés par jour, agrégés par mois. 82 observations de croissance annuelle; octobre 2026 est le dernier mois complet.</p></article>
        <article className="rounded-lg border border-white/10 bg-[#091018] p-3"><h3 className="text-sm font-medium">Calibration officielle et proxy spatial</h3><p className="mt-1 text-xs text-[#AAB6C4]">Non réalisée : PIB régional HCP annuel disponible jusqu’en 2024. Space2Stats contient déjà des lumières mensuelles 2012–2025, mais son crosswalk géographique et son filtre qualité restent à auditer; VIIRS Black Marble quotidien directement traité couvre seulement environ un mois.</p></article>
        <article className="rounded-lg border border-white/10 bg-[#091018] p-3"><h3 className="text-sm font-medium">Extension visée</h3><p className="mt-1 text-xs text-[#AAB6C4]">Panel mensuel multi-signaux, facteur latent, validation à origine glissante; ensuite seulement TVTP pour les chocs, modèle spatial ou transfert hiérarchique entre pays harmonisés.</p></article>
      </div>
      <p className="text-xs text-[#8290A0]">Méthode : HMM gaussien à 3 états, Baum–Welch avec 12 initialisations déterministes; postérieurs forward–backward. Les intervalles affichés ne couvrent pas l’incertitude de spécification. Ces états ne sont ni une estimation du PIB, ni une datation officielle des cycles, ni une prévision de crise.</p>
    </section>
  );
}
