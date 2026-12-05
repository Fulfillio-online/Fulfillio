'use client';

import React, { useEffect, useState } from 'react';
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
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

  // 1. 7-Day Order Velocity Smooth Area Chart
  if (mode === 'velocity') {
    if (buckets.length === 0) {
      return (
        <div className="h-[250px] flex items-center justify-center text-xs text-slate-400 bg-slate-50/50 dark:bg-navy-950/40 rounded-2xl border border-dashed border-slate-200 dark:border-white/10">
          No 7-day order activity recorded yet
        </div>
      );
    }

    const maxTotal = Math.max(...buckets.map((b) => b.totalOrders), 0);

    return (
      <div className="w-full h-[250px]">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={buckets} margin={{ top: 10, right: 18, bottom: 4, left: -12 }}>
            <defs>
              <linearGradient id="opsVelocityGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#f97316" stopOpacity={isDark ? 0.34 : 0.26} />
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
              width={42}
              tick={{ fontSize: 11, fill: tickFill }}
              axisLine={false}
              tickLine={false}
              allowDecimals={false}
            />
            <Tooltip
              contentStyle={tooltipStyle}
              formatter={(value: unknown, name: unknown) => [
                name === 'Total Orders'
                  ? `${Number(value ?? 0)} orders`
                  : `${Number(value ?? 0)} delivered`,
                String(name ?? ''),
              ]}
            />
            <Legend
              verticalAlign="top"
              align="center"
              iconType="circle"
              wrapperStyle={{ fontSize: 11, paddingBottom: 8 }}
            />
            <Area
              type="monotone"
              dataKey="totalOrders"
              name="Total Orders"
              stroke="#f97316"
              strokeWidth={2.8}
              fill="url(#opsVelocityGrad)"
              dot={(props: any) => {
                const isHighlight =
                  props.index === buckets.length - 1 ||
                  (maxTotal > 0 && props.payload?.totalOrders === maxTotal);
                if (!isHighlight) return <g key={`dot-${props.index}`} />;
                return (
                  <circle
                    key={`dot-${props.index}`}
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
            <Line
              type="monotone"
              dataKey="deliveredOrders"
              name="Delivered"
              stroke="#10b981"
              strokeWidth={2.2}
              strokeDasharray="5 4"
              dot={false}
              activeDot={{ r: 4, fill: '#10b981' }}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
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
      <div className="w-full h-[250px]">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={stages} margin={{ top: 14, right: 16, bottom: 4, left: -12 }}>
            <CartesianGrid vertical={false} strokeDasharray="4 4" stroke={gridStroke} />
            <XAxis
              dataKey="label"
              tick={{ fontSize: 11, fontWeight: 500, fill: tickFill }}
              axisLine={false}
              tickLine={false}
            />
            <YAxis
              width={42}
              tick={{ fontSize: 11, fill: tickFill }}
              axisLine={false}
              tickLine={false}
              allowDecimals={false}
            />
            <Tooltip
              cursor={{ fill: isDark ? 'rgba(255,255,255,0.04)' : 'rgba(15,23,42,0.04)' }}
              contentStyle={tooltipStyle}
              formatter={(value: unknown) => [`${Number(value ?? 0)} orders`, 'Orders']}
            />
            <Bar
              dataKey="value"
              name="Orders"
              fill="#f97316"
              radius={[8, 8, 0, 0]}
              maxBarSize={42}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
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
    <div className="w-full h-[250px]">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={couriers} margin={{ top: 10, right: 16, bottom: 4, left: -12 }}>
          <CartesianGrid vertical={false} strokeDasharray="4 4" stroke={gridStroke} />
          <XAxis
            dataKey="label"
            tick={{ fontSize: 11, fontWeight: 500, fill: tickFill }}
            axisLine={false}
            tickLine={false}
          />
          <YAxis
            width={42}
            tick={{ fontSize: 11, fill: tickFill }}
            axisLine={false}
            tickLine={false}
            allowDecimals={false}
          />
          <Tooltip
            cursor={{ fill: isDark ? 'rgba(255,255,255,0.04)' : 'rgba(15,23,42,0.04)' }}
            contentStyle={tooltipStyle}
            formatter={(value: unknown, name: unknown) => [
              `${Number(value ?? 0)} ${String(name ?? '').toLowerCase()}`,
              String(name ?? ''),
            ]}
          />
          <Legend
            verticalAlign="top"
            align="center"
            iconType="circle"
            wrapperStyle={{ fontSize: 11, paddingBottom: 8 }}
          />
          <Bar
            dataKey="deliveredCount"
            name="Delivered"
            fill="#10b981"
            radius={[6, 6, 0, 0]}
            maxBarSize={26}
          />
          <Bar
            dataKey="inTransitCount"
            name="In Transit"
            fill="#f97316"
            radius={[6, 6, 0, 0]}
            maxBarSize={26}
          />
          <Bar
            dataKey="returnedCount"
            name="Returned"
            fill="#f43f5e"
            radius={[6, 6, 0, 0]}
            maxBarSize={26}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
