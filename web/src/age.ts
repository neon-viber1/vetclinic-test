// Whole years, or whole months when under one year; '—' when unknown.
export function formatAge(birthDate: string | undefined, now: Date = new Date()): string {
  if (!birthDate) return '—';
  const [y, m, d] = birthDate.split('-').map(Number);
  if (!y || !m || !d) return '—';
  let months = (now.getFullYear() - y) * 12 + (now.getMonth() + 1 - m);
  if (now.getDate() < d) months -= 1;
  if (months < 0) return '—';
  if (months < 12) return `${months} mo`;
  const years = Math.floor(months / 12);
  return `${years} ${years === 1 ? 'yr' : 'yrs'}`;
}
