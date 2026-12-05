'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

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
    const maxVal = Math.max(...data.map((d) => d.amount), 0);

    return (
      <div className="w-full h-[250px]">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={data} margin={{ top: 14, right: 18, bottom: 4, left: 0 }}>
            <defs>
              <linearGradient id="merchantSalesGrad" x1="0" y1="0" x2="0" y2="1">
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
              width={54}
              tickFormatter={(val: number) => formatAxisTick(val, true)}
              tick={{ fontSize: 11, fill: tickFill }}
              axisLine={false}
              tickLine={false}
            />
            <Tooltip
              contentStyle={tooltipStyle}
              formatter={(value: unknown) => [formatTaka(Number(value ?? 0)), 'Gross Sales']}
            />
            <Area
              type="monotone"
              dataKey="amount"
              name="Gross Sales"
              stroke="#f97316"
              strokeWidth={2.8}
              fill="url(#merchantSalesGrad)"
              dot={(props: any) => {
                const isHighlight =
                  props.index === data.length - 1 ||
                  (maxVal > 0 && props.payload?.amount === maxVal);
                if (!isHighlight) return <g key={`m-dot-${props.index}`} />;
                return (
                  <circle
                    key={`m-dot-${props.index}`}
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

  return (
    <div className="w-full h-[250px]">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 14, right: 16, bottom: 4, left: -12 }}>
          <CartesianGrid vertical={false} strokeDasharray="4 4" stroke={gridStroke} />
          <XAxis
            dataKey="label"
            tick={{ fontSize: 11, fontWeight: 500, fill: tickFill }}
            axisLine={false}
            tickLine={false}
          />
          <YAxis
            width={42}
            tickFormatter={(val: number) => formatAxisTick(val, false)}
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
            dataKey="orderCount"
            name="Orders"
            fill="#f97316"
            radius={[8, 8, 0, 0]}
            maxBarSize={36}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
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
  const isDark = useIsDarkMode();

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
    <div className="relative flex items-center justify-center w-[196px] h-[196px] mx-auto">
      <div className={isEmpty ? 'opacity-25 pointer-events-none' : ''}>
        <PieChart width={196} height={196}>
          <Pie
            data={chartData}
            dataKey="value"
            nameKey="label"
            cx="50%"
            cy="50%"
            innerRadius={0}
            outerRadius={88}
            paddingAngle={1.5}
            cornerRadius={4}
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
    </div>
  );
}
