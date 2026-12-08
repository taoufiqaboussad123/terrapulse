import { useEconomyPageData } from '../data/EconomyPageDataContext';
import { formatMonthFr, formatNumberFr } from '../utils/formatters';

function formatDate(iso: string) {
  return Number(iso.slice(8)) + ' ' + formatMonthFr(iso.slice(0, 7));
}

function formatRange(range: number[] | null) {
  if (!range) return 'Non publié';
  const [low, high] = range;
  return low === high ? formatNumberFr(low, 2) : formatNumberFr(low, 2) + ' – ' + formatNumberFr(high, 2);
}

const cityLinks = [
  { name: 'Tanger', url: 'https://www.sadiqistation.com/prix/tanger' },
  { name: 'Tétouan', url: 'https://www.sadiqistation.com/prix/tetouan' },
  { name: 'Al Hoceïma', url: 'https://sadiqistation.com/en/prices/al-hoceima' },
];

export function FuelPriceSection() {
  const { data: pageData } = useEconomyPageData();
  const data = pageData.sadiqiFuelSnapshot;
  const latest = data.revisions[0];
  return (
    <section aria-labelledby="fuel-heading" className="space-y-4">
      <div>
        <h2 id="fuel-heading" className="font-serif text-2xl font-medium">Prix des carburants</h2>
        <p className="mt-1 text-sm text-[#AAB6C4]">
          Prix indicatifs pour le Maroc, compilés à partir de la presse par Sadiqi Station. Les prix à la pompe varient selon la ville et la station.
        </p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {[{ label: 'Gazole', range: latest.diesel }, { label: 'Essence sans plomb', range: latest.petrol }].map(({ label, range }) => (
          <article key={label} className="rounded-lg border border-white/10 bg-[#0D151D] p-4 sm:p-5">
            <h3 className="text-sm font-medium text-[#AAB6C4]">{label}</h3>
            <p className="mt-1 text-2xl font-semibold tabular-nums text-[#5EEAD4]">
              {formatRange(range)} {range && <span className="text-sm font-medium">{data.unit}</span>}
            </p>
            <p className="mt-1 text-xs text-[#AAB6C4]">Révision du {formatDate(latest.effectiveDate)} · {data.geography}</p>
          </article>
        ))}
      </div>
      <details className="rounded-lg border border-white/10 bg-[#0D151D] p-4">
        <summary className="cursor-pointer text-sm font-medium text-[#5EEAD4]">Historique des révisions</summary>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[400px] text-left text-sm tabular-nums">
            <thead className="border-b border-white/10 text-xs text-[#AAB6C4]">
              <tr>
                <th scope="col" className="p-2">Date de révision</th>
                <th scope="col" className="p-2">Gazole (DH/L)</th>
                <th scope="col" className="p-2">Sans plomb (DH/L)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2DDD2]">
              {data.revisions.map((row) => (
                <tr key={row.effectiveDate}>
                  <th scope="row" className="p-2 font-medium"><a href={row.url} target="_blank" rel="noreferrer" className="text-[#5EEAD4] underline underline-offset-2">{formatDate(row.effectiveDate)}</a></th>
                  <td className="p-2">{formatRange(row.diesel)}</td>
                  <td className="p-2">{formatRange(row.petrol)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-[#AAB6C4]">
        <span>Source : <a href={data.sourceUrl} target="_blank" rel="noreferrer" className="text-[#5EEAD4] underline underline-offset-2">{data.provider}</a> · Capture du {formatDate(data.capturedOn)}</span>
        <span>Pages des stations : {cityLinks.map(({ name, url }, index) => (
          <span key={name}>{index > 0 && ' · '}<a href={url} target="_blank" rel="noreferrer" className="text-[#5EEAD4] underline underline-offset-2">{name}</a></span>
        ))}</span>
      </div>
    </section>
  );
}
