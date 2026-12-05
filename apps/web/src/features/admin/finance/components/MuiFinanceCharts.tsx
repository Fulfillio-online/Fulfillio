'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { FinanceTimeSeriesBucketDto } from '@fulfillio/contracts';

function useIsDarkMode(): boolean {
  const [isDark, setIsDark] = useState(false);

  useEffect(() => {
    const check = () => setIsDark(document.documentElement.classList.contains('dark'));
    check();
    const observer = new MutationObserver(check);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class'],
    });
    return () => observer.disconnect();
  }, []);

  return isDark;
}

function formatTaka(val: number | null | undefined): string {
  return `৳${Math.round(Number(val) || 0).toLocaleString('en-US')}`;
}

function formatCompactTaka(val: number): string {
  const abs = Math.abs(val || 0);
  if (abs >= 1_000_000) return `৳${(val / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `৳${(val / 1_000).toFixed(1)}K`;
  return `৳${Math.round(val || 0)}`;
}

function formatAxisTick(val: number, isCurrency: boolean): string {
  if (val === 0) return isCurrency ? '৳0' : '0';
  if (val >= 1_000_000) return `${isCurrency ? '৳' : ''}${(val / 1_000_000).toFixed(1)}M`;
  if (val >= 1_000) {
    return `${isCurrency ? '৳' : ''}${(val / 1_000).toFixed(val >= 10_000 ? 0 : 1)}k`;
  }
  return `${isCurrency ? '৳' : ''}${Math.round(val)}`;
}

/**
 * Lightweight inline sparkline curve for Hero KPI cards (Quantro style)
 */
export function MiniSparkline({
  values,
  color = '#f97316',
  id = 'spark',
}: {
  values: number[];
  color?: string;
  id?: string;
}) {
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

  // Smooth cubic bezier path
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

export interface MuiPerformanceChartProps {
  buckets: FinanceTimeSeriesBucketDto[];
  chartMode: 'revenue' | 'pnl' | 'orders';
}

export function MuiPerformanceChart({
  buckets,
  chartMode,
}: MuiPerformanceChartProps) {
  const isDark = useIsDarkMode();
  const tickFill = isDark ? '#94a3b8' : '#64748b';
  const gridStroke = isDark ? 'rgba(148, 163, 184, 0.16)' : 'rgba(148, 163, 184, 0.35)';
  const tooltipStyle: React.CSSProperties = {
    backgroundColor: isDark ? '#0f1f3d' : '#ffffff',
    borderColor: isDark ? 'rgba(255,255,255,0.12)' : '#e2e8f0',
    borderRadius: 12,
    fontSize: 12,
    color: isDark ? '#f8fafc' : '#0f172a',
    boxShadow: '0 10px 25px -5px rgba(15, 23, 42, 0.18)',
  };

  const chartRows = useMemo(
    () =>
      buckets.map((b) => ({
        ...b,
        rtoAndCancel: b.returnedOrders + b.cancelledOrders,
      })),
    [buckets],
  );

  if (buckets.length === 0) {
    return (
      <div className="h-[270px] flex items-center justify-center text-xs text-slate-400 bg-slate-50/50 dark:bg-navy-950/40 rounded-2xl border border-dashed border-slate-200 dark:border-white/10">
        No chart data for this period
      </div>
    );
  }

  // 1. Quantro-style Smooth Curved Area Chart (Revenue & COD)
  if (chartMode === 'revenue') {
    const maxRev = Math.max(...buckets.map((b) => b.revenue3pl), 0);

    return (
      <div className="w-full h-[270px]">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={chartRows} margin={{ top: 14, right: 20, bottom: 6, left: 0 }}>
            <defs>
              <linearGradient id="quantroAreaGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#f97316" stopOpacity={isDark ? 0.35 : 0.28} />
                <stop offset="100%" stopColor="#f97316" stopOpacity={0.01} />
              </linearGradient>
            </defs>
            <CartesianGrid vertical={false} strokeDasharray="4 4" stroke={gridStroke} />
            <XAxis
              dataKey="label"
              tick={{ fontSize: 11, fontWeight: 500, fill: tickFill }}
              axisLine={false}
              tickLine={false}
            />
            <YAxis
              width={54}
              tickFormatter={(val: number) => formatAxisTick(val, true)}
              tick={{ fontSize: 11, fill: tickFill }}
              axisLine={false}
              tickLine={false}
            />
            <Tooltip
              contentStyle={tooltipStyle}
              formatter={(value: unknown) => [formatTaka(Number(value ?? 0)), '3PL Revenue']}
            />
            <Area
              type="monotone"
              dataKey="revenue3pl"
              name="3PL Revenue"
              stroke="#f97316"
              strokeWidth={2.8}
              fill="url(#quantroAreaGrad)"
              dot={(props: any) => {
                const isHighlight =
                  props.index === chartRows.length - 1 ||
                  (maxRev > 0 && props.payload?.revenue3pl === maxRev);
                if (!isHighlight) return <g key={`rev-dot-${props.index}`} />;
                return (
                  <circle
                    key={`rev-dot-${props.index}`}
                    cx={props.cx}
                    cy={props.cy}
                    r={4}
                    fill="#f97316"
                    stroke={isDark ? '#0f1f3d' : '#ffffff'}
                    strokeWidth={2}
                  />
                );
              }}
              activeDot={{ r: 5, fill: '#f97316' }}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    );
  }

  // 2. Finexy-style Bold Rounded Pillar Bar Chart (Profit & Loss or Orders)
  return (
    <div className="w-full h-[270px]">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={chartRows} margin={{ top: 10, right: 16, bottom: 6, left: 0 }}>
          <CartesianGrid vertical={false} strokeDasharray="4 4" stroke={gridStroke} />
          <XAxis
            dataKey="label"
            tick={{ fontSize: 11, fontWeight: 500, fill: tickFill }}
            axisLine={false}
            tickLine={false}
          />
          <YAxis
            width={54}
            tickFormatter={(val: number) => formatAxisTick(val, chartMode === 'pnl')}
            tick={{ fontSize: 11, fill: tickFill }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            cursor={{ fill: isDark ? 'rgba(255,255,255,0.04)' : 'rgba(15,23,42,0.04)' }}
            contentStyle={tooltipStyle}
            formatter={(value: unknown, name: unknown) => {
              const num = Number(value ?? 0);
              if (chartMode === 'pnl') return [formatTaka(num), String(name ?? '')];
              return [`${num} ${String(name ?? '').toLowerCase()}`, String(name ?? '')];
            }}
          />
          <Legend
            verticalAlign="top"
            align="center"
            iconType="circle"
            wrapperStyle={{ fontSize: 11, paddingBottom: 8 }}
          />
          {chartMode === 'pnl' ? (
            <>
              <Bar
                dataKey="revenue3pl"
                name="3PL Revenue"
                fill="#f97316"
                radius={[8, 8, 0, 0]}
                maxBarSize={28}
              />
              <Bar
                dataKey="expenses"
                name="Expenses"
                fill={isDark ? '#334155' : '#1e293b'}
                radius={[8, 8, 0, 0]}
                maxBarSize={28}
              />
            </>
          ) : (
            <>
              <Bar
                dataKey="totalOrders"
                name="Total Orders"
                fill="#f97316"
                radius={[6, 6, 0, 0]}
                maxBarSize={22}
              />
              <Bar
                dataKey="deliveredOrders"
                name="Delivered"
                fill="#10b981"
                radius={[6, 6, 0, 0]}
                maxBarSize={22}
              />
              <Bar
                dataKey="rtoAndCancel"
                name="RTO / Cancel"
                fill="#f43f5e"
                radius={[6, 6, 0, 0]}
                maxBarSize={22}
              />
            </>
          )}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export interface MuiCodSplitChartProps {
  merchantNet: number;
  deliveryFees: number;
  handlingAndPack: number;
  totalCod: number;
}

export function MuiCodSplitChart({
  merchantNet,
  deliveryFees,
  handlingAndPack,
  totalCod,
}: MuiCodSplitChartProps) {
  const isDark = useIsDarkMode();

  const rawData = useMemo(
    () => [
      { id: 0, value: Math.max(0, merchantNet), label: 'Merchant Net', color: '#f97316' },
      { id: 1, value: Math.max(0, deliveryFees), label: 'Delivery Fee', color: '#fbbf24' },
      {
        id: 2,
        value: Math.max(0, handlingAndPack),
        label: 'Handling & Pack',
        color: isDark ? '#475569' : '#1e293b',
      },
    ],
    [merchantNet, deliveryFees, handlingAndPack, isDark],
  );

  const total = useMemo(
    () => rawData.reduce((sum, item) => sum + item.value, 0),
    [rawData],
  );

  const isEmpty = total <= 0;
  const chartData = isEmpty
    ? [
        { id: 0, value: 75, label: 'Merchant Net', color: '#f97316' },
        { id: 1, value: 18, label: 'Delivery Fee', color: '#fbbf24' },
        { id: 2, value: 7, label: 'Handling & Pack', color: isDark ? '#475569' : '#1e293b' },
      ]
    : rawData.filter((d) => d.value > 0);

  return (
    <div className="relative flex items-center justify-center w-[210px] h-[210px] mx-auto">
      <div className={isEmpty ? 'opacity-20 pointer-events-none' : ''}>
        <PieChart width={210} height={210}>
          <Pie
            data={chartData}
            dataKey="value"
            nameKey="label"
            cx="50%"
            cy="50%"
            innerRadius={62}
            outerRadius={94}
            paddingAngle={3}
            cornerRadius={6}
            stroke="none"
          >
            {chartData.map((entry) => (
              <Cell key={entry.id} fill={entry.color} />
            ))}
          </Pie>
          {!isEmpty && (
            <Tooltip
              contentStyle={{
                backgroundColor: isDark ? '#0f1f3d' : '#ffffff',
                borderColor: isDark ? 'rgba(255,255,255,0.12)' : '#e2e8f0',
                borderRadius: 12,
                fontSize: 12,
                color: isDark ? '#f8fafc' : '#0f172a',
              }}
              formatter={(value: unknown, name: unknown) => {
                const num = Number(value ?? 0);
                const pct = total > 0 ? ((num / total) * 100).toFixed(1) : '0.0';
                return [`${formatTaka(num)} (${pct}%)`, String(name ?? '')];
              }}
            />
          )}
        </PieChart>
      </div>

      {/* Center Total Overlay (Quantro style) */}
      <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none select-none">
        <span className="text-xl font-black tracking-tight text-navy-900 dark:text-white font-mono">
          {formatCompactTaka(totalCod)}
        </span>
        <span className="text-[11px] font-medium text-slate-400 mt-0.5">
          Total COD
        </span>
      </div>
    </div>
  );
}
