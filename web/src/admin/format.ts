export const LOCALE = 'en-GB';

export function bytes(n: number | null | undefined) {
  if (n == null) return '–';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0;
  while (n >= 1024 && i < units.length - 1) { n /= 1024; i++; }
  return `${n < 10 && i ? n.toFixed(1) : Math.round(n)} ${units[i]}`;
}

const regions = new Intl.DisplayNames([LOCALE], { type: 'region' });
export function countryName(code: string) {
  if (code === 'XX') return 'Unknown';
  if (code === 'T1') return 'Tor';
  try { return regions.of(code) ?? code; } catch { return code; }
}
