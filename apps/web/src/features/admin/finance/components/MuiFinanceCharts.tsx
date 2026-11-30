'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { LineChart } from '@mui/x-charts/LineChart';
import { BarChart } from '@mui/x-charts/BarChart';
import { PieChart } from '@mui/x-charts/PieChart';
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

function useFulfillioMuiTheme() {
  const isDark = useIsDarkMode();
  return useMemo(
    () =>
      createTheme({
        palette: {
          mode: isDark ? 'dark' : 'light',
          primary: { main: '#f97316' },
          background: {
            paper: isDark ? '#0f1f3d' : '#ffffff',
            default: isDark ? '#091428' : '#ffffff',
          },
          text: {
            primary: isDark ? '#f8fafc' : '#0f172a',
            secondary: isDark ? '#94a3b8' : '#64748b',
          },
        },
        typography: {
          fontFamily: 'inherit',
        },
      }),
    [isDark],
  );
}

function formatTaka(val: number | null | undefined): string {
  return `৳${Math.round(Number(val) || 0).toLocaleString('en-US')}`;
}

function formatCompactTaka(val: number): string {
  const abs = Math.abs(val || 0);
  if (abs >= 1_000_000) return `৳${(val / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `৳${(val / 1_000).toFixed(abs >= 10_000 ? 1 : 1)}K`;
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
  const theme = useFulfillioMuiTheme();
  const isDark = useIsDarkMode();
  const labels = useMemo(() => buckets.map((b) => b.label), [buckets]);

  if (buckets.length === 0) {
    return (
      <div className="h-[270px] flex items-center justify-center text-xs text-slate-400 bg-slate-50/50 dark:bg-navy-950/40 rounded-2xl border border-dashed border-slate-200 dark:border-white/10">
        No chart data for this period
      </div>
    );
  }

  // 1. Quantro-style Smooth Curved Area Chart (Revenue & COD)
  if (chartMode === 'revenue') {
    const revData = buckets.map((b) => b.revenue3pl);
    return (
      <ThemeProvider theme={theme}>
        <div className="w-full h-[270px]">
          <LineChart
            height={270}
            grid={{ horizontal: true }}
            xAxis={[
              {
                scaleType: 'point',
                data: labels,
                tickLabelStyle: { fontSize: 11, fontWeight: 500 },
              },
            ]}
            yAxis={[
              {
                width: 54,
                valueFormatter: (val: number) => formatAxisTick(val, true),
                tickLabelStyle: { fontSize: 11 },
              },
            ]}
            series={[
              {
                id: 'rev-area',
                label: '3PL Revenue',
                data: revData,
                color: '#f97316',
                area: true,
                curve: 'catmullRom',
                showMark: ({ index }) => index === revData.length - 1 || revData[index] === Math.max(...revData),
                valueFormatter: (v: number | null) => formatTaka(v),
              },
            ]}
            margin={{ top: 18, right: 20, bottom: 26, left: 4 }}
            hideLegend
            sx={{
              '& .MuiAreaElement-series-rev-area': {
                fill: 'url(#quantroAreaGrad)',
              },
              '& .MuiLineElement-series-rev-area': {
                strokeWidth: 2.8,
              },
              '& .MuiChartsGrid-line': {
                strokeDasharray: '4 4',
                strokeOpacity: 0.45,
              },
            }}
          >
            <defs>
              <linearGradient id="quantroAreaGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#f97316" stopOpacity={isDark ? 0.35 : 0.28} />
                <stop offset="100%" stopColor="#f97316" stopOpacity={0.01} />
              </linearGradient>
            </defs>
          </LineChart>
        </div>
      </ThemeProvider>
    );
  }

  // 2. Finexy-style Bold Rounded Pillar Bar Chart (Profit & Loss or Orders)
  const series =
    chartMode === 'pnl'
      ? [
          {
            id: 'revenue',
            label: '3PL Revenue',
            data: buckets.map((b) => b.revenue3pl),
            color: '#f97316',
            valueFormatter: (v: number | null) => formatTaka(v),
            highlightScope: { highlight: 'item' as const, fade: 'global' as const },
          },
          {
            id: 'expenses',
            label: 'Expenses',
            data: buckets.map((b) => b.expenses),
            color: isDark ? '#334155' : '#1e293b',
            valueFormatter: (v: number | null) => formatTaka(v),
            highlightScope: { highlight: 'item' as const, fade: 'global' as const },
          },
        ]
      : [
          {
            id: 'total',
            label: 'Total Orders',
            data: buckets.map((b) => b.totalOrders),
            color: '#f97316',
            valueFormatter: (v: number | null) => `${v ?? 0} orders`,
            highlightScope: { highlight: 'item' as const, fade: 'global' as const },
          },
          {
            id: 'delivered',
            label: 'Delivered',
            data: buckets.map((b) => b.deliveredOrders),
            color: '#10b981',
            valueFormatter: (v: number | null) => `${v ?? 0} delivered`,
            highlightScope: { highlight: 'item' as const, fade: 'global' as const },
          },
          {
            id: 'rto',
            label: 'RTO / Cancel',
            data: buckets.map((b) => b.returnedOrders + b.cancelledOrders),
            color: '#f43f5e',
            valueFormatter: (v: number | null) => `${v ?? 0} RTO/Cancel`,
            highlightScope: { highlight: 'item' as const, fade: 'global' as const },
          },
        ];

  return (
    <ThemeProvider theme={theme}>
      <div className="w-full h-[270px]">
        <BarChart
          height={270}
          borderRadius={9}
          grid={{ horizontal: true }}
          xAxis={[
            {
              scaleType: 'band',
              data: labels,
              tickLabelStyle: { fontSize: 11, fontWeight: 500 },
            },
          ]}
          yAxis={[
            {
              width: 54,
              valueFormatter: (val: number) =>
                formatAxisTick(val, chartMode === 'pnl'),
              tickLabelStyle: { fontSize: 11 },
            },
          ]}
          series={series}
          margin={{ top: 18, right: 16, bottom: 26, left: 4 }}
          slotProps={{
            legend: {
              direction: 'horizontal',
              position: { vertical: 'top', horizontal: 'center' },
            },
          }}
          sx={{
            '& .MuiChartsGrid-line': {
              strokeDasharray: '4 4',
              strokeOpacity: 0.45,
            },
          }}
        />
      </div>
    </ThemeProvider>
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
  const theme = useFulfillioMuiTheme();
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
    <ThemeProvider theme={theme}>
      <div className="relative flex items-center justify-center w-[210px] h-[210px] mx-auto">
        <div className={isEmpty ? 'opacity-20 pointer-events-none' : ''}>
          <PieChart
            width={210}
            height={210}
            series={[
              {
                data: chartData,
                innerRadius: 62,
                outerRadius: 94,
                paddingAngle: 3,
                cornerRadius: 6,
                cx: 100,
                cy: 100,
                highlightScope: { fade: 'global', highlight: 'item' },
                highlighted: { additionalRadius: 5 },
                faded: { innerRadius: 62, additionalRadius: -4, color: 'gray' },
                valueFormatter: (item) => {
                  if (isEmpty || total <= 0) return '৳0';
                  const pct = ((item.value / total) * 100).toFixed(1);
                  return `${formatTaka(item.value)} (${pct}%)`;
                },
              },
            ]}
            hideLegend
            margin={{ top: 5, right: 5, bottom: 5, left: 5 }}
          />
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
    </ThemeProvider>
  );
}
