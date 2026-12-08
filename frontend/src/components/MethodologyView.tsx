import React, { useMemo } from 'react';
import { METHODOLOGY_SOURCES, MONTHLY_SERIES, PILLAR_LIST } from '../data/ttaData';
import { formatNumberFr } from '../utils/formatters';

export const MethodologyView: React.FC = () => {
  // Compute quarterly pairs (IAR-TTA vs HCP) from Q1 2019 to Q2 2025 for validation scatter
  const scatterPoints = useMemo(() => {
    const pts: { label: string; iar: number; hcp: number }[] = [];
    for (let i = 0; i < MONTHLY_SERIES.length; i += 3) {
      const slice = MONTHLY_SERIES.slice(i, i + 3);
      if (slice.length < 3 || slice.some((s) => s.hcpGdp === null)) continue;
      const avgIar = slice.reduce((acc, s) => acc + s.iar, 0) / 3;
      const avgHcp = slice.reduce((acc, s) => acc + (s.hcpGdp ?? 0), 0) / 3;
      const q = Math.floor(slice[0].month / 3) + 1;
      pts.push({
        label: `T${q} ${slice[0].year}`,
        iar: Number(avgIar.toFixed(1)),
        hcp: Number(avgHcp.toFixed(1)),
      });
    }
    return pts;
  }, []);

  // Scatter dimensions
  const w = 380;
  const h = 280;
  const pad = { top: 20, right: 20, bottom: 36, left: 44 };
  const minAx = 82;
  const maxAx = 118;
  const sx = (v: number) => pad.left + ((v - minAx) / (maxAx - minAx)) * (w - pad.left - pad.right);
  const sy = (v: number) => pad.top + ((maxAx - v) / (maxAx - minAx)) * (h - pad.top - pad.bottom);

  return (
    <main className="max-w-[1160px] mx-auto px-4 sm:px-8 py-8 sm:py-10 space-y-10">
      {/* Header */}
      <section className="pb-6 border-b border-[#E2DDD2] space-y-2">
        <div className="text-xs text-[#5C5952] font-medium">
          Note méthodologique · Transparence statistique · Référentiel TTA
        </div>
        <h1 className="font-serif text-3xl sm:text-4xl font-medium text-[#1A1917]">
          Méthodologie, pondérations et validation HCP
        </h1>
        <p className="text-sm sm:text-[15px] text-[#5C5952] max-w-3xl leading-relaxed">
          L&apos;Observatoire TTA transforme des signaux physiques quotidiens et mensuels en un indice
          économique régional reproductible, étalonné sur les comptes régionaux officiels du Haut-Commissariat au Plan.
        </p>
      </section>

      {/* 01. Validation économétrique + Construction */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Index construction */}
        <div className="lg:col-span-7 space-y-6">
          <div>
            <h2 className="font-serif text-xl font-medium text-[#1A1917]">
              01. Construction de l&apos;indice IAR-TTA
            </h2>
            <p className="text-sm text-[#5C5952] mt-1 leading-relaxed">
              Chaque source prise isolément comporte du bruit météorologique ou saisonnier. L&apos;agrégation
              suit une chaîne standardisée en quatre étapes :
            </p>
          </div>

          <div className="bg-white border border-[#E2DDD2] rounded-lg divide-y divide-[#EAE5DA]">
            <div className="p-4 flex gap-4">
              <span className="font-mono text-xs text-[#0F5C5E] font-medium pt-0.5 shrink-0">01</span>
              <div>
                <h3 className="text-sm font-semibold text-[#1A1917]">
                  Masquage spatial et filtrage nuageux
                </h3>
                <p className="text-xs text-[#5C5952] mt-1 leading-relaxed">
                  Extraction des pixels pertinents (zones franches TFZ/TAC pour VIIRS et NO₂, terres agricoles
                  WorldCover pour MODIS/NDVI, polygones portuaires pour PortWatch). Les mois dépassant 70&nbsp;% de
                  nébulosité (ex. février 2023) sont comblés par filtre de Kalman multivarié appuyé sur les signaux radar et maritimes.
                </p>
              </div>
            </div>

            <div className="p-4 flex gap-4">
              <span className="font-mono text-xs text-[#0F5C5E] font-medium pt-0.5 shrink-0">02</span>
              <div>
                <h3 className="text-sm font-semibold text-[#1A1917]">
                  Désaisonnalisation et normalisation (Base 100 = 2019)
                </h3>
                <p className="text-xs text-[#5C5952] mt-1 leading-relaxed">
                  Correction des cycles saisonniers récurrents (saison des pluies hivernale, pics Marhaba d&apos;été)
                  par décomposition STL, puis centrage-réduction en base 100 sur l&apos;année de référence pré-COVID 2019.
                </p>
              </div>
            </div>

            <div className="p-4 flex gap-4">
              <span className="font-mono text-xs text-[#0F5C5E] font-medium pt-0.5 shrink-0">03</span>
              <div>
                <h3 className="text-sm font-semibold text-[#1A1917]">
                  Pondération sectorielle calée sur la valeur ajoutée régionale
                </h3>
                <div className="mt-2 grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {PILLAR_LIST.map((p) => (
                    <div key={p.id} className="bg-[#FAF8F4] border border-[#EAE5DA] rounded p-2.5">
                      <div className="text-[11px] text-[#5C5952]">{p.shortName}</div>
                      <div className="font-mono text-base font-medium text-[#0F5C5E] tabular-nums">
                        {Math.round(p.weight * 100)}&nbsp;%
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Validation vs HCP */}
        <div className="lg:col-span-5 bg-white border border-[#E2DDD2] rounded-lg p-5 sm:p-6 space-y-4">
          <div>
            <h2 className="font-serif text-xl font-medium text-[#1A1917]">
              02. Validation face au PIB régional HCP
            </h2>
            <p className="text-xs text-[#5C5952] mt-1">
              Corrélation trimestrielle sur 26 trimestres (T1 2019 – T2 2025)
            </p>
          </div>

          <div className="grid grid-cols-3 gap-3 pb-3 border-b border-[#EAE5DA] tabular-nums">
            <div>
              <div className="text-[11px] text-[#5C5952]">Corrélation (r)</div>
              <div className="font-mono text-xl font-medium text-[#0F5C5E]">0,94</div>
            </div>
            <div>
              <div className="text-[11px] text-[#5C5952]">Variance (R²)</div>
              <div className="font-mono text-xl font-medium text-[#1A1917]">0,88</div>
            </div>
            <div>
              <div className="text-[11px] text-[#5C5952]">Avance moyenne</div>
              <div className="font-mono text-xl font-medium text-[#B4690E]">16 mois</div>
            </div>
          </div>

          {/* Scatter Plot SVG */}
          <svg
            viewBox={`0 0 ${w} ${h}`}
            className="w-full h-auto"
            role="img"
            aria-label="Nuage de points entre l'indice IAR-TTA et le PIB régional officiel HCP"
          >
            {[85, 95, 105, 115].map((t) => (
              <g key={t}>
                <line x1={pad.left} y1={sy(t)} x2={w - pad.right} y2={sy(t)} stroke="#EDE8DF" />
                <line x1={sx(t)} y1={pad.top} x2={sx(t)} y2={h - pad.bottom} stroke="#EDE8DF" />
                <text
                  x={pad.left - 6}
                  y={sy(t) + 3.5}
                  textAnchor="end"
                  fill="#6B665E"
                  fontSize="9.5"
                  fontFamily="IBM Plex Mono, monospace"
                >
                  {t}
                </text>
                <text
                  x={sx(t)}
                  y={h - pad.bottom + 14}
                  textAnchor="middle"
                  fill="#6B665E"
                  fontSize="9.5"
                  fontFamily="IBM Plex Mono, monospace"
                >
                  {t}
                </text>
              </g>
            ))}

            {/* 45-degree reference line */}
            <line
              x1={sx(minAx)}
              y1={sy(minAx)}
              x2={sx(maxAx)}
              y2={sy(maxAx)}
              stroke="#B4690E"
              strokeWidth="1.4"
              strokeDasharray="4 3"
              opacity="0.7"
            />

            {scatterPoints.map((pt) => (
              <circle
                key={pt.label}
                cx={sx(pt.iar)}
                cy={sy(pt.hcp)}
                r="4"
                fill="#0F5C5E"
                opacity="0.82"
              >
                <title>{`${pt.label} · IAR-TTA ${formatNumberFr(pt.iar)} · PIB HCP ${formatNumberFr(pt.hcp)}`}</title>
              </circle>
            ))}

            <text
              x={w / 2 + 10}
              y={h - 4}
              textAnchor="middle"
              fill="#5C5952"
              fontSize="10"
            >
              IAR-TTA trimestriel (base 100 = 2019)
            </text>
            <text
              x={12}
              y={h / 2}
              textAnchor="middle"
              fill="#5C5952"
              fontSize="10"
              transform={`rotate(-90 12 ${h / 2})`}
            >
              PIB régional HCP
            </text>
          </svg>
        </div>
      </section>

      {/* 03. Catalogue des sources */}
      <section className="space-y-4">
        <div>
          <h2 className="font-serif text-xl font-medium text-[#1A1917]">
            03. Catalogue des sources de données
          </h2>
          <p className="text-sm text-[#5C5952] mt-1">
            Résolution spatiale, cadence de mise à jour et délai de disponibilité effective.
          </p>
        </div>

        <div className="bg-white border border-[#E2DDD2] rounded-lg overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs sm:text-sm">
            <thead>
              <tr className="border-b border-[#E2DDD2] bg-[#FAF8F4] text-xs text-[#5C5952]">
                <th className="py-3 px-4 font-medium">Source / Jeu de données</th>
                <th className="py-3 px-4 font-medium">Type</th>
                <th className="py-3 px-4 font-medium">Résolution</th>
                <th className="py-3 px-4 font-medium">Fréquence</th>
                <th className="py-3 px-4 font-medium">Délai</th>
                <th className="py-3 px-4 font-medium">Rôle analytique</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EAE5DA]">
              {METHODOLOGY_SOURCES.map((src) => (
                <tr key={src.name} className="hover:bg-[#FAF8F4]/70">
                  <td className="py-3 px-4 font-medium text-[#1A1917]">{src.name}</td>
                  <td className="py-3 px-4 text-[#5C5952]">{src.category}</td>
                  <td className="py-3 px-4 font-mono text-xs text-[#1A1917] tabular-nums">
                    {src.resolution}
                  </td>
                  <td className="py-3 px-4 text-[#5C5952]">{src.frequency}</td>
                  <td className="py-3 px-4 font-mono text-xs text-[#0F5C5E] tabular-nums">
                    {src.delay}
                  </td>
                  <td className="py-3 px-4 text-xs text-[#5C5952] max-w-xs">{src.detail}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* 04. Limites connues */}
      <section className="space-y-4">
        <h2 className="font-serif text-xl font-medium text-[#1A1917]">
          04. Limites connues et distinction observé / modélisé
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
          <div className="bg-white border border-[#E2DDD2] rounded-lg p-5 space-y-2">
            <h3 className="text-sm font-semibold text-[#1A1917]">
              Population : recensé vs estimé
            </h3>
            <p className="text-xs text-[#5C5952] leading-relaxed">
              Les effectifs RGPH 2014 et 2024 sont des comptages officiels par province et milieu ; la grille 1 km
              WorldPop 2025 et les populations hors seuil d&apos;accès (30 min) sont des estimations spatiales désagrégées.
            </p>
          </div>
          <div className="bg-white border border-[#E2DDD2] rounded-lg p-5 space-y-2">
            <h3 className="text-sm font-semibold text-[#1A1917]">
              Santé : sites vs temps de trajet
            </h3>
            <p className="text-xs text-[#5C5952] leading-relaxed">
              Le registre du Ministère de la Santé fournit les sites, équipements et effectifs existants ; les isochrones
              routiers, zones d&apos;attraction hospitalières et sites candidats relèvent de la modélisation réseau.
            </p>
          </div>
          <div className="bg-white border border-[#E2DDD2] rounded-lg p-5 space-y-2">
            <h3 className="text-sm font-semibold text-[#1A1917]">
              Éducation : sites partagés &amp; lacunes GPS
            </h3>
            <p className="text-xs text-[#5C5952] leading-relaxed">
              Plusieurs établissements peuvent partager un même site cartographié et certaines fiches du registre
              sont dépourvues de coordonnées GPS ; l&apos;accès pédestre est estimé par réseau viaire.
            </p>
          </div>
          <div className="bg-white border border-[#E2DDD2] rounded-lg p-5 space-y-2">
            <h3 className="text-sm font-semibold text-[#1A1917]">
              Bâtiments : empreintes vs scénarios
            </h3>
            <p className="text-xs text-[#5C5952] leading-relaxed">
              Les ~770 000 empreintes et ~16 000 lieux Overture Maps reflètent le bâti détecté actuel et l&apos;historique
              GHSL, strictement séparés des scénarios prospectifs d&apos;expansion à horizon 2035.
            </p>
          </div>
        </div>
      </section>
    </main>
  );
};
