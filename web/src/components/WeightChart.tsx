import { formatWeight, toUnit, type WeightPoint, type WeightUnit } from '../weight';

const W = 640;
const H = 180;
const M = { top: 16, right: 40, bottom: 30, left: 56 };
const TICKS = 4;

const fmtDate = (iso: string) => new Date(iso).toLocaleDateString();

/** Rounds the padded range to a readable step so gridlines land on tidy values. */
export function niceScale(min: number, max: number) {
  const span = max - min || Math.max(Math.abs(max) * 0.2, 1);
  const pad = span * 0.15;
  const lo = Math.max(0, min - pad);
  const hi = max + pad;
  const raw = (hi - lo) / TICKS;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = ([1, 2, 2.5, 5, 10].find((m) => m * mag >= raw) ?? 10) * mag;
  const start = Math.floor(lo / step) * step;
  const end = Math.ceil(hi / step) * step;
  const ticks: number[] = [];
  for (let i = 0; start + i * step <= end + step / 2; i++) ticks.push(start + i * step);
  return { lo: start, hi: end, ticks, step };
}

/** Label precision follows the step so every gridline shows its true value (2.5 -> "2.5", 0.25 -> "0.25"). */
export function tickLabel(v: number, step: number): string {
  let decimals = 0;
  while (decimals < 4 && Math.abs(step * 10 ** decimals - Math.round(step * 10 ** decimals)) > 1e-9) decimals++;
  return v.toFixed(decimals);
}

export function WeightChart({ points, unit }: { points: WeightPoint[]; unit: WeightUnit }) {
  const values = points.map((p) => toUnit(p.kg, unit));
  const { lo, hi, ticks, step } = niceScale(Math.min(...values), Math.max(...values));
  const times = points.map((p) => Date.parse(p.date));
  const t0 = Math.min(...times);
  const t1 = Math.max(...times);
  const plotW = W - M.left - M.right;
  const plotH = H - M.top - M.bottom;
  const x = (t: number, i: number) =>
    M.left + (t1 === t0 ? (points.length === 1 ? plotW / 2 : (plotW * i) / (points.length - 1)) : ((t - t0) / (t1 - t0)) * plotW);
  const y = (v: number) => M.top + plotH - ((v - lo) / (hi - lo)) * plotH;
  const coords = values.map((v, i) => [x(times[i], i), y(v)] as const);
  // Label every point when few; skip repeats of the same day so dates never overlap.
  const showLabel = (i: number) =>
    (i === 0 || fmtDate(points[i].date) !== fmtDate(points[i - 1].date)) &&
    (points.length <= 6 || i === 0 || i === points.length - 1 || i % Math.ceil(points.length / 6) === 0);
  const tickFmt = (v: number) => tickLabel(v, step);

  return (
    <div className="weight-chart">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Weight history chart in ${unit}`} width="100%" style={{ maxWidth: W }}>
        <text x={14} y={M.top + plotH / 2} transform={`rotate(-90 14 ${M.top + plotH / 2})`} textAnchor="middle" fontSize="12" fill="#333">
          Weight ({unit})
        </text>
        {ticks.map((v, i) => (
          <g key={i} data-testid="weight-gridline">
            <line x1={M.left} x2={W - M.right} y1={y(v)} y2={y(v)} stroke="#d9d9d9" />
            <text x={M.left - 8} y={y(v) + 4} textAnchor="end" fontSize="11" fill="#333">{tickFmt(v)}</text>
          </g>
        ))}
        <line x1={M.left} x2={M.left} y1={M.top} y2={M.top + plotH} stroke="#666" />
        <line x1={M.left} x2={W - M.right} y1={M.top + plotH} y2={M.top + plotH} stroke="#666" />
        {coords.length > 1 && (
          <polyline points={coords.map((c) => c.join(',')).join(' ')} fill="none" stroke="#1f5fbf" strokeWidth={2.5} strokeLinejoin="round" />
        )}
        {coords.map(([cx, cy], i) => (
          <g key={i}>
            <circle cx={cx} cy={cy} r={5} fill="#1f5fbf" stroke="#fff" strokeWidth={1.5} data-testid="weight-point" data-value={formatWeight(points[i].kg, unit)}>
              <title>{`${formatWeight(points[i].kg, unit)} ${unit} on ${fmtDate(points[i].date)}`}</title>
            </circle>
            {showLabel(i) && (
              <text x={cx} y={H - 10} textAnchor="middle" fontSize="11" fill="#333">{fmtDate(points[i].date)}</text>
            )}
          </g>
        ))}
      </svg>
      <table className="weight-table">
        <thead>
          <tr><th scope="col">Date</th><th scope="col">Weight ({unit})</th></tr>
        </thead>
        <tbody>
          {points.map((p, i) => (
            <tr key={i}><td>{fmtDate(p.date)}</td><td>{formatWeight(p.kg, unit)}</td></tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
