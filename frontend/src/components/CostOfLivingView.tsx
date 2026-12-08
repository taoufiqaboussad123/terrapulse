import React, { useMemo, useState } from 'react';
import { ExternalLink, MapPin } from 'lucide-react';
import { PROVINCES, ProvinceId } from '../data/ttaData';
import {
  type IndicatorType,
  type TargetCityId,
  type WaterZoneId,
  computeBrentForecast,
  computeCerealYield,
  computeCreditDepositRatio,
  computeEuroPurchasingPower,
  computeFuelNowcast,
  computeJobDensity,
  computeLandConsumptionRatio,
  computePublicProcurementStats,
  computeWaterReserveDays,
} from '../data/costOfLivingData';
import { useEconomyPageData, type EconomyPageData } from '../data/EconomyPageDataContext';
import { formatNumberFr, formatPercentFr } from '../utils/formatters';

interface CostOfLivingViewProps {
}

export const CostOfLivingView: React.FC<CostOfLivingViewProps> = (props) => {
  const { data, loading, error } = useEconomyPageData();
  if (!data) return <main className="min-h-screen p-10">{loading ? 'Chargement des indicateurs…' : `Données économiques indisponibles : ${error}`}</main>;
  return <CostOfLivingViewData {...props} economyData={data.costOfLivingData} />;
};

const CostOfLivingViewData: React.FC<CostOfLivingViewProps & { economyData: EconomyPageData['costOfLivingData'] }> = ({ economyData }) => {
  const {
    ANAPEC_JOB_SNAPSHOT, BANKING_REGION_SUMMARY, BANKING_ZONES_JUNE_2026,
    BRENT_CITY_MODELS, BRENT_LAG_SERIES, BRENT_LATEST_OBSERVATION,
    CEREAL_CAMPAIGN_INFO, CEREAL_HISTORICAL_SERIES, CEREAL_PROVINCES,
    FUEL_NOWCAST_CITIES, INDICATORS_RELIABILITY_MATRIX, LAND_COMMUNE_POINTS,
    LAND_CONSUMPTION_PROVINCES, LAND_CONSUMPTION_REGION, MRE_FX_REFERENCE,
    PROCUREMENT_PROVINCES, PROCUREMENT_SUMMARY, TARGET_CITIES, WATER_ZONES,
  } = economyData;
  const [selectedCity, setSelectedCity] = useState<TargetCityId>('tanger');
  const [typeFilter, setTypeFilter] = useState<'all' | IndicatorType>('all');
  const [evidenceSearch, setEvidenceSearch] = useState('');

  // Interactive controls inside cards
  const [pumpOverrideDh, setPumpOverrideDh] = useState<number | null>(null);
  const [euroAmount, setEuroAmount] = useState<number>(100);
  const [selectedWaterZone, setSelectedWaterZone] = useState<WaterZoneId>('al-hoceima');
  const [selectedCerealProvince, setSelectedCerealProvince] = useState<ProvinceId>('larache');
  const [selectedLandProvince, setSelectedLandProvince] = useState<ProvinceId | null>(null);
  const [selectedProcurementProvince, setSelectedProcurementProvince] =
    useState<ProvinceId>('fahs-anjra');

  const showCard = (type: IndicatorType) => typeFilter === 'all' || typeFilter === type;

  // 1. Carburant ce mois-ci computations
  const activeFuelBase = FUEL_NOWCAST_CITIES[selectedCity];
  const activeFuelCity = useMemo(
    () => ({
      ...activeFuelBase,
      currPumpDh: pumpOverrideDh ?? activeFuelBase.currPumpDh,
    }),
    [activeFuelBase, pumpOverrideDh]
  );
  const activeFuelCalc = useMemo(() => computeFuelNowcast(activeFuelCity), [activeFuelCity]);

  const fuelCitySummaries = useMemo(
    () =>
      TARGET_CITIES.map((c) => {
        const base = FUEL_NOWCAST_CITIES[c.id];
        const data =
          c.id === selectedCity && pumpOverrideDh !== null
            ? { ...base, currPumpDh: pumpOverrideDh }
            : base;
        return {
          ...data,
          ...computeFuelNowcast(data),
        };
      }),
    [selectedCity, pumpOverrideDh]
  );

  // 2. Carburant le mois prochain computations
  const brentCityForecasts = useMemo(
    () =>
      TARGET_CITIES.map((c) => {
        const model = BRENT_CITY_MODELS[c.id];
        return {
          ...model,
          ...computeBrentForecast(model, BRENT_LATEST_OBSERVATION),
        };
      }),
    []
  );

  // 3. MRE Euro converter computations
  const safeEuroAmount = Number.isFinite(euroAmount) && euroAmount >= 0 ? euroAmount : 0;
  const activeEuroCity = MRE_FX_REFERENCE.cities[selectedCity];
  const activeEuroCalc = computeEuroPurchasingPower(safeEuroAmount, activeEuroCity.ipcGeneral, MRE_FX_REFERENCE);
  const allEuroComparisons = TARGET_CITIES.map((c) => {
    const cityMeta = MRE_FX_REFERENCE.cities[c.id];
    return {
      ...cityMeta,
      ...computeEuroPurchasingPower(safeEuroAmount, cityMeta.ipcGeneral, MRE_FX_REFERENCE),
    };
  });

  // 4. ANAPEC Jobs computations
  const jobRankings = useMemo(() => {
    return [...ANAPEC_JOB_SNAPSHOT.regions]
      .map((r) => ({
        ...r,
        per1000: computeJobDensity(r),
      }))
      .sort((a, b) => b.per1000 - a.per1000);
  }, []);
  const maxJobPer1000 = Math.max(...jobRankings.map((r) => r.per1000));
  const ttaJobSharePct =
    (ANAPEC_JOB_SNAPSHOT.ttaOffers / ANAPEC_JOB_SNAPSHOT.moroccoTotalOffers) * 100;

  // 5. Water reserves computations
  const activeWater =
    WATER_ZONES.find((z) => z.id === selectedWaterZone) ?? WATER_ZONES[0];
  const activeWaterCalc = computeWaterReserveDays(activeWater);

  // 6. Cereal harvest computations
  const cerealResults = useMemo(
    () =>
      CEREAL_PROVINCES.map((cp) => ({
        ...cp,
        ...computeCerealYield(cp),
      })),
    []
  );
  const activeCerealDetail =
    cerealResults.find((c) => c.provinceId === selectedCerealProvince) ?? cerealResults[0];

  // 7. Land consumption computations
  const landRegionStats = computeLandConsumptionRatio(LAND_CONSUMPTION_REGION);
  const landProvinceStats = useMemo(
    () =>
      LAND_CONSUMPTION_PROVINCES.map((p) => ({
        ...p,
        ...computeLandConsumptionRatio(p),
      })),
    []
  );
  const visibleCommunes = selectedLandProvince
    ? LAND_COMMUNE_POINTS.filter((c) => c.provinceId === selectedLandProvince)
    : LAND_COMMUNE_POINTS;

  // 8. Public procurement computations
  const procurementStats = useMemo(
    () =>
      PROCUREMENT_PROVINCES.map((p) => ({
        ...p,
        ...computePublicProcurementStats(p),
      })).sort((a, b) => b.dhPerCapita - a.dhPerCapita),
    []
  );
  const activeProcurementDetail =
    procurementStats.find((p) => p.provinceId === selectedProcurementProvince) ??
    procurementStats[0];

  // 9. Banking savings & loans computations
  const bankingZonesCalc = useMemo(
    () =>
      BANKING_ZONES_JUNE_2026.map((z) => ({
        ...z,
        ratio2026: computeCreditDepositRatio(z),
      })),
    []
  );
  const regionCreditRatio2026 =
    (BANKING_REGION_SUMMARY.totalCreditsBDh / BANKING_REGION_SUMMARY.totalDepositsBDh) * 100;

  const handleCitySelect = (cityId: TargetCityId) => {
    setSelectedCity(cityId);
    setPumpOverrideDh(null);
    if (cityId === 'al-hoceima') setSelectedWaterZone('al-hoceima');
    if (cityId === 'tanger') setSelectedWaterZone('tanger');
    if (cityId === 'tetouan') setSelectedWaterZone('tetouan-mdiq');
  };

  return (
    <main className="min-h-screen w-full bg-[#0A1016] text-[#F2F0EA]">
      <div className="mx-auto max-w-[1500px] space-y-8 px-4 py-8 sm:px-6 xl:px-8">
      {/* Page Header & City Controls */}
      <section className="pb-6 border-b border-white/10 flex flex-col lg:flex-row lg:items-end justify-between gap-6">
        <div className="space-y-2.5 max-w-3xl">
          <div className="text-xs text-[#AAB6C4] font-medium">
            <span>Indicateurs avancés</span>
            <span className="mx-2 text-[#8290A0]" aria-hidden="true">·</span>
            <span>Tanger-Tétouan-Al Hoceïma</span>
            <span className="mx-2 text-[#8290A0]" aria-hidden="true">·</span>
            <span>IPC base 100 en 2017</span>
          </div>
          <h1
            className="font-serif text-3xl sm:text-4xl font-medium tracking-tight text-[#F2F0EA] leading-[1.14]"
            style={{ textWrap: 'balance' }}
          >
            Le coût de la vie et les ressources avant les chiffres officiels
          </h1>
          <p className="text-sm sm:text-[15px] text-[#AAB6C4] leading-relaxed">
            9 indicateurs croisant une source rapide ou satellite avec une statistique officielle du
            HCP ou de Bank Al-Maghrib pour anticiper prix, pouvoir d&apos;achat, eau, récoltes et
            chantiers publics.
          </p>
        </div>

        {/* City selector + Type filter */}
        <div className="flex flex-col sm:flex-row lg:flex-col items-start sm:items-center lg:items-end gap-3 shrink-0">
          <div className="flex items-center gap-2">
            <span className="text-xs font-medium text-[#AAB6C4]">Ville :</span>
            <div
              className="inline-flex items-center gap-1 p-1 bg-[#111C26] border border-white/10 rounded-lg"
              role="group"
              aria-label="Sélection de la ville"
            >
              {TARGET_CITIES.map((city) => {
                const isActive = selectedCity === city.id;
                return (
                  <button
                    key={city.id}
                    type="button"
                    onClick={() => handleCitySelect(city.id)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      isActive
                        ? 'bg-[#0F5C5E] text-white'
                        : 'text-[#AAB6C4] hover:text-[#F2F0EA]'
                    }`}
                  >
                    {city.name}
                  </button>
                );
              })}
            </div>
          </div>

          <div
            className="inline-flex items-center gap-1 p-1 bg-[#0D151D] border border-white/10 rounded-lg"
            role="group"
            aria-label="Filtrer par type d'indicateur"
          >
            {(
              [
                { id: 'all', label: 'Tous (9)' },
                { id: 'Estimation', label: 'Estimation (2)' },
                { id: 'Prévision', label: 'Prévision (1)' },
                { id: 'Calcul', label: 'Calcul (6)' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setTypeFilter(opt.id)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  typeFilter === opt.id
                    ? 'bg-[#263442] text-white'
                    : 'text-[#AAB6C4] hover:text-[#F2F0EA]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Main 2-Column Grid matching "La page complète" */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
        {/* ================================================================
            1. CARBURANT CE MOIS-CI
           ================================================================ */}
        {showCard('Estimation') && (
          <article className="bg-[#0D151D] border border-white/10 rounded-lg p-5 sm:p-6 flex flex-col justify-between gap-4">
            <div className="space-y-4">
              <div className="flex items-start justify-between gap-3 pb-3 border-b border-white/10">
                <div>
                  <div className="text-xs text-[#AAB6C4]">
                    <span>01. Estimation</span>
                    <span className="mx-1.5 text-[#8290A0]" aria-hidden="true">·</span>
                    <span>Fiabilité : bonne (erreur 1,3 à 2,2 pts)</span>
                  </div>
                  <h2 className="font-serif text-xl font-medium text-[#F2F0EA] mt-0.5">
                    Carburant ce mois-ci
                  </h2>
                  <p className="text-xs text-[#AAB6C4] mt-0.5">
                    Novembre 2026 (non encore publié par le HCP) · Prix à la pompe × IPC I4166
                  </p>
                </div>
              </div>

              {/* 3 Cities Grid */}
              <div className="grid grid-cols-3 gap-2.5">
                {fuelCitySummaries.map((c) => {
                  const isActive = c.cityId === selectedCity;
                  return (
                    <button
                      key={c.cityId}
                      type="button"
                      onClick={() => handleCitySelect(c.cityId)}
                      className={`text-left p-3 rounded-md border transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-[#0A1016] border-[#2DD4BF]'
                          : 'bg-[#0D151D] border-white/10 hover:bg-[#0A1016]'
                      }`}
                    >
                      <div className="text-xs font-semibold text-[#F2F0EA]">{c.cityName}</div>
                      <div className="mt-1 font-mono text-lg font-semibold text-[#FBBF24] tabular-nums">
                        +{Math.round(c.yoyChangePct)}&nbsp;% / an
                      </div>
                      <div className="font-mono text-xs text-[#AAB6C4] tabular-nums">
                        {formatPercentFr(c.momChangePct)} / mois
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Live Formula Breakdown & Interactive Pump Test */}
              <div className="bg-[#0A1016] border border-white/10 rounded-md p-3.5 space-y-2.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[#AAB6C4]">
                    Pompe {activeFuelCity.cityName} ({formatNumberFr(activeFuelCity.prevPumpDh)} →{' '}
                    <strong className="text-[#F2F0EA] font-mono tabular-nums">
                      {formatNumberFr(activeFuelCity.currPumpDh)} DH/L
                    </strong>
                    )
                  </span>
                  <span className="font-mono text-[#5EEAD4] font-medium tabular-nums">
                    {formatPercentFr(activeFuelCalc.pumpChangePct)} pompe · Indice estimé{' '}
                    {formatNumberFr(activeFuelCalc.estimatedIpc)}
                  </span>
                </div>
                <div className="flex items-center gap-3">
                  <label
                    htmlFor="fuel-pump-slider"
                    className="text-[11px] text-[#AAB6C4] whitespace-nowrap"
                  >
                    Simuler prix pompe :
                  </label>
                  <input
                    id="fuel-pump-slider"
                    type="range"
                    min={13.5}
                    max={17.5}
                    step={0.05}
                    value={activeFuelCity.currPumpDh}
                    onChange={(e) => setPumpOverrideDh(parseFloat(e.target.value))}
                    className="flex-1 accent-[#2DD4BF] cursor-pointer"
                  />
                  {pumpOverrideDh !== null && (
                    <button
                      type="button"
                      onClick={() => setPumpOverrideDh(null)}
                      className="text-[11px] text-[#5EEAD4] hover:underline whitespace-nowrap cursor-pointer"
                    >
                      Réinitialiser
                    </button>
                  )}
                </div>
              </div>

              {/* SVG Chart: HCP officiel (solid) vs Estimation (dashed) */}
              <FuelNowcastChart city={activeFuelCity} estimatedLatest={activeFuelCalc.estimatedIpc} />
            </div>

            <div className="pt-2 border-t border-white/10 flex items-center justify-between text-[11px] text-[#AAB6C4]">
              <span>
                Sensibilité {activeFuelCity.cityName} : ×{formatNumberFr(activeFuelCity.sensitivity, 2)} · Erreur moy. : {formatNumberFr(activeFuelCity.maePoints)} pt
              </span>
              <span>Base 100 = 2017</span>
            </div>
          </article>
        )}

        {/* ================================================================
            2. CARBURANT LE MOIS PROCHAIN
           ================================================================ */}
        {showCard('Prévision') && (
          <article className="bg-[#0D151D] border border-white/10 rounded-lg p-5 sm:p-6 flex flex-col justify-between gap-4">
            <div className="space-y-4">
              <div className="flex items-start justify-between gap-3 pb-3 border-b border-white/10">
                <div>
                  <div className="text-xs text-[#AAB6C4]">
                    <span>02. Prévision</span>
                    <span className="mx-1.5 text-[#8290A0]" aria-hidden="true">·</span>
                    <span>Fiabilité : moyenne (erreur ~3 pts · corrélation 0,66–0,74)</span>
                  </div>
                  <h2 className="font-serif text-xl font-medium text-[#F2F0EA] mt-0.5">
                    Carburant le mois prochain
                  </h2>
                  <p className="text-xs text-[#AAB6C4] mt-0.5">
                    {BRENT_LATEST_OBSERVATION.forecastMonthLabel} · Brent en DH (décalé d&apos;un
                    mois) × IPC carburants HCP
                  </p>
                </div>
              </div>

              {/* 3 Cities Signal Cards */}
              <div className="grid grid-cols-3 gap-2.5">
                {brentCityForecasts.map((c) => {
                  const isActive = c.cityId === selectedCity;
                  const arrow = c.signal === 'baisse' ? '↓' : c.signal === 'hausse' ? '↑' : '→';
                  return (
                    <button
                      key={c.cityId}
                      type="button"
                      onClick={() => handleCitySelect(c.cityId)}
                      className={`text-left p-3 rounded-md border transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-[#0A1016] border-[#2DD4BF]'
                          : 'bg-[#0D151D] border-white/10 hover:bg-[#0A1016]'
                      }`}
                    >
                      <div className="text-xs font-semibold text-[#F2F0EA]">{c.cityName}</div>
                      <div className="mt-1 font-mono text-base font-semibold text-[#5EEAD4]">
                        {arrow} {c.signal}
                      </div>
                      <div className="font-mono text-[11px] text-[#AAB6C4] tabular-nums mt-0.5">
                        [{formatPercentFr(c.minPct)} ; {formatPercentFr(c.maxPct)}]
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Brent in DH Context */}
              <div className="bg-[#0A1016] border border-white/10 rounded-md p-3.5 text-xs flex flex-wrap items-center justify-between gap-2">
                <span className="text-[#AAB6C4]">
                  Brent en dirhams en {BRENT_LATEST_OBSERVATION.monthLabel.toLowerCase()} :{' '}
                  <strong className="text-[#F2F0EA] font-mono tabular-nums">
                    {formatNumberFr(brentCityForecasts[0].prevBrentDh, 0)} →{' '}
                    {formatNumberFr(brentCityForecasts[0].currBrentDh, 0)} DH/baril
                  </strong>
                </span>
                <span className="font-mono font-semibold text-[#5EEAD4] tabular-nums">
                  {formatPercentFr(brentCityForecasts[0].brentDhChangePct)} → signal de baisse en
                  décembre
                </span>
              </div>

              {/* Dual curve SVG: Brent en DH (décalé M-1) vs IPC HCP */}
              <BrentLagChart series={BRENT_LAG_SERIES} />
            </div>

            <div className="pt-2 border-t border-white/10 flex items-center justify-between text-[11px] text-[#AAB6C4] tabular-nums">
              <span>Corrélation M−1 : Tanger 0,73 · Tétouan 0,66 · Al Hoceïma 0,74</span>
              <span>USD/MAD BAM : {formatNumberFr(BRENT_LATEST_OBSERVATION.currUsdMad, 2)}</span>
            </div>
          </article>
        )}

        {/* ================================================================
            3. VOS EUROS ICI (LES 100 € D'UN MRE)
           ================================================================ */}
        {showCard('Calcul') && (
          <article className="bg-[#0D151D] border border-white/10 rounded-lg p-5 sm:p-6 flex flex-col justify-between gap-4">
            <div className="space-y-4">
              <div className="flex items-start justify-between gap-3 pb-3 border-b border-white/10">
                <div>
                  <div className="text-xs text-[#AAB6C4]">
                    <span>03. Calcul direct</span>
                    <span className="mx-1.5 text-[#8290A0]" aria-hidden="true">·</span>
                    <span>Fiabilité : très bonne (sans modèle)</span>
                  </div>
                  <h2 className="font-serif text-xl font-medium text-[#F2F0EA] mt-0.5">
                    Vos euros ici (Les 100&nbsp;€ d&apos;un MRE)
                  </h2>
                  <p className="text-xs text-[#AAB6C4] mt-0.5">
                    Cours BAM du {MRE_FX_REFERENCE.fxDateLabel} (
                    <span className="font-mono tabular-nums">
                      1&nbsp;€ = {formatNumberFr(MRE_FX_REFERENCE.rateEurMad, 3)} DH
                    </span>
                    ) · IPC général d&apos;{MRE_FX_REFERENCE.ipcDateLabel}
                  </p>
                </div>
              </div>

              {/* Interactive Converter Controls */}
              <div className="bg-[#0A1016] border border-white/10 rounded-md p-4 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <label htmlFor="mre-euro-input" className="text-xs font-medium text-[#F2F0EA]">
                      Montant :
                    </label>
                    <div className="inline-flex items-center border border-white/10 bg-[#0D151D] rounded-md px-2.5 py-1.5">
                      <input
                        id="mre-euro-input"
                        type="number"
                        min={1}
                        max={100000}
                        value={euroAmount}
                        onChange={(e) => setEuroAmount(Math.max(0, Number(e.target.value)))}
                        className="w-20 font-mono text-sm font-semibold text-[#F2F0EA] tabular-nums focus:outline-none"
                      />
                      <span className="text-xs font-mono text-[#AAB6C4] ml-1">€</span>
                    </div>
                    <div className="flex items-center gap-1">
                      {[100, 500, 1000].map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setEuroAmount(preset)}
                          className={`px-2 py-1 text-[11px] font-mono rounded border cursor-pointer tabular-nums ${
                            euroAmount === preset
                              ? 'bg-[#0F5C5E] text-white border-[#2DD4BF]'
                              : 'bg-[#0D151D] text-[#AAB6C4] border-white/10 hover:text-[#F2F0EA]'
                          }`}
                        >
                          {preset}&nbsp;€
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <label htmlFor="mre-city-select" className="text-xs font-medium text-[#F2F0EA]">
                      Ville :
                    </label>
                    <select
                      id="mre-city-select"
                      value={selectedCity}
                      onChange={(e) => handleCitySelect(e.target.value as TargetCityId)}
                      className="text-xs font-medium bg-[#0D151D] border border-white/10 rounded-md px-2.5 py-1.5 text-[#F2F0EA] cursor-pointer"
                    >
                      {TARGET_CITIES.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Two Proportional Comparison Bars */}
                <div className="space-y-3 pt-1">
                  <div>
                    <div className="flex items-baseline justify-between text-xs mb-1">
                      <span className="text-[#AAB6C4]">Dirhams reçus au guichet</span>
                      <span className="font-mono text-base font-semibold text-[#F2F0EA] tabular-nums">
                        {Math.round(activeEuroCalc.dirhamsReceived).toLocaleString('fr-FR')} DH
                      </span>
                    </div>
                    <div className="h-3 w-full bg-[#1E2935] rounded-xs overflow-hidden">
                      <div className="h-full bg-[#263442]" style={{ width: '100%' }} />
                    </div>
                  </div>

                  <div>
                    <div className="flex items-baseline justify-between text-xs mb-1">
                      <span className="text-[#AAB6C4]">
                        Pouvoir d&apos;achat réel en DH de 2017 ({activeEuroCity.name}, IPC{' '}
                        {formatNumberFr(activeEuroCity.ipcGeneral)})
                      </span>
                      <span className="font-mono text-base font-semibold text-[#5EEAD4] tabular-nums">
                        {Math.round(activeEuroCalc.realValue2017Dh).toLocaleString('fr-FR')} DH
                      </span>
                    </div>
                    <div className="h-3 w-full bg-[#1E2935] rounded-xs overflow-hidden">
                      <div
                        className="h-full bg-[#0F5C5E] transition-all duration-200"
                        style={{
                          width: `${Math.min(
                            100,
                            activeEuroCalc.dirhamsReceived > 0
                              ? (activeEuroCalc.realValue2017Dh / activeEuroCalc.dirhamsReceived) *
                                  100
                              : 0
                          )}%`,
                        }}
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* 3-City Table */}
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-white/10 text-[#AAB6C4]">
                      <th className="py-2 font-medium">Ville</th>
                      <th className="py-2 font-medium text-right">Dirhams reçus</th>
                      <th className="py-2 font-medium text-right">IPC (oct. 2026)</th>
                      <th className="py-2 font-medium text-right">En DH de 2017</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[.07] tabular-nums">
                    {allEuroComparisons.map((row) => {
                      const isActive = row.cityId === selectedCity;
                      return (
                        <tr
                          key={row.cityId}
                          onClick={() => handleCitySelect(row.cityId)}
                          className={`cursor-pointer ${
                            isActive ? 'bg-[#0A1016] font-semibold' : 'hover:bg-[#0A1016]/60'
                          }`}
                        >
                          <td className="py-2 text-[#F2F0EA]">{row.name}</td>
                          <td className="py-2 text-right font-mono text-[#F2F0EA]">
                            {Math.round(row.dirhamsReceived).toLocaleString('fr-FR')}
                          </td>
                          <td className="py-2 text-right font-mono text-[#AAB6C4]">
                            {formatNumberFr(row.ipcGeneral)}
                          </td>
                          <td className="py-2 text-right font-mono text-[#5EEAD4]">
                            {Math.round(row.realValue2017Dh).toLocaleString('fr-FR')}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="pt-2 border-t border-white/10 flex items-center justify-between text-[11px] text-[#AAB6C4]">
              <span>Calcul direct : (montant € × cours EUR) ÷ IPC ville × 100</span>
              <span>Érosion locale : {formatPercentFr(activeEuroCalc.inflationErosionPct)}</span>
            </div>
          </article>
        )}

        {/* ================================================================
            4. OFFRES D'EMPLOI
           ================================================================ */}
        {showCard('Calcul') && (
          <article className="bg-[#0D151D] border border-white/10 rounded-lg p-5 sm:p-6 flex flex-col justify-between gap-4">
            <div className="space-y-4">
              <div className="flex items-start justify-between gap-3 pb-3 border-b border-white/10">
                <div>
                  <div className="text-xs text-[#AAB6C4]">
                    <span>04. Calcul</span>
                    <span className="mx-1.5 text-[#8290A0]" aria-hidden="true">·</span>
                    <span>Fiabilité : à construire (historique en cours)</span>
                  </div>
                  <h2 className="font-serif text-xl font-medium text-[#F2F0EA] mt-0.5">
                    Offres d&apos;emploi en TTA
                  </h2>
                  <p className="text-xs text-[#AAB6C4] mt-0.5">
                    Relevé du {ANAPEC_JOB_SNAPSHOT.dateLabel} · Offres ANAPEC × Population active HCP
                  </p>
                </div>
              </div>

              {/* Headline Numbers */}
              <div className="grid grid-cols-2 gap-4 bg-[#0A1016] border border-white/10 rounded-md p-4">
                <div>
                  <div className="text-[11px] text-[#AAB6C4]">Offres en ligne en TTA</div>
                  <div className="mt-0.5 font-mono text-3xl font-semibold text-[#5EEAD4] tabular-nums">
                    {ANAPEC_JOB_SNAPSHOT.ttaOffers}
                  </div>
                  <div className="text-[11px] text-[#AAB6C4] mt-0.5 tabular-nums">
                    sur {ANAPEC_JOB_SNAPSHOT.moroccoTotalOffers.toLocaleString('fr-FR')} au Maroc
                  </div>
                </div>
                <div className="border-l border-white/10 pl-4">
                  <div className="text-[11px] text-[#AAB6C4]">Part nationale de la région</div>
                  <div className="mt-0.5 font-mono text-3xl font-semibold text-[#F2F0EA] tabular-nums">
                    {formatNumberFr(ttaJobSharePct)}&nbsp;%
                  </div>
                  <div className="text-[11px] text-[#AAB6C4] mt-0.5 tabular-nums">
                    0,75 offre pour 1&nbsp;000 actifs en TTA
                  </div>
                </div>
              </div>

              {/* Regional Ranking Bars */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs text-[#AAB6C4]">
                  <span className="font-medium text-[#F2F0EA]">
                    Classement régional : offres pour 1&nbsp;000 actifs
                  </span>
                  <span className="text-[11px]">Population active HCP</span>
                </div>
                <div className="space-y-2">
                  {jobRankings.map((r) => {
                    const widthPct = (r.per1000 / maxJobPer1000) * 100;
                    return (
                      <div key={r.regionName} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span
                            className={
                              r.isTta ? 'font-semibold text-[#5EEAD4]' : 'text-[#F2F0EA]'
                            }
                          >
                            {r.regionName}
                          </span>
                          <span className="font-mono text-xs text-[#AAB6C4] tabular-nums">
                            {formatNumberFr(r.per1000, 2)} / 1&nbsp;000 ({r.offersCount.toLocaleString('fr-FR')})
                          </span>
                        </div>
                        <div className="h-2 w-full bg-[#111C26] rounded-xs overflow-hidden">
                          <div
                            className={`h-full ${r.isTta ? 'bg-[#0F5C5E]' : 'bg-[#475569]'}`}
                            style={{ width: `${widthPct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="pt-2 border-t border-white/10 flex items-center justify-between text-[11px] text-[#AAB6C4]">
              <span>Évolution hebdomadaire : historique en construction (relevé quotidien)</span>
              <span>Source : ANAPEC</span>
            </div>
          </article>
        )}

        {/* ================================================================
            5. JOURS D'EAU EN RÉSERVE
           ================================================================ */}
        {showCard('Calcul') && (
          <article className="bg-[#0D151D] border border-white/10 rounded-lg p-5 sm:p-6 flex flex-col justify-between gap-4">
            <div className="space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-white/10">
                <div>
                  <div className="text-xs text-[#AAB6C4]">
                    <span>05. Calcul</span>
                    <span className="mx-1.5 text-[#8290A0]" aria-hidden="true">·</span>
                    <span>Fiabilité : bonne, à valider par barrage</span>
                  </div>
                  <h2 className="font-serif text-xl font-medium text-[#F2F0EA] mt-0.5">
                    Jours d&apos;eau en réserve
                  </h2>
                  <p className="text-xs text-[#AAB6C4] mt-0.5">
                    Barrages Maa Dialna ({activeWater.snapshotDate}) × Eau potable livrée HCP
                  </p>
                </div>

                <select
                  aria-label="Zone d'alimentation en eau"
                  value={selectedWaterZone}
                  onChange={(e) => setSelectedWaterZone(e.target.value as WaterZoneId)}
                  className="text-xs font-medium bg-[#0A1016] border border-white/10 rounded-md px-2.5 py-1.5 text-[#F2F0EA] cursor-pointer"
                >
                  {WATER_ZONES.map((z) => (
                    <option key={z.id} value={z.id}>
                      {z.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* Gauge 0 - 365+ days */}
              <div className="bg-[#0A1016] border border-white/10 rounded-md p-4 space-y-2.5">
                <div className="flex items-baseline justify-between gap-2">
                  <div>
                    <span className="font-mono text-2xl sm:text-3xl font-semibold text-[#5EEAD4] tabular-nums">
                      ≈ {Math.round(activeWaterCalc.days)} jours
                    </span>
                    <span className="text-xs text-[#AAB6C4] ml-2">
                      d&apos;eau potable (environ {formatNumberFr(activeWaterCalc.monthsApprox, 1)} mois)
                    </span>
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="h-3 w-full bg-[#263442] rounded-xs overflow-hidden">
                    <div
                      className={`h-full transition-all duration-200 ${
                        activeWaterCalc.days < 180 ? 'bg-[#B4690E]' : 'bg-[#0F5C5E]'
                      }`}
                      style={{ width: `${Math.min(100, (activeWaterCalc.days / 365) * 100)}%` }}
                    />
                  </div>
                  <div className="flex justify-between text-[10px] font-mono text-[#AAB6C4] tabular-nums">
                    <span>0 jour</span>
                    <span>180 j (6 mois)</span>
                    <span>365+ j (1 an)</span>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 pt-1 text-xs tabular-nums">
                  <div>
                    <span className="text-[#AAB6C4]">Réserve retenue : </span>
                    <strong className="font-mono text-[#F2F0EA]">
                      {formatNumberFr(activeWater.reserveMm3, 2)} Mm³
                    </strong>
                  </div>
                  <div>
                    <span className="text-[#AAB6C4]">Besoin estimé : </span>
                    <strong className="font-mono text-[#F2F0EA]">
                      {Math.round(activeWaterCalc.dailyNeedM3).toLocaleString('fr-FR')} m³/jour
                    </strong>
                  </div>
                </div>
                <div className="text-[11px] text-[#AAB6C4]">{activeWater.damsLabel}</div>
              </div>

              {/* Split: Daily Maa Dialna curve + Sentinel-2 Nov surface bars */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
                <div>
                  <div className="text-[11px] font-medium text-[#F2F0EA] mb-1.5">
                    Réserve quotidienne (depuis fin oct. 2026)
                  </div>
                  <WaterDailySparkline series={activeWater.dailyReserveSeries} />
                </div>

                <div>
                  <div className="text-[11px] font-medium text-[#F2F0EA] mb-1.5">
                    {activeWater.sentinelDamName}
                  </div>
                  <div className="space-y-1.5">
                    {activeWater.sentinelNovemberShare.map((s) => (
                      <div key={s.year} className="flex items-center gap-2 text-[11px] tabular-nums">
                        <span className="font-mono text-[#AAB6C4] w-9">{s.year}</span>
                        <div className="flex-1 h-2 bg-[#111C26] rounded-xs overflow-hidden">
                          <div
                            className={`h-full ${
                              s.year === 2026
                                ? 'bg-[#0F5C5E]'
                                : s.pct < 45
                                ? 'bg-[#B4690E]'
                                : 'bg-[#6FA8A9]'
                            }`}
                            style={{ width: `${s.pct}%` }}
                          />
                        </div>
                        <span className="font-mono text-[#F2F0EA] w-8 text-right">{s.pct}&nbsp;%</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            <div className="pt-2 border-t border-white/10 text-[11px] text-[#AAB6C4]">
              {activeWater.validationStatus} · Sentinel-2 suit la surface du lac (tendance, hors
              volume exact).
            </div>
          </article>
        )}

        {/* ================================================================
            6. RÉCOLTE AVANT L'HEURE
           ================================================================ */}
        {showCard('Estimation') && (
          <article className="bg-[#0D151D] border border-white/10 rounded-lg p-5 sm:p-6 flex flex-col justify-between gap-4">
            <div className="space-y-4">
              <div className="flex items-start justify-between gap-3 pb-3 border-b border-white/10">
                <div>
                  <div className="text-xs text-[#AAB6C4]">
                    <span>06. Estimation</span>
                    <span className="mx-1.5 text-[#8290A0]" aria-hidden="true">·</span>
                    <span>Fiabilité : moyenne (r = 0,82 · −19 % erreur)</span>
                  </div>
                  <h2 className="font-serif text-xl font-medium text-[#F2F0EA] mt-0.5">
                    Récolte avant l&apos;heure
                  </h2>
                  <p className="text-xs text-[#AAB6C4] mt-0.5">
                    Céréales, {CEREAL_CAMPAIGN_INFO.campaignLabel.toLowerCase()} · Pluie CHIRPS
                    nov–mars × Rendement HCP
                  </p>
                </div>
              </div>

              {/* Region vs Selected Province Summary */}
              <div className="grid grid-cols-2 gap-4 bg-[#0A1016] border border-white/10 rounded-md p-3.5 tabular-nums">
                <div>
                  <div className="text-[11px] text-[#AAB6C4]">Région TTA</div>
                  <div className="font-mono text-2xl font-semibold text-[#FBBF24]">
                    ≈ {formatNumberFr(CEREAL_CAMPAIGN_INFO.regionEstimatedQxHa)} qx/ha
                  </div>
                  <div className="text-[11px] text-[#AAB6C4]">
                    moyenne : {formatNumberFr(CEREAL_CAMPAIGN_INFO.regionAverageQxHa)} qx/ha
                  </div>
                </div>
                <div className="border-l border-white/10 pl-4">
                  <div className="text-[11px] text-[#AAB6C4]">
                    {activeCerealDetail.provinceName} (cliquer carte)
                  </div>
                  <div className="font-mono text-2xl font-semibold text-[#F2F0EA]">
                    ≈ {formatNumberFr(activeCerealDetail.estimatedYield)} qx/ha
                  </div>
                  <div className="text-[11px] text-[#AAB6C4]">
                    moy. {formatNumberFr(activeCerealDetail.avgYieldQxHa)} · pluie{' '}
                    {formatPercentFr(activeCerealDetail.rainDeviationPct, 0)}
                  </div>
                </div>
              </div>

              {/* Map + Historical HCP/Estimation Curve */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
                <div className="bg-[#0A1016] border border-white/10 rounded-md p-2">
                  <svg
                    viewBox="120 95 585 405"
                    className="w-full h-auto"
                    role="img"
                    aria-label="Carte provinciale de l'écart pluviométrique et rendement céréalier estimé"
                  >
                    {PROVINCES.map((prov) => {
                      const stat = cerealResults.find((c) => c.provinceId === prov.id);
                      const dev = stat?.rainDeviationPct ?? -14;
                      const isSel = selectedCerealProvince === prov.id;
                      const fill =
                        dev <= -17
                          ? '#B4690E'
                          : dev <= -14
                          ? '#D99B4E'
                          : dev <= -12
                          ? '#9CC3C3'
                          : '#2B7A7C';
                      return (
                        <g
                          key={prov.id}
                          onClick={() => setSelectedCerealProvince(prov.id)}
                          className="cursor-pointer"
                        >
                          <path
                            d={prov.path}
                            fill={fill}
                            stroke={isSel ? '#F2F0EA' : '#0A1016'}
                            strokeWidth={isSel ? 2.6 : 1.4}
                          />
                          <text
                            x={prov.labelPos[0]}
                            y={prov.labelPos[1]}
                            textAnchor="middle"
                            fontSize="9.5"
                            fontWeight="600"
                            fill="#F2F0EA"
                            pointerEvents="none"
                          >
                            {prov.name.split('-')[0]}
                          </text>
                          <text
                            x={prov.labelPos[0]}
                            y={prov.labelPos[1] + 12}
                            textAnchor="middle"
                            fontSize="9"
                            fontFamily="IBM Plex Mono, monospace"
                            fill="#F2F0EA"
                            pointerEvents="none"
                          >
                            {stat ? `${formatNumberFr(stat.estimatedYield, 0)} qx` : ''}
                          </text>
                        </g>
                      );
                    })}
                  </svg>
                </div>

                <div>
                  <div className="text-[11px] font-medium text-[#F2F0EA] mb-1">
                    Rendement régional (10 campagnes : HCP vs estimation)
                  </div>
                  <CerealValidationChart series={CEREAL_HISTORICAL_SERIES} />
                </div>
              </div>
            </div>

            <div className="pt-2 border-t border-white/10 text-[11px] text-[#AAB6C4]">
              {CEREAL_CAMPAIGN_INFO.outOfBoundsNote}
            </div>
          </article>
        )}

        {/* ================================================================
            7. TERRES CONSOMMÉES PAR LA VILLE (FULL-WIDTH ROW)
           ================================================================ */}
        {showCard('Calcul') && (
          <article className="lg:col-span-2 bg-[#0D151D] border border-white/10 rounded-lg p-5 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-white/10">
              <div>
                <div className="text-xs text-[#AAB6C4]">
                  <span>07. Calcul (Indicateur ONU 11.3.1)</span>
                  <span className="mx-1.5 text-[#8290A0]" aria-hidden="true">·</span>
                  <span>Fiabilité : bonne pour la tendance</span>
                </div>
                <h2 className="font-serif text-xl font-medium text-[#F2F0EA] mt-0.5">
                  Terres consommées par la ville (évolution sur 10 ans)
                </h2>
                <p className="text-xs text-[#AAB6C4] mt-0.5">
                  Surface bâtie satellite GHSL (2015–2025) × Recensements RGPH 2014 et 2024 du HCP,
                  par commune et par province
                </p>
              </div>

              <div className="text-right text-xs tabular-nums">
                <div className="text-[#AAB6C4]">Région TTA (moyenne 10 ans)</div>
                <div className="font-mono font-semibold text-[#5EEAD4]">
                  +{formatNumberFr(landRegionStats.builtAnnualPct, 2)}&nbsp;%/an bâti · +
                  {formatNumberFr(landRegionStats.popAnnualPct, 2)}&nbsp;%/an pop. · Ratio ≈{' '}
                  {formatNumberFr(landRegionStats.ratio ?? 1, 2)} (équilibre)
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Left: Commune & Province Map */}
              <div className="lg:col-span-5 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-[#F2F0EA]">
                    Carte des communes (écart bâti / population)
                  </span>
                  {selectedLandProvince && (
                    <button
                      type="button"
                      onClick={() => setSelectedLandProvince(null)}
                      className="text-[#5EEAD4] hover:underline cursor-pointer"
                    >
                      Toutes les communes
                    </button>
                  )}
                </div>

                <div className="bg-[#0A1016] border border-white/10 rounded-md p-2">
                  <svg
                    viewBox="120 95 585 405"
                    className="w-full h-auto"
                    role="img"
                    aria-label="Carte de consommation des terres par commune et province"
                  >
                    {PROVINCES.map((prov) => {
                      const st = landProvinceStats.find((p) => p.provinceId === prov.id);
                      const isSel = selectedLandProvince === prov.id;
                      const fill =
                        st?.regime === 'densification'
                          ? '#D5EAE9'
                          : st?.regime === 'baisse-pop'
                          ? '#F5E1E4'
                          : st?.regime === 'etalement'
                          ? '#F5E8D6'
                          : '#263442';
                      return (
                        <path
                          key={prov.id}
                          d={prov.path}
                          fill={fill}
                          stroke={isSel ? '#5EEAD4' : '#0A1016'}
                          strokeWidth={isSel ? 2.4 : 1.4}
                          className="cursor-pointer"
                          onClick={() =>
                            setSelectedLandProvince((prev) =>
                              prev === prov.id ? null : prov.id
                            )
                          }
                        />
                      );
                    })}

                    {visibleCommunes.map((cm) => {
                      const ratio =
                        cm.popPct10y > 0 ? cm.builtPct10y / cm.popPct10y : null;
                      const dotFill =
                        cm.popPct10y <= 0
                          ? '#9F1239'
                          : ratio !== null && ratio < 0.85
                          ? '#5EEAD4'
                          : '#B4690E';
                      return (
                        <g key={cm.id}>
                          <circle
                            cx={cm.x}
                            cy={cm.y}
                            r={selectedLandProvince ? 6 : 4.8}
                            fill={dotFill}
                            stroke="#FFFFFF"
                            strokeWidth="1.2"
                          >
                            <title>
                              {`${cm.name} : bâti +${cm.builtPct10y} %, population ${
                                cm.popPct10y >= 0 ? '+' : ''
                              }${cm.popPct10y} %`}
                            </title>
                          </circle>
                          <text
                            x={cm.x}
                            y={cm.y - 8}
                            textAnchor="middle"
                            fontSize={selectedLandProvince ? '10.5' : '9'}
                            fontWeight="700"
                            fill="#0A1016"
                            stroke="#F8FAFC"
                            strokeWidth="2.5"
                            strokeLinejoin="round"
                            paintOrder="stroke"
                            pointerEvents="none"
                          >
                            {cm.name.split(' ')[0].split('/')[0]}
                            <title>{cm.name}</title>
                          </text>
                        </g>
                      );
                    })}
                  </svg>
                </div>

                <div className="flex flex-wrap items-center gap-4 text-[11px] text-[#AAB6C4]">
                  <span>
                    <span className="inline-block w-2.5 h-2.5 rounded-full bg-[#0F5C5E] mr-1 align-middle" />
                    Densification (ratio &lt; 0,85)
                  </span>
                  <span>
                    <span className="inline-block w-2.5 h-2.5 rounded-full bg-[#B4690E] mr-1 align-middle" />
                    Étalement (ratio &gt; 1,15)
                  </span>
                  <span>
                    <span className="inline-block w-2.5 h-2.5 rounded-full bg-[#9F1239] mr-1 align-middle" />
                    Pop. en baisse (sans ratio)
                  </span>
                </div>
              </div>

              {/* Right: Dual Bars by Province (Bâti vs Population over 10y) */}
              <div className="lg:col-span-7 space-y-3">
                <div className="flex items-center justify-between text-xs text-[#AAB6C4]">
                  <span className="font-medium text-[#F2F0EA]">
                    Bâti GHSL vs Population RGPH par province (sur 10 ans)
                  </span>
                  <div className="flex items-center gap-3 text-[11px]">
                    <span className="inline-flex items-center gap-1">
                      <span className="w-2.5 h-2 bg-[#263442] inline-block" /> Bâti
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="w-2.5 h-2 bg-[#0F5C5E] inline-block" /> Population
                    </span>
                  </div>
                </div>

                <div className="divide-y divide-white/[.07] border border-white/10 rounded-md">
                  {landProvinceStats.map((prov) => {
                    const isSel = selectedLandProvince === prov.provinceId;
                    const maxBar = 42; // Max % for bar scale (Tanger +40%)
                    return (
                      <div
                        key={prov.id}
                        onClick={() =>
                          prov.provinceId &&
                          setSelectedLandProvince((prev) =>
                            prev === prov.provinceId ? null : prov.provinceId!
                          )
                        }
                        className={`p-3 cursor-pointer transition-colors ${
                          isSel ? 'bg-[#0A1016]' : 'hover:bg-[#0A1016]/70'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs mb-1.5">
                          <span className="font-semibold text-[#F2F0EA]">{prov.name}</span>
                          <span className="font-mono text-[11px] text-[#AAB6C4] tabular-nums">
                            {prov.ratio !== null ? (
                              <>
                                Ratio ≈{' '}
                                <strong
                                  className={
                                    prov.regime === 'densification'
                                      ? 'text-[#5EEAD4]'
                                      : prov.regime === 'etalement'
                                      ? 'text-[#FBBF24]'
                                      : 'text-[#F2F0EA]'
                                  }
                                >
                                  {formatNumberFr(prov.ratio, 1)}
                                </strong>{' '}
                                ({prov.regime === 'densification' ? 'densification' : prov.regime === 'etalement' ? 'étalement' : 'équilibre'})
                              </>
                            ) : (
                              <strong className="text-[#9F1239]">
                                Bâti +, pop. en baisse (sans ratio)
                              </strong>
                            )}
                          </span>
                        </div>

                        <div className="space-y-1">
                          <div className="flex items-center gap-2 text-[11px] tabular-nums">
                            <span className="w-16 text-[#AAB6C4]">bâti</span>
                            <div className="flex-1 h-2 bg-[#111C26] rounded-xs overflow-hidden">
                              <div
                                className="h-full bg-[#263442]"
                                style={{
                                  width: `${Math.min(100, (prov.builtTotalPct / maxBar) * 100)}%`,
                                }}
                              />
                            </div>
                            <span className="w-12 text-right font-mono text-[#F2F0EA]">
                              +{Math.round(prov.builtTotalPct)}&nbsp;%
                            </span>
                          </div>

                          <div className="flex items-center gap-2 text-[11px] tabular-nums">
                            <span className="w-16 text-[#AAB6C4]">pop.</span>
                            <div className="flex-1 h-2 bg-[#111C26] rounded-xs overflow-hidden">
                              <div
                                className={`h-full ${
                                  prov.popTotalPct < 0 ? 'bg-[#9F1239]' : 'bg-[#0F5C5E]'
                                }`}
                                style={{
                                  width: `${Math.min(
                                    100,
                                    (Math.abs(prov.popTotalPct) / maxBar) * 100
                                  )}%`,
                                }}
                              />
                            </div>
                            <span
                              className={`w-12 text-right font-mono ${
                                prov.popTotalPct < 0 ? 'text-[#9F1239]' : 'text-[#5EEAD4]'
                              }`}
                            >
                              {prov.popTotalPct >= 0 ? '+' : ''}
                              {Math.round(prov.popTotalPct)}&nbsp;%
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </article>
        )}

        {/* ================================================================
            8. CHANTIERS PUBLICS ANNONCÉS
           ================================================================ */}
        {showCard('Calcul') && (
          <article className="bg-[#0D151D] border border-white/10 rounded-lg p-5 sm:p-6 flex flex-col justify-between gap-4">
            <div className="space-y-4">
              <div className="flex items-start justify-between gap-3 pb-3 border-b border-white/10">
                <div>
                  <div className="text-xs text-[#AAB6C4]">
                    <span>08. Calcul</span>
                    <span className="mx-1.5 text-[#8290A0]" aria-hidden="true">·</span>
                    <span>Fiabilité : bonne pour le comptage, historique à construire</span>
                  </div>
                  <h2 className="font-serif text-xl font-medium text-[#F2F0EA] mt-0.5">
                    Chantiers publics annoncés
                  </h2>
                  <p className="text-xs text-[#AAB6C4] mt-0.5">
                    Appels d&apos;offres ouverts le {PROCUREMENT_SUMMARY.dateLabel} · Portail
                    marchés publics × Population HCP
                  </p>
                </div>
              </div>

              {/* KPI Strip */}
              <div className="grid grid-cols-3 gap-3 bg-[#0A1016] border border-white/10 rounded-md p-3.5 tabular-nums">
                <div>
                  <div className="text-[11px] text-[#AAB6C4]">Appels d&apos;offres</div>
                  <div className="font-mono text-xl font-semibold text-[#F2F0EA]">
                    {PROCUREMENT_SUMMARY.totalTenders}
                  </div>
                </div>
                <div className="border-l border-white/10 pl-3">
                  <div className="text-[11px] text-[#AAB6C4]">Montant estimé</div>
                  <div className="font-mono text-xl font-semibold text-[#5EEAD4]">
                    {formatNumberFr(PROCUREMENT_SUMMARY.totalAmountBdh, 2)} Md DH
                  </div>
                </div>
                <div className="border-l border-white/10 pl-3">
                  <div className="text-[11px] text-[#AAB6C4]">Part travaux</div>
                  <div className="font-mono text-xl font-semibold text-[#F2F0EA]">
                    {PROCUREMENT_SUMMARY.travauxSharePct}&nbsp;%
                  </div>
                </div>
              </div>

              {/* Map + Ranked DH per capita Bars */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
                <div className="bg-[#0A1016] border border-white/10 rounded-md p-2">
                  <svg
                    viewBox="120 95 585 405"
                    className="w-full h-auto"
                    role="img"
                    aria-label="Carte des appels d'offres par habitant par province"
                  >
                    {PROVINCES.map((prov) => {
                      const stat = procurementStats.find((p) => p.provinceId === prov.id);
                      const dh = stat?.dhPerCapita ?? 0;
                      const isSel = selectedProcurementProvince === prov.id;
                      const fill =
                        dh >= 800
                          ? '#0B4648'
                          : dh >= 500
                          ? '#5EEAD4'
                          : dh >= 260
                          ? '#5B9A9B'
                          : '#D6D0C4';
                      return (
                        <g
                          key={prov.id}
                          onClick={() => setSelectedProcurementProvince(prov.id)}
                          className="cursor-pointer"
                        >
                          <path
                            d={prov.path}
                            fill={fill}
                            stroke={isSel ? '#F2F0EA' : '#0A1016'}
                            strokeWidth={isSel ? 2.6 : 1.4}
                          />
                          <text
                            x={prov.labelPos[0]}
                            y={prov.labelPos[1]}
                            textAnchor="middle"
                            fontSize="9.5"
                            fontWeight="600"
                            fill={dh >= 500 ? '#FFFFFF' : '#F2F0EA'}
                            pointerEvents="none"
                          >
                            {prov.name.split('-')[0]}
                          </text>
                          <text
                            x={prov.labelPos[0]}
                            y={prov.labelPos[1] + 12}
                            textAnchor="middle"
                            fontSize="9"
                            fontFamily="IBM Plex Mono, monospace"
                            fill={dh >= 500 ? '#E6F1F1' : '#F2F0EA'}
                            pointerEvents="none"
                          >
                            {Math.round(dh)} DH
                          </text>
                        </g>
                      );
                    })}
                  </svg>
                </div>

                <div className="space-y-2">
                  <div className="text-[11px] font-medium text-[#F2F0EA]">
                    DH par habitant (moy. régionale : {PROCUREMENT_SUMMARY.avgDhPerCapita} DH)
                  </div>
                  {procurementStats.slice(0, 6).map((p) => {
                    const isSel = p.provinceId === selectedProcurementProvince;
                    return (
                      <button
                        key={p.provinceId}
                        type="button"
                        onClick={() => setSelectedProcurementProvince(p.provinceId)}
                        className={`w-full text-left space-y-0.5 cursor-pointer ${
                          isSel ? 'opacity-100' : 'opacity-85 hover:opacity-100'
                        }`}
                      >
                        <div className="flex justify-between text-[11px] tabular-nums">
                          <span className={isSel ? 'font-semibold text-[#5EEAD4]' : 'text-[#F2F0EA]'}>
                            {p.provinceName}
                          </span>
                          <span className="font-mono text-[#F2F0EA]">
                            {Math.round(p.dhPerCapita)} DH · {p.tendersCount} AO
                          </span>
                        </div>
                        <div className="h-2 w-full bg-[#111C26] rounded-xs overflow-hidden">
                          <div
                            className={`h-full ${isSel ? 'bg-[#0F5C5E]' : 'bg-[#6FA8A9]'}`}
                            style={{ width: `${Math.min(100, (p.dhPerCapita / 960) * 100)}%` }}
                          />
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Selected province concentration readout + daily sparkline */}
              <div className="bg-[#0A1016] border border-white/10 rounded-md p-3 flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
                <div>
                  <strong className="text-[#F2F0EA]">{activeProcurementDetail.provinceName} :</strong>{' '}
                  <span className="font-mono text-[#5EEAD4]">
                    {Math.round(activeProcurementDetail.tendersPer100k)} AO / 100&nbsp;000 hab.
                  </span>{' '}
                  <span className="text-[#AAB6C4]">
                    · 1er projet = {activeProcurementDetail.largestProjectSharePct}&nbsp;% du montant
                    {activeProcurementDetail.largestProjectNote
                      ? ` (${activeProcurementDetail.largestProjectNote})`
                      : ''}
                  </span>
                </div>
                
              </div>
            </div>

            <div className="pt-2 border-t border-white/10 flex items-center justify-between text-[11px] text-[#AAB6C4] tabular-nums">
              <span>Photo quotidienne (portail sans archive) · Fournitures 10 %, Services 5 %, Études 3 %</span>
              <span>Relevé : {PROCUREMENT_SUMMARY.totalTenders} AO</span>
            </div>
          </article>
        )}

        {/* ================================================================
            9. L'ÉPARGNE PRÊTÉE SUR PLACE
           ================================================================ */}
        {showCard('Calcul') && (
          <article className="bg-[#0D151D] border border-white/10 rounded-lg p-5 sm:p-6 flex flex-col justify-between gap-4">
            <div className="space-y-4">
              <div className="flex items-start justify-between gap-3 pb-3 border-b border-white/10">
                <div>
                  <div className="text-xs text-[#AAB6C4]">
                    <span>09. Calcul officiel</span>
                    <span className="mx-1.5 text-[#8290A0]" aria-hidden="true">·</span>
                    <span>Fiabilité : très bonne (4 mois de retard)</span>
                  </div>
                  <h2 className="font-serif text-xl font-medium text-[#F2F0EA] mt-0.5">
                    L&apos;épargne prêtée sur place
                  </h2>
                  <p className="text-xs text-[#AAB6C4] mt-0.5">
                    Crédits accordés pour 100 DH déposés · {BANKING_REGION_SUMMARY.dateLabel} ·
                    Bank Al-Maghrib × HCP
                  </p>
                </div>
              </div>

              {/* 4 Banking Zones Cards */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {bankingZonesCalc.map((z) => {
                  const isActive = z.targetCityId === selectedCity;
                  return (
                    <div
                      key={z.id}
                      onClick={() => z.targetCityId && handleCitySelect(z.targetCityId)}
                      className={`p-3 rounded-md border transition-colors ${
                        z.targetCityId ? 'cursor-pointer' : ''
                      } ${
                        isActive
                          ? 'bg-[#0A1016] border-[#2DD4BF]'
                          : 'bg-[#0D151D] border-white/10 hover:bg-[#0A1016]'
                      }`}
                    >
                      <div className="text-xs font-semibold text-[#F2F0EA]">{z.name}</div>
                      <div className="mt-1 font-mono text-2xl font-semibold text-[#5EEAD4] tabular-nums">
                        {Math.round(z.ratio2026)} DH
                      </div>
                      <div className="text-[11px] text-[#AAB6C4] font-mono tabular-nums mt-0.5">
                        {formatNumberFr(z.creditsBDh, 1)} / {formatNumberFr(z.depositsBDh, 1)} Md
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Benchmark Strip */}
              <div className="bg-[#0A1016] border border-white/10 rounded-md p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs tabular-nums">
                <div>
                  <span className="text-[#AAB6C4]">Région (4 zones) : </span>
                  <strong className="font-mono text-[#5EEAD4]">
                    {Math.round(regionCreditRatio2026)} DH
                  </strong>{' '}
                  <span className="text-[#AAB6C4]">
                    ({BANKING_REGION_SUMMARY.regionRatio2014} en 2014)
                  </span>
                </div>
                <div>
                  <span className="text-[#AAB6C4]">Maroc hors Casa-Rabat : </span>
                  <strong className="font-mono text-[#F2F0EA]">
                    {BANKING_REGION_SUMMARY.moroccoExCasaRabatRatio} DH
                  </strong>
                </div>
                <div>
                  <span className="text-[#AAB6C4]">Dépôts/hab. : </span>
                  <strong className="font-mono text-[#F2F0EA]">
                    {BANKING_REGION_SUMMARY.depositsPerCapitaDh.toLocaleString('fr-FR')} DH
                  </strong>
                </div>
              </div>

              {/* 2014 - 2026 Historical Curve */}
              <BankingRatioChart series={BANKING_REGION_SUMMARY.historicalSeries} />
            </div>

            <div className="pt-2 border-t border-white/10 text-[11px] text-[#AAB6C4]">
              Hausse saisonnière des dépôts observée en août à Tétouan et Al Hoceïma lors du retour
              des MRE.
            </div>
          </article>
        )}
      </div>

      {/* ================================================================
          BOTTOM SECTION: FIABILITÉ FACE AUX CHIFFRES DU HCP
         ================================================================ */}
      <section className="rounded-2xl border border-white/10 bg-[#0D151D] p-5 text-[#F2F0EA] sm:p-6 space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3 pb-3 border-b border-white/10">
          <div>
            <h2 className="font-serif text-xl font-medium text-white">
              Fiabilité : nos estimations face aux chiffres du HCP
            </h2>
            <p className="text-xs text-[#AAB6C4] mt-0.5">
              Transparence des 9 croisements entre signaux rapides / satellites et séries officielles
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-[10px]"><span className="rounded-full border border-teal-300/20 bg-teal-300/10 px-2.5 py-1.5 text-teal-200">{INDICATORS_RELIABILITY_MATRIX.length} indicateurs suivis</span><input value={evidenceSearch} onChange={(event) => setEvidenceSearch(event.target.value)} aria-label="Rechercher indicateur ou source" placeholder="Filtrer indicateurs…" className="w-48 rounded-lg border border-white/10 bg-[#091018] px-3 py-2 text-xs text-white placeholder:text-slate-500" /></div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[1000px] text-left border-collapse text-xs">
            <thead>
              <tr className="sticky top-0 border-b border-white/10 bg-[#111C26] text-[#AAB6C4]">
                <th className="py-2.5 px-3 font-medium">Indicateur</th>
                <th className="py-2.5 px-3 font-medium">Source rapide ou satellite</th>
                <th className="py-2.5 px-3 font-medium">Donnée HCP</th>
                <th className="py-2.5 px-3 font-medium">Type</th>
                <th className="py-2.5 px-3 font-medium">Méthode de calcul</th>
                <th className="py-2.5 px-3 font-medium">Fiabilité</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[.07]">
              {INDICATORS_RELIABILITY_MATRIX.filter((row) => !evidenceSearch || `${row.title} ${row.fastSource} ${row.hcpSource} ${row.formulaSummary}`.toLocaleLowerCase('fr').includes(evidenceSearch.toLocaleLowerCase('fr'))).map((row) => (
                <tr key={row.num} className="align-top transition hover:bg-[#0D151D]/[.035]">
                  <td className="py-3 px-3 font-medium text-[#F2F0EA] whitespace-nowrap">
                    {row.num}. {row.title}
                  </td>
                  <td className="py-2.5 px-3">
                    <a
                      href={row.fastSourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-teal-300 hover:text-teal-200 hover:underline"
                    >
                      <span>{row.fastSource}</span>
                      <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
                    </a>
                  </td>
                  <td className="py-2.5 px-3">
                    <a
                      href={row.hcpSourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-sky-200 hover:text-white hover:underline"
                    >
                      <span>{row.hcpSource}</span>
                      <ExternalLink className="w-3 h-3 shrink-0 text-[#AAB6C4]" aria-hidden="true" />
                    </a>
                  </td>
                  <td className="py-3 px-3"><span className={`rounded-full border px-2 py-1 text-[10px] ${row.type === 'Prévision' ? 'border-violet-300/20 bg-violet-300/10 text-violet-200' : row.type === 'Estimation' ? 'border-amber-300/20 bg-amber-300/10 text-amber-200' : 'border-sky-300/20 bg-sky-300/10 text-sky-200'}`}>{row.type}</span></td>
                  <td className="py-3 px-3 font-mono text-[10px] leading-relaxed text-[#AAB6C4]">
                    {row.formulaSummary}
                  </td>
                  <td className="py-3 px-3 text-[#E2E8F0]"><span className={`inline-flex max-w-[220px] rounded-lg border px-2.5 py-2 leading-relaxed ${row.reliability.toLocaleLowerCase('fr').includes('construire') || row.reliability.toLocaleLowerCase('fr').includes('valider') ? 'border-amber-300/20 bg-amber-300/[.06] text-amber-100' : row.reliability.toLocaleLowerCase('fr').includes('moyenne') ? 'border-sky-300/20 bg-sky-300/[.06] text-sky-100' : 'border-teal-300/20 bg-teal-300/[.06] text-teal-100'}`}>{row.reliability}</span></td>
                </tr>
              ))}
              {INDICATORS_RELIABILITY_MATRIX.filter((row) => !evidenceSearch || `${row.title} ${row.fastSource} ${row.hcpSource} ${row.formulaSummary}`.toLocaleLowerCase('fr').includes(evidenceSearch.toLocaleLowerCase('fr'))).length === 0 && <tr><td colSpan={6} className="px-3 py-8 text-center text-sm text-slate-400">Aucun résultat.</td></tr>}
            </tbody>
          </table>
        </div>
        <p className="text-[10px] leading-relaxed text-[#8290A0]">La fiabilité se lit avec la méthode et son périmètre : un calcul arithmétique, une estimation et une prévision ne reposent pas sur le même niveau de preuve. Les scores sont propres au test indiqué pour chaque ligne.</p>
      </section>
      </div>
    </main>
  );
};

// ============================================================================
// LOCAL SVG SUB-CHARTS (CLEAN EDITORIAL PRECISION)
// ============================================================================

const FuelNowcastChart: React.FC<{
  city: {
    cityName: string;
    monthlySeries: { label: string; hcpIpc: number | null; estimatedIpc: number }[];
  };
  estimatedLatest: number;
}> = ({ city, estimatedLatest }) => {
  const series = city.monthlySeries.map((pt, idx) =>
    idx === city.monthlySeries.length - 1 ? { ...pt, estimatedIpc: estimatedLatest } : pt
  );

  const w = 520;
  const h = 155;
  const pad = { top: 14, right: 16, bottom: 24, left: 36 };
  const vals = series.flatMap((s) =>
    s.hcpIpc !== null ? [s.hcpIpc, s.estimatedIpc] : [s.estimatedIpc]
  );
  const minV = Math.floor(Math.min(...vals) - 4);
  const maxV = Math.ceil(Math.max(...vals) + 4);
  const sx = (i: number) =>
    pad.left + (i / (series.length - 1)) * (w - pad.left - pad.right);
  const sy = (v: number) =>
    pad.top + ((maxV - v) / Math.max(1, maxV - minV)) * (h - pad.top - pad.bottom);

  const hcpPoints = series
    .map((s, i) => (s.hcpIpc !== null ? { i, v: s.hcpIpc } : null))
    .filter((p): p is { i: number; v: number } => p !== null);

  const hcpPath = hcpPoints
    .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${sx(p.i).toFixed(1)},${sy(p.v).toFixed(1)}`)
    .join(' ');
  const estPath = series
    .map(
      (p, idx) =>
        `${idx === 0 ? 'M' : 'L'} ${sx(idx).toFixed(1)},${sy(p.estimatedIpc).toFixed(1)}`
    )
    .join(' ');

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-[11px] text-[#AAB6C4]">
        <span>IPC carburants · {city.cityName} (nov. 2025 – nov. 2026)</span>
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-4 h-0.5 bg-[#0F5C5E] inline-block" /> HCP officiel
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-4 border-t-2 border-dashed border-amber-300/25 inline-block" />{' '}
            Estimation
          </span>
        </div>
      </div>

      <svg
        viewBox={`0 0 ${w} ${h}`}
        className="w-full h-auto"
        role="img"
        aria-label={`Courbe IPC carburants officiel vs estimation pour ${city.cityName}`}
      >
        {[minV + 6, Math.round((minV + maxV) / 2), maxV - 4].map((tick) => (
          <g key={tick}>
            <line x1={pad.left} y1={sy(tick)} x2={w - pad.right} y2={sy(tick)} stroke="#263442" />
            <text
              x={pad.left - 6}
              y={sy(tick) + 3}
              textAnchor="end"
              fontSize="9"
              fontFamily="IBM Plex Mono, monospace"
              fill="#6B665E"
            >
              {tick}
            </text>
          </g>
        ))}

        <path d={hcpPath} fill="none" stroke="#5EEAD4" strokeWidth="2.2" />
        <path
          d={estPath}
          fill="none"
          stroke="#B4690E"
          strokeWidth="1.9"
          strokeDasharray="4 3"
        />

        {/* Latest un-published point marker */}
        <circle
          cx={sx(series.length - 1)}
          cy={sy(series[series.length - 1].estimatedIpc)}
          r="3.8"
          fill="#B4690E"
        />

        {[0, 4, 8, series.length - 1].map((idx) => (
          <text
            key={series[idx].label}
            x={sx(idx)}
            y={h - 6}
            textAnchor="middle"
            fontSize="9"
            fill="#AAB6C4"
          >
            {series[idx].label}
          </text>
        ))}
      </svg>
    </div>
  );
};

const BrentLagChart: React.FC<{ series: EconomyPageData['costOfLivingData']['BRENT_LAG_SERIES'] }> = ({ series }) => {
  const w = 520;
  const h = 155;
  const pad = { top: 14, right: 34, bottom: 24, left: 36 };
  const sx = (i: number) =>
    pad.left + (i / (series.length - 1)) * (w - pad.left - pad.right);

  const brentVals = series.map((d) => d.brentDhLagged);
  const minB = Math.min(...brentVals) - 30;
  const maxB = Math.max(...brentVals) + 30;
  const syB = (v: number) =>
    pad.top + ((maxB - v) / (maxB - minB)) * (h - pad.top - pad.bottom);

  const ipcPts = series.map((d, i) =>
    d.ipcFuel !== null ? { i, v: d.ipcFuel } : null
  ).filter((p): p is { i: number; v: number } => p !== null);
  const minI = 122;
  const maxI = 178;
  const syI = (v: number) =>
    pad.top + ((maxI - v) / (maxI - minI)) * (h - pad.top - pad.bottom);

  const brentPath = series.map(
    (d, i) => `${i === 0 ? 'M' : 'L'} ${sx(i).toFixed(1)},${syB(d.brentDhLagged).toFixed(1)}`
  ).join(' ');

  const ipcPath = ipcPts
    .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${sx(p.i).toFixed(1)},${syI(p.v).toFixed(1)}`)
    .join(' ');

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-[11px] text-[#AAB6C4]">
        <span>Brent en DH (décalé M−1) vs IPC carburants</span>
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-4 h-0.5 bg-[#0F5C5E] inline-block" /> Brent DH (M−1)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-4 border-t-2 border-dashed border-amber-300/25 inline-block" /> IPC
            carburants
          </span>
        </div>
      </div>

      <svg
        viewBox={`0 0 ${w} ${h}`}
        className="w-full h-auto"
        role="img"
        aria-label="Comparaison Brent en dirhams décalé d'un mois et IPC carburants HCP"
      >
        {[700, 800, 900].map((tick) => (
          <g key={tick}>
            <line x1={pad.left} y1={syB(tick)} x2={w - pad.right} y2={syB(tick)} stroke="#263442" />
            <text
              x={pad.left - 5}
              y={syB(tick) + 3}
              textAnchor="end"
              fontSize="9"
              fontFamily="IBM Plex Mono, monospace"
              fill="#5EEAD4"
            >
              {tick}
            </text>
          </g>
        ))}

        <path d={brentPath} fill="none" stroke="#5EEAD4" strokeWidth="2.1" />
        <path
          d={ipcPath}
          fill="none"
          stroke="#B4690E"
          strokeWidth="1.9"
          strokeDasharray="4 3"
        />

        <circle
          cx={sx(series.length - 1)}
          cy={syB(series[series.length - 1].brentDhLagged)}
          r="3.8"
          fill="#5EEAD4"
        />

        {[0, 3, 6, 9, series.length - 1].map((idx) => (
          <text
            key={series[idx].label}
            x={sx(idx)}
            y={h - 6}
            textAnchor="middle"
            fontSize="9"
            fill="#AAB6C4"
          >
            {series[idx].label}
          </text>
        ))}
      </svg>
    </div>
  );
};

const WaterDailySparkline: React.FC<{ series: { day: string; mm3: number }[] }> = ({ series }) => {
  const w = 240;
  const h = 92;
  const pad = { top: 10, right: 10, bottom: 20, left: 32 };
  const vals = series.map((s) => s.mm3);
  const minV = Math.min(...vals) * 0.96;
  const maxV = Math.max(...vals) * 1.03;
  const sx = (i: number) => pad.left + (i / (series.length - 1)) * (w - pad.left - pad.right);
  const sy = (v: number) =>
    pad.top + ((maxV - v) / Math.max(0.1, maxV - minV)) * (h - pad.top - pad.bottom);

  const path = series
    .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${sx(i).toFixed(1)},${sy(pt.mm3).toFixed(1)}`)
    .join(' ');

  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-auto bg-[#0A1016] border border-white/10 rounded-md">
      <line x1={pad.left} y1={sy(vals[0])} x2={w - pad.right} y2={sy(vals[0])} stroke="#E5E0D6" />
      <text x={pad.left - 4} y={sy(maxV * 0.98) + 4} textAnchor="end" fontSize="8.5" fontFamily="IBM Plex Mono, monospace" fill="#AAB6C4">
        {formatNumberFr(vals[vals.length - 1], 1)}
      </text>
      <text x={pad.left - 4} y={sy(minV * 1.02)} textAnchor="end" fontSize="8.5" fontFamily="IBM Plex Mono, monospace" fill="#AAB6C4">
        {formatNumberFr(vals[0], 1)}
      </text>
      <path d={path} fill="none" stroke="#5EEAD4" strokeWidth="2" />
      <text x={sx(0)} y={h - 5} textAnchor="start" fontSize="8.5" fill="#AAB6C4">
        {series[0].day}
      </text>
      <text x={sx(series.length - 1)} y={h - 5} textAnchor="end" fontSize="8.5" fill="#AAB6C4">
        {series[series.length - 1].day}
      </text>
    </svg>
  );
};

const CerealValidationChart: React.FC<{ series: EconomyPageData['costOfLivingData']['CEREAL_HISTORICAL_SERIES'] }> = ({ series }) => {
  const w = 260;
  const h = 176;
  const pad = { top: 14, right: 12, bottom: 24, left: 30 };
  const minV = 10;
  const maxV = 26;
  const sx = (i: number) =>
    pad.left + (i / (series.length - 1)) * (w - pad.left - pad.right);
  const sy = (v: number) =>
    pad.top + ((maxV - v) / (maxV - minV)) * (h - pad.top - pad.bottom);

  const hcpPts = series.map((d, i) =>
    d.hcpQxHa !== null ? { i, v: d.hcpQxHa } : null
  ).filter((p): p is { i: number; v: number } => p !== null);

  const hcpPath = hcpPts
    .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${sx(p.i).toFixed(1)},${sy(p.v).toFixed(1)}`)
    .join(' ');
  const estPath = series.map(
    (d, i) => `${i === 0 ? 'M' : 'L'} ${sx(i).toFixed(1)},${sy(d.estQxHa).toFixed(1)}`
  ).join(' ');

  return (
    <div className="space-y-1">
      <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-auto">
        {[12, 18, 24].map((tick) => (
          <g key={tick}>
            <line x1={pad.left} y1={sy(tick)} x2={w - pad.right} y2={sy(tick)} stroke="#263442" />
            <text
              x={pad.left - 4}
              y={sy(tick) + 3}
              textAnchor="end"
              fontSize="8.5"
              fontFamily="IBM Plex Mono, monospace"
              fill="#AAB6C4"
            >
              {tick}
            </text>
          </g>
        ))}

        <path d={hcpPath} fill="none" stroke="#5EEAD4" strokeWidth="2" />
        <path
          d={estPath}
          fill="none"
          stroke="#B4690E"
          strokeWidth="1.8"
          strokeDasharray="4 3"
        />

        {[0, 4, 8, series.length - 1].map((idx) => (
          <text
            key={series[idx].campaign}
            x={sx(idx)}
            y={h - 6}
            textAnchor="middle"
            fontSize="8.5"
            fill="#AAB6C4"
          >
            {series[idx].campaign}
          </text>
        ))}
      </svg>

      <div className="flex items-center gap-3 text-[10.5px] text-[#AAB6C4]">
        <span className="inline-flex items-center gap-1">
          <span className="w-3.5 h-0.5 bg-[#0F5C5E] inline-block" /> HCP officiel
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="w-3.5 border-t-2 border-dashed border-amber-300/25 inline-block" />{' '}
          Estimation CHIRPS
        </span>
      </div>
    </div>
  );
};

const BankingRatioChart: React.FC<{ series: EconomyPageData['costOfLivingData']['BANKING_REGION_SUMMARY']['historicalSeries'] }> = ({ series }) => {
  const w = 520;
  const h = 135;
  const pad = { top: 12, right: 16, bottom: 22, left: 36 };
  const minV = 28;
  const maxV = 48;
  const sx = (i: number) => pad.left + (i / (series.length - 1)) * (w - pad.left - pad.right);
  const sy = (v: number) =>
    pad.top + ((maxV - v) / (maxV - minV)) * (h - pad.top - pad.bottom);

  const ttaPath = series
    .map((d, i) => `${i === 0 ? 'M' : 'L'} ${sx(i).toFixed(1)},${sy(d.ttaRatio).toFixed(1)}`)
    .join(' ');
  const marocPath = series
    .map(
      (d, i) => `${i === 0 ? 'M' : 'L'} ${sx(i).toFixed(1)},${sy(d.moroccoExCR).toFixed(1)}`
    )
    .join(' ');

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-[11px] text-[#AAB6C4]">
        <span>Crédits pour 100 DH déposés (2014 – juin 2026)</span>
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-4 h-0.5 bg-[#0F5C5E] inline-block" /> Région TTA
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-4 border-t-2 border-dashed border-[#5C5952] inline-block" /> Maroc
            hors Casa-Rabat
          </span>
        </div>
      </div>

      <svg
        viewBox={`0 0 ${w} ${h}`}
        className="w-full h-auto"
        role="img"
        aria-label="Évolution du ratio crédits sur dépôts de 2014 à 2026"
      >
        {[30, 38, 46].map((tick) => (
          <g key={tick}>
            <line x1={pad.left} y1={sy(tick)} x2={w - pad.right} y2={sy(tick)} stroke="#263442" />
            <text
              x={pad.left - 6}
              y={sy(tick) + 3}
              textAnchor="end"
              fontSize="9"
              fontFamily="IBM Plex Mono, monospace"
              fill="#AAB6C4"
            >
              {tick}
            </text>
          </g>
        ))}

        <path d={ttaPath} fill="none" stroke="#5EEAD4" strokeWidth="2.2" />
        <path
          d={marocPath}
          fill="none"
          stroke="#8290A0"
          strokeWidth="1.8"
          strokeDasharray="4 3"
        />

        {series.map((d, i) => (
          <text
            key={d.year}
            x={sx(i)}
            y={h - 5}
            textAnchor="middle"
            fontSize="9"
            fill="#AAB6C4"
          >
            {d.year}
          </text>
        ))}
      </svg>
    </div>
  );
};
