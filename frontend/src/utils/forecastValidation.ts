export type MonthlyPoint = { month: string; value: number };
export const forecastModels = ['Dernière observation', 'Saisonnier à 12 mois', 'Tendance amortie'] as const;
type Model = typeof forecastModels[number];
const ordinal = (month: string) => Number(month.slice(0, 4)) * 12 + Number(month.slice(5)) - 1;
export function nextMonth(month: string, step: number) {
  const n = ordinal(month) + step;
  return `${Math.floor(n / 12)}-${String(n % 12 + 1).padStart(2, '0')}`;
}
export function contiguousSeries(input: MonthlyPoint[]) {
  const rows = input.filter(p => /^\d{4}-(0[1-9]|1[0-2])$/.test(p.month) && Number.isFinite(p.value)).sort((a,b) => a.month.localeCompare(b.month));
  // Ambiguous duplicate months are rejected rather than averaged silently.
  if (new Set(rows.map(p => p.month)).size !== rows.length) return [];
  let start = 0;
  for (let i = 1; i < rows.length; i++) if (ordinal(rows[i].month) !== ordinal(rows[i-1].month) + 1) start = i;
  return rows.slice(start);
}
export function predict(values: number[], horizon: number, model: Model) {
  const last = values.at(-1)!;
  if (model === 'Dernière observation') return last;
  if (model === 'Saisonnier à 12 mois') return values[values.length - 12 + (horizon - 1) % 12];
  const slope = (last - values[values.length - 7]) / 6;
  return Math.max(0, last + slope * Array.from({length:horizon}, (_,i) => .8 ** (i+1)).reduce((a,b) => a+b,0));
}
const mean = (x: number[]) => x.reduce((a,b) => a+b,0)/x.length;
export function validateForecast(input: MonthlyPoint[], horizon: number) {
  const rows = contiguousSeries(input);
  if (rows.length < 60 || ![1,2,3].includes(horizon)) return null;
  const values = rows.map(p => p.value);
  const testStart = rows.length - 12;
  // All selection target dates precede all test target dates, including h > 1.
  const selectionOrigins = Array.from({length:testStart-horizon-35}, (_,i) => i+36);
  const testOrigins = Array.from({length:12}, (_,i) => testStart-horizon+1+i);
  const errorAt = (origin:number, model:Model) => values[origin+horizon-1] - predict(values.slice(0,origin),horizon,model);
  const scores = forecastModels.map(model => ({model, mae:mean(selectionOrigins.map(o => Math.abs(errorAt(o,model))))}));
  const selected = [...scores].sort((a,b) => a.mae-b.mae)[0].model;
  const calibration = selectionOrigins.map(o => Math.abs(errorAt(o,selected))).sort((a,b) => a-b);
  const radius = calibration[Math.min(calibration.length-1, Math.ceil((calibration.length+1)*.8)-1)];
  const test = testOrigins.map(origin => ({month:rows[origin+horizon-1].month, actual:values[origin+horizon-1], predicted:predict(values.slice(0,origin),horizon,selected), baseline:values[origin-1]}));
  const mae = mean(test.map(p => Math.abs(p.actual-p.predicted)));
  const baselineMae = mean(test.map(p => Math.abs(p.actual-p.baseline)));
  const value = predict(values,horizon,selected);
  return { selected, scores, horizon, n:rows.length, origin:rows.at(-1)!.month,
    month:nextMonth(rows.at(-1)!.month,horizon), value, low:Math.max(0,value-radius), high:value+radius,
    mae, baselineMae, gain:baselineMae > 0 ? 100*(1-mae/baselineMae) : null,
    coverage:100*mean(test.map(p => Number(Math.abs(p.actual-p.predicted)<=radius))),
    test, selectionCount:selectionOrigins.length, selectionEnd:rows[testStart-1].month };
}
