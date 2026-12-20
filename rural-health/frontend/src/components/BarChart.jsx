import React from 'react';

export default function BarChart({ items, labelKey, valueKey, colorClass = '' }) {
  if (!items || items.length === 0) {
    return <div className="state-box">No chart data available yet.</div>;
  }
  const maxVal = Math.max(...items.map((i) => Number(i[valueKey]) || 0), 1);
  return (
    <div className="bar-chart">
      {items.map((item, idx) => {
        const val = Number(item[valueKey]) || 0;
        const pct = Math.max((val / maxVal) * 100, val > 0 ? 4 : 0);
        return (
          <div className="bar-row" key={idx}>
            <span title={String(item[labelKey])} style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {item[labelKey]}
            </span>
            <div className="bar-track">
              <div className={`bar-fill ${colorClass}`} style={{ width: `${pct}%` }} />
            </div>
            <strong style={{ textAlign: 'right' }}>{val}</strong>
          </div>
        );
      })}
    </div>
  );
}

