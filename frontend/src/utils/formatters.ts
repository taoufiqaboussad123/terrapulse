const MONTHS_FR = [
  'janvier',
  'février',
  'mars',
  'avril',
  'mai',
  'juin',
  'juillet',
  'août',
  'septembre',
  'octobre',
  'novembre',
  'décembre',
];

const MONTHS_SHORT_FR = [
  'janv.',
  'févr.',
  'mars',
  'avr.',
  'mai',
  'juin',
  'juil.',
  'août',
  'sept.',
  'oct.',
  'nov.',
  'déc.',
];

export function formatMonthFr(ym: string, short = false): string {
  const [year, monthStr] = ym.split('-');
  const idx = parseInt(monthStr, 10) - 1;
  const list = short ? MONTHS_SHORT_FR : MONTHS_FR;
  return `${list[idx] ?? monthStr} ${year}`;
}

export function formatNumberFr(value: number, decimals = 1): string {
  return value.toLocaleString('fr-FR', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export function formatSignedNumberFr(value: number, decimals = 1): string {
  const formatted = formatNumberFr(Math.abs(value), decimals);
  if (value > 0.0001) return `+${formatted}`;
  if (value < -0.0001) return `-${formatted}`;
  return formatted;
}

export function formatPercentFr(value: number, decimals = 1, signed = true): string {
  const num = signed ? formatSignedNumberFr(value, decimals) : formatNumberFr(value, decimals);
  return `${num}\u00A0%`;
}

export function formatIntegerFr(value: number): string {
  return Math.round(value).toLocaleString('fr-FR');
}
