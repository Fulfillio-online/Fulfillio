'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { LineChart } from '@mui/x-charts/LineChart';
import { BarChart } from '@mui/x-charts/BarChart';
import { PieChart } from '@mui/x-charts/PieChart';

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

function useMerchantMuiTheme() {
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

function formatAxisTick(val: number, isCurrency: boolean): string {
  if (val === 0) return isCurrency ? '৳0' : '0';
  if (val >= 1_000_000) return `${isCurrency ? '৳' : ''}${(val / 1_000_000).toFixed(1)}M`;
  if (val >= 1_000) {
    return `${isCurrency ? '৳' : ''}${(val / 1_000).toFixed(val >= 10_000 ? 0 : 1)}k`;
  }
  return `${isCurrency ? '৳' : ''}${Math.round(val)}`;
}

export interface MerchantVelocityPoint {
  label: string;
  amount: number;
  orderCount: number;
}

export interface MuiMerchantSalesChartProps {
  data: MerchantVelocityPoint[];
  mode: 'revenue' | 'orders';
  hasSales: boolean;
}

export function MuiMerchantSalesChart({
  data,
  mode,
  hasSales,
}: MuiMerchantSalesChartProps) {
  const theme = useMerchantMuiTheme();
  const isDark = useIsDarkMode();
  const labels = useMemo(() => data.map((d) => d.label), [data]);

  if (!hasSales || data.length === 0) {
    return (
      <div className="h-[250px] flex flex-col items-center justify-center text-center px-4 bg-slate-50/60 dark:bg-navy-950/40 rounded-2xl border border-dashed border-slate-200 dark:border-white/10">
        <p className="text-xs font-bold text-navy-900 dark:text-white">
          No sales recorded in this period
        </p>
        <p className="text-[11px] text-slate-400 mt-0.5">
          Create or sync store orders to track live revenue &amp; order velocity.
        </p>
      </div>
    );
  }

  if (mode === 'revenue') {
    const amounts = data.map((d) => d.amount);
    const maxVal = Math.max(...amounts, 0);

    return (
      <ThemeProvider theme={theme}>
        <div className="w-full h-[250px]">
          <LineChart
            height={250}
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
                id: 'merchant-rev',
                label: 'Gross Sales',
                data: amounts,
                color: '#f97316',
                area: true,
                curve: 'catmullRom',
                showMark: ({ index }) =>
                  index === amounts.length - 1 || (maxVal > 0 && amounts[index] === maxVal),
                valueFormatter: (v: number | null) => formatTaka(v),
              },
            ]}
            hideLegend
            margin={{ top: 18, right: 18, bottom: 24, left: 4 }}
            sx={{
              '& .MuiAreaElement-series-merchant-rev': {
                fill: 'url(#merchantSalesGrad)',
              },
              '& .MuiLineElement-series-merchant-rev': {
                strokeWidth: 2.8,
              },
              '& .MuiChartsGrid-line': {
                strokeDasharray: '4 4',
                strokeOpacity: 0.45,
              },
            }}
          >
            <defs>
              <linearGradient id="merchantSalesGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#f97316" stopOpacity={isDark ? 0.34 : 0.26} />
                <stop offset="100%" stopColor="#f97316" stopOpacity={0.01} />
              </linearGradient>
            </defs>
          </LineChart>
        </div>
      </ThemeProvider>
    );
  }

  return (
    <ThemeProvider theme={theme}>
      <div className="w-full h-[250px]">
        <BarChart
          height={250}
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
              width: 42,
              valueFormatter: (val: number) => formatAxisTick(val, false),
              tickLabelStyle: { fontSize: 11 },
            },
          ]}
          series={[
            {
              id: 'merchant-orders',
              label: 'Orders',
              data: data.map((d) => d.orderCount),
              color: '#f97316',
              valueFormatter: (v: number | null) => `${v ?? 0} orders`,
              highlightScope: { highlight: 'item', fade: 'global' },
            },
          ]}
          hideLegend
          margin={{ top: 18, right: 16, bottom: 24, left: 4 }}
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

export interface MuiMerchantCodPieChartProps {
  netEarned: number;
  courierFees: number;
  fulfillmentFees: number;
}

/**
 * Authentic Solid Pie Chart (wedges meeting at center, innerRadius: 0)
 * matching Fulfillio's semantic settlement colors:
 * Emerald (Net Payout), Amber (Courier Charges), Rose (3PL Pick & Pack)
 */
export function MuiMerchantCodPieChart({
  netEarned,
  courierFees,
  fulfillmentFees,
}: MuiMerchantCodPieChartProps) {
  const theme = useMerchantMuiTheme();

  const rawData = useMemo(
    () => [
      { id: 0, value: Math.max(0, netEarned), label: 'Net Payout', color: '#10b981' },
      { id: 1, value: Math.max(0, courierFees), label: 'Courier Charges', color: '#f59e0b' },
      { id: 2, value: Math.max(0, fulfillmentFees), label: '3PL Pick & Pack', color: '#f43f5e' },
    ],
    [netEarned, courierFees, fulfillmentFees],
  );

  const total = useMemo(
    () => rawData.reduce((sum, item) => sum + item.value, 0),
    [rawData],
  );

  const isEmpty = total <= 0;
  const chartData = isEmpty
    ? [
        { id: 0, value: 82, label: 'Net Payout', color: '#10b981' },
        { id: 1, value: 13, label: 'Courier Charges', color: '#f59e0b' },
        { id: 2, value: 5, label: '3PL Pick & Pack', color: '#f43f5e' },
      ]
    : rawData.filter((d) => d.value > 0);

  return (
    <ThemeProvider theme={theme}>
      <div className="relative flex items-center justify-center w-[196px] h-[196px] mx-auto">
        <div className={isEmpty ? 'opacity-25 pointer-events-none' : ''}>
          <PieChart
            width={196}
            height={196}
            series={[
              {
                data: chartData,
                innerRadius: 0,
                outerRadius: 88,
                paddingAngle: 1.5,
                cornerRadius: 4,
                cx: 93,
                cy: 93,
                highlightScope: { fade: 'global', highlight: 'item' },
                highlighted: { additionalRadius: 5 },
                faded: { additionalRadius: -4, color: 'gray' },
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
      </div>
    </ThemeProvider>
  );
}
