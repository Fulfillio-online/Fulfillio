'use client';

import React from 'react';

export interface MiniSparklineProps {
  values: number[];
  color?: string;
  id?: string;
}

/**
 * Lightweight inline SVG sparkline curve for Hero KPI cards (Quantro style).
 * Zero external chart library dependency so KPI cards stay completely split from recharts.
 */
export function MiniSparkline({
  values,
  color = '#f97316',
  id = 'spark',
}: MiniSparklineProps) {
  const safe = values.length >= 2 ? values : [0, 2, 1, 3, 2, 4];
  const max = Math.max(...safe, 1);
  const min = Math.min(...safe, 0);
  const span = Math.max(1, max - min);

  const w = 88;
  const h = 38;
  const pts = safe.map((v, i) => {
    const x = (i / (safe.length - 1)) * w;
    const y = h - 4 - ((v - min) / span) * (h - 10);
    return [x, y] as const;
  });

  let linePath = `M ${pts[0][0]} ${pts[0][1]}`;
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1];
    const [x1, y1] = pts[i];
    const cx = (x0 + x1) / 2;
    linePath += ` C ${cx} ${y0}, ${cx} ${y1}, ${x1} ${y1}`;
  }
  const areaPath = `${linePath} L ${w} ${h} L 0 ${h} Z`;

  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-[84px] h-[36px] shrink-0 overflow-visible">
      <defs>
        <linearGradient id={`sparkGrad-${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.32" />
          <stop offset="100%" stopColor={color} stopOpacity="0.0" />
        </linearGradient>
      </defs>
      <path d={areaPath} fill={`url(#sparkGrad-${id})`} />
      <path
        d={linePath}
        fill="none"
        stroke={color}
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
