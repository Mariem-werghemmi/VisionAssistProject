import { useState } from "react";

/* Graphiques SVG légers (aucune bibliothèque) avec équivalent textuel pour les lecteurs d'écran. */

export function ActivityBars({ data }) {
  const [hover, setHover] = useState(null);
  const max = Math.max(1, ...data.map((d) => d.info + d.warning));
  const width = 560;
  const height = 220;
  const pad = { top: 16, bottom: 32, left: 32, right: 8 };
  const inner = height - pad.top - pad.bottom;
  const slot = (width - pad.left - pad.right) / data.length;
  const barW = Math.min(44, slot * 0.56);
  const ticks = [0, Math.ceil(max / 2), max];
  const label = (day) => new Intl.DateTimeFormat("fr-FR", { weekday: "short", day: "numeric" }).format(new Date(`${day}T12:00:00`));
  return (
    <div className="va-chart">
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Événements des 7 derniers jours : informations et alertes par jour">
        <defs>
          <linearGradient id="va-bar-info" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#2fe3f0" />
            <stop offset="1" stopColor="#3d7bff" />
          </linearGradient>
        </defs>
        {ticks.map((tick) => {
          const y = pad.top + inner - (tick / max) * inner;
          return (
            <g key={tick}>
              <line x1={pad.left} x2={width - pad.right} y1={y} y2={y} className="va-chart-grid" />
              <text x={pad.left - 8} y={y + 4} textAnchor="end" className="va-chart-axis">{tick}</text>
            </g>
          );
        })}
        {data.map((d, index) => {
          const x = pad.left + slot * index + (slot - barW) / 2;
          const infoH = (d.info / max) * inner;
          const warnH = (d.warning / max) * inner;
          const base = pad.top + inner;
          return (
            <g
              key={d.day}
              className={`va-chart-bar ${hover === index ? "hover" : ""}`}
              style={{ "--delay": `${index * 60}ms` }}
              onPointerEnter={() => setHover(index)}
              onPointerLeave={() => setHover(null)}
            >
              <rect x={pad.left + slot * index} y={pad.top} width={slot} height={inner} fill="transparent" />
              <rect x={x} y={base - infoH} width={barW} height={infoH} rx="6" fill="url(#va-bar-info)" />
              {d.warning > 0 && <rect x={x} y={base - infoH - warnH} width={barW} height={warnH} rx="6" fill="#ffbf5a" />}
              <text x={x + barW / 2} y={height - 10} textAnchor="middle" className="va-chart-axis">{label(d.day)}</text>
              {hover === index && (
                <g className="va-chart-tip">
                  <rect x={Math.min(x - 30, width - 130)} y={Math.max(4, base - infoH - warnH - 54)} width="120" height="44" rx="8" />
                  <text x={Math.min(x - 30, width - 130) + 10} y={Math.max(4, base - infoH - warnH - 54) + 18}>{d.info} information{d.info > 1 ? "s" : ""}</text>
                  <text x={Math.min(x - 30, width - 130) + 10} y={Math.max(4, base - infoH - warnH - 54) + 35} className="warn">{d.warning} alerte{d.warning > 1 ? "s" : ""}</text>
                </g>
              )}
            </g>
          );
        })}
      </svg>
      <table className="va-sr-only">
        <caption>Événements par jour</caption>
        <thead><tr><th>Jour</th><th>Informations</th><th>Alertes</th></tr></thead>
        <tbody>{data.map((d) => <tr key={d.day}><td>{label(d.day)}</td><td>{d.info}</td><td>{d.warning}</td></tr>)}</tbody>
      </table>
      <div className="va-chart-legend" aria-hidden="true"><span className="info">Informations</span><span className="warn">Alertes</span></div>
    </div>
  );
}

export function Donut({ segments, total, caption, size = 180 }) {
  const stroke = 18;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const sum = segments.reduce((acc, s) => acc + s.value, 0);
  let offset = 0;
  return (
    <div className="va-donut">
      <div className="va-donut-ring" style={{ width: size, height: size }}>
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
          <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="rgba(150,180,255,0.1)" strokeWidth={stroke} />
          {sum > 0 && segments.map((segment) => {
            const length = (segment.value / sum) * circumference;
            const element = (
              <circle
                key={segment.label}
                cx={size / 2}
                cy={size / 2}
                r={radius}
                fill="none"
                stroke={segment.color}
                strokeWidth={stroke}
                strokeDasharray={`${Math.max(0, length - 3)} ${circumference}`}
                strokeDashoffset={-offset}
                transform={`rotate(-90 ${size / 2} ${size / 2})`}
                className="va-donut-seg"
              />
            );
            offset += length;
            return element;
          })}
        </svg>
        <span className="va-donut-center"><strong>{total}</strong><small>{caption}</small></span>
      </div>
      <ul className="va-donut-legend">
        {segments.map((segment) => (
          <li key={segment.label}><i style={{ background: segment.color }} />{segment.label}<strong>{segment.value}</strong></li>
        ))}
      </ul>
    </div>
  );
}
