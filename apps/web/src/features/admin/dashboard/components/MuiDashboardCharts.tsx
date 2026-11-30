'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { LineChart } from '@mui/x-charts/LineChart';
import { BarChart } from '@mui/x-charts/BarChart';
import {
  AdminOperationsCourierDto,
  AdminOperationsDashboardDto,
  FinanceTimeSeriesBucketDto,
} from '@fulfillio/contracts';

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

function useDashboardMuiTheme() {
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

export type OperationsChartMode = 'velocity' | 'pipeline' | 'couriers';

export interface MuiOperationsChartProps {
  mode: OperationsChartMode;
  buckets: FinanceTimeSeriesBucketDto[];
  pipeline: AdminOperationsDashboardDto['pipeline'];
  couriers: AdminOperationsCourierDto[];
}

export function MuiOperationsChart({
  mode,
  buckets,
  pipeline,
  couriers,
}: MuiOperationsChartProps) {
  const theme = useDashboardMuiTheme();
  const isDark = useIsDarkMode();

  // 1. 7-Day Order Velocity Smooth Area Chart
  if (mode === 'velocity') {
    if (buckets.length === 0) {
      return (
        <div className="h-[250px] flex items-center justify-center text-xs text-slate-400 bg-slate-50/50 dark:bg-navy-950/40 rounded-2xl border border-dashed border-slate-200 dark:border-white/10">
          No 7-day order activity recorded yet
        </div>
      );
    }

    const labels = buckets.map((b) => b.label);
    const totalOrders = buckets.map((b) => b.totalOrders);
    const deliveredOrders = buckets.map((b) => b.deliveredOrders);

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
                width: 42,
                tickLabelStyle: { fontSize: 11 },
              },
            ]}
            series={[
              {
                id: 'ops-total-orders',
                label: 'Total Orders',
                data: totalOrders,
                color: '#f97316',
                area: true,
                curve: 'catmullRom',
                showMark: ({ index }) =>
                  index === totalOrders.length - 1 ||
                  totalOrders[index] === Math.max(...totalOrders),
                valueFormatter: (v: number | null) => `${v ?? 0} orders`,
              },
              {
                id: 'ops-delivered-orders',
                label: 'Delivered',
                data: deliveredOrders,
                color: '#10b981',
                curve: 'catmullRom',
                showMark: false,
                valueFormatter: (v: number | null) => `${v ?? 0} delivered`,
              },
            ]}
            margin={{ top: 20, right: 18, bottom: 24, left: 4 }}
            slotProps={{
              legend: {
                direction: 'horizontal',
                position: { vertical: 'top', horizontal: 'center' },
              },
            }}
            sx={{
              '& .MuiAreaElement-series-ops-total-orders': {
                fill: 'url(#opsVelocityGrad)',
              },
              '& .MuiLineElement-series-ops-total-orders': {
                strokeWidth: 2.8,
              },
              '& .MuiLineElement-series-ops-delivered-orders': {
                strokeWidth: 2.2,
                strokeDasharray: '5 4',
              },
              '& .MuiChartsGrid-line': {
                strokeDasharray: '4 4',
                strokeOpacity: 0.45,
              },
            }}
          >
            <defs>
              <linearGradient id="opsVelocityGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#f97316" stopOpacity={isDark ? 0.34 : 0.26} />
                <stop offset="100%" stopColor="#f97316" stopOpacity={0.01} />
              </linearGradient>
            </defs>
          </LineChart>
        </div>
      </ThemeProvider>
    );
  }

  // 2. Live Order Pipeline Breakdown Bar Chart
  if (mode === 'pipeline') {
    const stages = [
      { label: 'New', value: pipeline.pendingCount },
      { label: 'Picking', value: pipeline.pickingAndAllocatedCount },
      { label: 'Packed', value: pipeline.packedAndReadyCount },
      { label: 'In Transit', value: pipeline.dispatchedInTransitCount },
      { label: 'Delivered', value: pipeline.totalDeliveredAllTime },
      { label: 'RTO/Hold', value: pipeline.returnedCount + pipeline.onHoldCount },
    ];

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
                data: stages.map((s) => s.label),
                tickLabelStyle: { fontSize: 11, fontWeight: 500 },
              },
            ]}
            yAxis={[
              {
                width: 42,
                tickLabelStyle: { fontSize: 11 },
              },
            ]}
            series={[
              {
                id: 'pipeline-count',
                label: 'Orders',
                data: stages.map((s) => s.value),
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

  // 3. Courier Volume Comparison Bar Chart
  if (couriers.length === 0) {
    return (
      <div className="h-[250px] flex items-center justify-center text-xs text-slate-400 bg-slate-50/50 dark:bg-navy-950/40 rounded-2xl border border-dashed border-slate-200 dark:border-white/10">
        No courier dispatches recorded yet
      </div>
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
              data: couriers.map((c) => c.label),
              tickLabelStyle: { fontSize: 11, fontWeight: 500 },
            },
          ]}
          yAxis={[
            {
              width: 42,
              tickLabelStyle: { fontSize: 11 },
            },
          ]}
          series={[
            {
              id: 'courier-delivered',
              label: 'Delivered',
              data: couriers.map((c) => c.deliveredCount),
              color: '#10b981',
              valueFormatter: (v: number | null) => `${v ?? 0} delivered`,
              highlightScope: { highlight: 'item', fade: 'global' },
            },
            {
              id: 'courier-transit',
              label: 'In Transit',
              data: couriers.map((c) => c.inTransitCount),
              color: '#f97316',
              valueFormatter: (v: number | null) => `${v ?? 0} in transit`,
              highlightScope: { highlight: 'item', fade: 'global' },
            },
            {
              id: 'courier-rto',
              label: 'Returned',
              data: couriers.map((c) => c.returnedCount),
              color: '#f43f5e',
              valueFormatter: (v: number | null) => `${v ?? 0} returned`,
              highlightScope: { highlight: 'item', fade: 'global' },
            },
          ]}
          margin={{ top: 20, right: 16, bottom: 24, left: 4 }}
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
