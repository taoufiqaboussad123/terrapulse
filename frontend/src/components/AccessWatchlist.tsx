import type { ProvinceId } from '../data/ttaData';
import { useTerritorialResults } from '../hooks/useTerritorialResults';
import { formatIntegerFr } from '../utils/formatters';
import { territoryIds } from './RealLeafletMap';

const metrics = {
  health: 'population_beyond_30min_primary_care',
  school: 'population_beyond_30min_walk_school',
} as const;

interface AccessRow {
  geo_id: string;
  name: string;
  province_geo_id: string;
  province_name: string;
  school_distance_reliable: boolean | null;
  population_beyond_30min_primary_care: number | null;
  population_beyond_30min_walk_school: number | null;
}

export function AccessWatchlist({ mode, onOpenProvince }: {
  mode: keyof typeof metrics;
  onOpenProvince: (province: ProvinceId) => void;
}) {
  const metric = metrics[mode];
  const { data, loading } = useTerritorialResults<{ communes: AccessRow[]; population_source: string }>(
    '/api/access/communes?geometry=false&indicators=' + metric + ',school_distance_reliable',
  );
  const rows = (data?.communes ?? [])
    .filter((row) => (row[metric] ?? 0) > 0 && (mode !== 'school' || row.school_distance_reliable === true))
    .sort((a, b) => (b[metric] ?? 0) - (a[metric] ?? 0) || a.name.localeCompare(b.name, 'fr'))
    .slice(0, 6);
  return (
    <section className="bg-[#0D151D] border border-white/10 rounded-xl p-4 sm:p-5 space-y-4">
      <div>
        <h2 className="font-serif text-base sm:text-lg text-[#F2F0EA]">
          {mode === 'health' ? 'Soins primaires : points de vigilance' : 'Accès à pied aux écoles : points de vigilance'}
        </h2>
        <p className="mt-1 text-xs text-[#9AA5B4]">
          Communes classées par nombre estimé de résidents à plus de 30 min {mode === 'health' ? 'en voiture des soins primaires' : 'à pied d’une école cartographiée'}.
          Trajets théoriques. {data?.population_source ?? 'WorldPop 2025'}.
          {mode === 'school' && ' Le classement couvre les communes dont le registre géolocalisé est jugé suffisamment fiable.'}
        </p>
      </div>
      {rows.length ? (
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
          {rows.map((row) => {
            const province = (Object.entries(territoryIds) as [ProvinceId, string][]).find(([, id]) => id === row.province_geo_id)?.[0];
            return (
              <div key={row.geo_id} className="rounded-lg border border-white/10 bg-[#070C12] p-3">
                <p className="font-medium text-[#F2F0EA]">{row.name}</p>
                <p className="text-xs text-[#9AA5B4]">{row.province_name}</p>
                <p className="mt-2 text-sm font-semibold text-[#FBBF24]">{formatIntegerFr(row[metric]!)} résidents estimés</p>
                {province && <button type="button" onClick={() => onOpenProvince(province)} className="mt-2 text-xs text-[#5EEAD4] underline underline-offset-2">Voir la province sur la carte</button>}
              </div>
            );
          })}
        </div>
      ) : (
        <p className="text-xs text-[#9AA5B4]">{loading ? 'Chargement des données d’accès…' : data ? 'Aucune commune classable pour cet indicateur.' : 'Données d’accès indisponibles.'}</p>
      )}
    </section>
  );
}
