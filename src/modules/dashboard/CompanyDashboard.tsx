import React, { useLayoutEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@apollo/client";
import { useAuth } from "../../hooks/useAuth";
import { GET_COMPANY_DASHBOARD } from "../../graphql/queries";
import { formatLocalDateYYYYMMDD } from "../../utils/localDateTime";
import {
    SALES_REPORT_PAYMENT_SUMMARY_ITEMS,
    type SalesReportPaymentSummary,
} from "../../utils/salesReportPaymentSummary";

const currencyFormatter = new Intl.NumberFormat("es-PE", {
    style: "currency",
    currency: "PEN",
    minimumFractionDigits: 2,
});

const compactCurrency = new Intl.NumberFormat("es-PE", {
    style: "currency",
    currency: "PEN",
    notation: "compact",
    maximumFractionDigits: 1,
});

const numberFormatter = new Intl.NumberFormat("es-PE", {
    maximumFractionDigits: 2,
});

type BranchRow = {
    branchId: string;
    branchName: string;
    expensesTotal: number;
    productsSoldQuantity: number;
    topProduct?: {
        name: string;
        quantity: number;
        code?: string | null;
    } | null;
    paymentSummary: Record<string, unknown>;
};

function summaryToPaymentSummary(
    summary: Record<string, unknown> | null | undefined,
): SalesReportPaymentSummary | null {
    if (!summary) return null;
    return {
        totalCash: Number(summary.totalCash ?? 0),
        totalYape: Number(summary.totalYape ?? 0),
        totalPlin: Number(summary.totalPlin ?? 0),
        totalCard: Number(summary.totalCard ?? 0),
        totalTransfer: Number(summary.totalTransfer ?? 0),
        totalRappi: Number(summary.totalRappi ?? 0),
        totalPedidoYa: Number(summary.totalPedidoYa ?? 0),
        totalLlamaFood: Number(summary.totalLlamaFood ?? 0),
        totalCredito: Number(summary.totalCredito ?? 0),
        totalOthers: Number(summary.totalOthers ?? 0),
    };
}

function niceCeil(max: number): number {
    if (!Number.isFinite(max) || max <= 0) return 1;
    const exp = Math.pow(10, Math.floor(Math.log10(max)));
    const f = max / exp;
    const nice = f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10;
    return nice * exp;
}

type YFormat = "currency" | "number" | "dish";

function formatYValue(value: number, format: YFormat): string {
    if (format === "currency") return compactCurrency.format(value);
    return numberFormatter.format(value);
}

function truncateDishLabel(name: string, max: number): string {
    const t = name.trim();
    if (t.length <= max) return t;
    return `${t.slice(0, max - 1)}…`;
}

export type LineSeries = {
    id: string;
    label: string;
    color: string;
    values: number[];
};

const COLUMN_MIN_PX = 84;

/**
 * Gráfico lineal: eje X = sedes (nombres legibles debajo), eje Y = valores.
 */
export function SedeLineChart({
    sedeLabels,
    series,
    yFormat = "currency",
    emptyMessage = "Sin datos",
    accentColor = "#6366f1",
    yColumnLabels,
}: {
    sedeLabels: string[];
    series: LineSeries[];
    yFormat?: YFormat;
    emptyMessage?: string;
    accentColor?: string;
    /** Nombres en columna Y (alineados a cada punto), p. ej. plato estrella */
    yColumnLabels?: string[];
}) {
    const n = sedeLabels.length;
    const dishMode = yFormat === "dish" || Boolean(yColumnLabels?.length);
    const pad = {
        top: 16,
        right: 16,
        bottom: 8,
        left: dishMode ? 148 : 48,
    };
    const plotH = 136;
    const minPlotW = Math.max(n * COLUMN_MIN_PX, 200);
    const containerRef = useRef<HTMLDivElement>(null);
    const [plotW, setPlotW] = useState(minPlotW);

    useLayoutEffect(() => {
        const el = containerRef.current;
        if (!el || n < 1) return;

        const update = () => {
            const available = el.clientWidth;
            const next = Math.max(
                minPlotW,
                available - pad.left - pad.right,
            );
            setPlotW(next);
        };

        update();
        const ro = new ResizeObserver(update);
        ro.observe(el);
        return () => ro.disconnect();
    }, [n, minPlotW, pad.left, pad.right]);

    const width = pad.left + plotW + pad.right;
    const height = pad.top + plotH + pad.bottom;

    const allValues = series.flatMap((s) => s.values);
    const dataMax = Math.max(...allValues, 0);
    const yMax = niceCeil(dataMax);
    const yTicks = 4;
    const singleSeries = series.length === 1 ? series[0] : null;

    if (!n || !series.length) {
        return (
            <div className="flex min-h-[140px] flex-col items-center justify-center gap-2 rounded-xl bg-slate-50/80 px-4 py-8 text-center dark:bg-slate-900/40">
                <span className="text-2xl opacity-40">📉</span>
                <p className="text-sm font-medium text-slate-500 dark:text-slate-400">
                    {emptyMessage}
                </p>
            </div>
        );
    }

    const columnStep = n > 0 ? plotW / n : plotW;
    const xAt = (i: number) => pad.left + columnStep / 2 + i * columnStep;

    const yAt = (v: number) => pad.top + plotH - (v / yMax) * plotH;

    const gradientId = `area-${series[0]?.id ?? "chart"}`;

    return (
        <div
            ref={containerRef}
            className="w-full overflow-x-auto rounded-xl bg-slate-50/90 p-3 dark:bg-slate-900/50"
        >
            <div
                className="w-full"
                style={{ minWidth: pad.left + minPlotW + pad.right }}
            >
                <svg
                    viewBox={`0 0 ${width} ${height}`}
                    className="block h-[168px] w-full"
                    preserveAspectRatio="xMidYMid meet"
                    role="img"
                    aria-label="Gráfico por sede"
                >
                    <defs>
                        {singleSeries && (
                            <linearGradient
                                id={gradientId}
                                x1="0"
                                y1="0"
                                x2="0"
                                y2="1"
                            >
                                <stop
                                    offset="0%"
                                    stopColor={accentColor}
                                    stopOpacity={0.28}
                                />
                                <stop
                                    offset="100%"
                                    stopColor={accentColor}
                                    stopOpacity={0}
                                />
                            </linearGradient>
                        )}
                    </defs>

                    {Array.from({ length: yTicks + 1 }, (_, i) => {
                        const v = (yMax * i) / yTicks;
                        const y = yAt(v);
                        return (
                            <g key={`ytick-${i}`}>
                                <line
                                    x1={pad.left}
                                    y1={y}
                                    x2={pad.left + plotW}
                                    y2={y}
                                    stroke="currentColor"
                                    className="text-slate-200 dark:text-slate-700"
                                    strokeWidth={1}
                                    strokeDasharray={i === 0 ? undefined : "5 5"}
                                />
                                {!dishMode && (
                                    <text
                                        x={pad.left - 10}
                                        y={y + 4}
                                        textAnchor="end"
                                        className="fill-slate-500 text-[11px] font-semibold dark:fill-slate-400"
                                    >
                                        {formatYValue(
                                            v,
                                            yFormat === "currency"
                                                ? "currency"
                                                : "number",
                                        )}
                                    </text>
                                )}
                            </g>
                        );
                    })}

                    <line
                        x1={pad.left}
                        y1={pad.top + plotH}
                        x2={pad.left + plotW}
                        y2={pad.top + plotH}
                        className="stroke-slate-300 dark:stroke-slate-600"
                        strokeWidth={1.5}
                    />

                    {singleSeries && (
                        <polygon
                            points={`${pad.left},${pad.top + plotH} ${singleSeries.values
                                .map((v, i) => `${xAt(i)},${yAt(v)}`)
                                .join(" ")} ${pad.left + plotW},${pad.top + plotH}`}
                            fill={`url(#${gradientId})`}
                        />
                    )}

                    {series.map((s) => {
                        const pts = s.values.map((v, i) => ({
                            x: xAt(i),
                            y: yAt(v),
                            v,
                        }));
                        return (
                            <g key={s.id}>
                                <polyline
                                    fill="none"
                                    stroke={s.color}
                                    strokeWidth={2.5}
                                    strokeLinejoin="round"
                                    strokeLinecap="round"
                                    points={pts
                                        .map((p) => `${p.x},${p.y}`)
                                        .join(" ")}
                                />
                                {pts.map((p, i) => {
                                    const dishLabel =
                                        yColumnLabels?.[i] ?? "";
                                    return (
                                        <g key={`${s.id}-${i}`}>
                                            {dishMode && (
                                                <text
                                                    x={pad.left - 10}
                                                    y={p.y + 4}
                                                    textAnchor="end"
                                                    className="fill-emerald-700 text-[10px] font-bold dark:fill-emerald-300"
                                                >
                                                    <title>{dishLabel}</title>
                                                    {truncateDishLabel(
                                                        dishLabel || "—",
                                                        28,
                                                    )}
                                                </text>
                                            )}
                                            <circle
                                                cx={p.x}
                                                cy={p.y}
                                                r={5}
                                                fill="white"
                                                stroke={s.color}
                                                strokeWidth={2.5}
                                                className="dark:fill-slate-950"
                                            >
                                                <title>
                                                    {sedeLabels[i]}
                                                    {dishLabel
                                                        ? ` · ${dishLabel}`
                                                        : ""}
                                                    {" — "}
                                                    {numberFormatter.format(
                                                        p.v,
                                                    )}{" "}
                                                    uds.
                                                </title>
                                            </circle>
                                        </g>
                                    );
                                })}
                            </g>
                        );
                    })}
                </svg>

                <div
                    className="mt-1 grid border-t border-slate-200/80 pt-2.5 dark:border-slate-700/80"
                    style={{
                        gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))`,
                        marginLeft: pad.left,
                        marginRight: pad.right,
                        width: plotW,
                    }}
                >
                    {sedeLabels.map((label, i) => (
                        <SedeLabelCell key={`${label}-${i}`} name={label} />
                    ))}
                </div>

                {series.length > 1 && (
                    <div className="mt-3 flex flex-wrap gap-2 border-t border-slate-200/80 pt-3 dark:border-slate-700/80">
                        {series.map((s) => (
                            <span
                                key={s.id}
                                className="inline-flex items-center gap-1.5 rounded-full bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 shadow-sm dark:bg-slate-800 dark:text-slate-200"
                            >
                                <span
                                    className="h-2 w-2 rounded-full"
                                    style={{ backgroundColor: s.color }}
                                />
                                {s.label}
                            </span>
                        ))}
                    </div>
                )}
            </div>
        </div>
    );
}

function SedeLabelCell({ name }: { name: string }) {
    return (
        <div className="px-0.5 text-center" title={name}>
            <span className="line-clamp-4 text-xs font-bold leading-snug text-slate-700 dark:text-slate-200">
                {name}
            </span>
        </div>
    );
}

type ChartTheme = {
    icon: string;
    accent: string;
    ring: string;
    chartColor: string;
};

const THEMES: Record<string, ChartTheme> = {
    sales: {
        icon: "📈",
        accent: "from-indigo-500 to-violet-600",
        ring: "ring-indigo-500/20",
        chartColor: "#6366f1",
    },
    expenses: {
        icon: "💸",
        accent: "from-rose-500 to-red-600",
        ring: "ring-rose-500/20",
        chartColor: "#f43f5e",
    },
    products: {
        icon: "🍽️",
        accent: "from-emerald-500 to-teal-600",
        ring: "ring-emerald-500/20",
        chartColor: "#10b981",
    },
    payments: {
        icon: "💳",
        accent: "from-amber-500 to-orange-600",
        ring: "ring-amber-500/20",
        chartColor: "#f59e0b",
    },
};

function ChartCard({
    themeKey,
    title,
    subtitle,
    yFormat = "currency",
    totalLabel,
    children,
}: {
    themeKey: keyof typeof THEMES;
    title: string;
    subtitle?: string;
    yFormat?: YFormat;
    totalLabel?: string;
    children: React.ReactNode;
}) {
    const theme = THEMES[themeKey];
    return (
        <section
            className={`flex flex-col overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-md ring-1 ${theme.ring} dark:border-slate-800 dark:bg-slate-950`}
        >
            <div
                className={`bg-gradient-to-r ${theme.accent} px-4 py-3 text-white`}
            >
                <div className="flex items-start justify-between gap-2">
                    <div>
                        <div className="flex items-center gap-2">
                            <span className="text-lg" aria-hidden>
                                {theme.icon}
                            </span>
                            <h2 className="text-base font-bold tracking-tight">
                                {title}
                            </h2>
                        </div>
                        {subtitle && (
                            <p className="mt-1 text-xs font-medium text-white/85">
                                {subtitle}
                            </p>
                        )}
                    </div>
                    {totalLabel && (
                        <span className="shrink-0 rounded-lg bg-white/20 px-2.5 py-1 text-xs font-bold backdrop-blur-sm">
                            {totalLabel}
                        </span>
                    )}
                </div>
                <p className="mt-2 text-[10px] font-semibold uppercase tracking-wider text-white/70">
                    Eje X: sedes · Eje Y:{" "}
                    {yFormat === "dish"
                        ? "plato estrella (nombre)"
                        : yFormat === "number"
                          ? "unidades"
                          : "soles (S/)"}
                </p>
            </div>
            <div className="p-4">{children}</div>
        </section>
    );
}

const CompanyDashboard: React.FC = () => {
    const { companyData } = useAuth();
    const companyId = companyData?.company?.id;

    const [startDate, setStartDate] = useState(() =>
        formatLocalDateYYYYMMDD(),
    );
    const [endDate, setEndDate] = useState(() => formatLocalDateYYYYMMDD());

    const { data, loading, error, refetch } = useQuery(GET_COMPANY_DASHBOARD, {
        variables: {
            companyId: companyId!,
            startDate,
            endDate,
        },
        skip: !companyId || !startDate || !endDate,
        fetchPolicy: "network-only",
    });

    const dashboard = data?.companyDashboard;

    const branches = useMemo(
        () => (dashboard?.branches ?? []) as BranchRow[],
        [dashboard?.branches],
    );

    const sedeLabels = useMemo(
        () => branches.map((b) => b.branchName),
        [branches],
    );

    const salesSeries: LineSeries[] = useMemo(
        () => [
            {
                id: "sales",
                label: "Ventas",
                color: THEMES.sales.chartColor,
                values: branches.map((b) =>
                    Number(b.paymentSummary?.totalAmount ?? 0),
                ),
            },
        ],
        [branches],
    );

    const expensesSeries: LineSeries[] = useMemo(
        () => [
            {
                id: "expenses",
                label: "Egresos",
                color: THEMES.expenses.chartColor,
                values: branches.map((b) => Number(b.expensesTotal ?? 0)),
            },
        ],
        [branches],
    );

    const starDishNames = useMemo(
        () =>
            branches.map((b) =>
                b.topProduct?.name?.trim()
                    ? b.topProduct.name.trim()
                    : "Sin ventas",
            ),
        [branches],
    );

    const productsSeries: LineSeries[] = useMemo(
        () => [
            {
                id: "products",
                label: "Plato estrella",
                color: THEMES.products.chartColor,
                values: branches.map((b) =>
                    Number(b.topProduct?.quantity ?? 0),
                ),
            },
        ],
        [branches],
    );

    const paymentSeries: LineSeries[] = useMemo(() => {
        const lines: LineSeries[] = [];
        for (const item of SALES_REPORT_PAYMENT_SUMMARY_ITEMS) {
            const values = branches.map((b) => {
                const s = summaryToPaymentSummary(b.paymentSummary);
                if (!s) return 0;
                return Number(s[item.key] ?? 0);
            });
            if (values.some((v) => v > 0)) {
                lines.push({
                    id: item.key,
                    label: item.label,
                    color: item.chartColor,
                    values,
                });
            }
        }
        return lines;
    }, [branches]);

    const totalSales = Number(dashboard?.summary?.totalAmount ?? 0);
    const totalExpenses = Number(dashboard?.totalExpenses ?? 0);
    const sedesWithStarDish = branches.filter((b) =>
        Boolean(b.topProduct?.name?.trim()),
    ).length;

    return (
        <div className="flex w-full min-w-0 flex-col gap-5">
            <div className="flex w-full flex-wrap items-end gap-4 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-950">
                <div>
                    <label className="mb-1 block text-xs font-bold uppercase tracking-wide text-slate-500">
                        Desde
                    </label>
                    <input
                        type="date"
                        value={startDate}
                        onChange={(e) => setStartDate(e.target.value)}
                        className="rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
                    />
                </div>
                <div>
                    <label className="mb-1 block text-xs font-bold uppercase tracking-wide text-slate-500">
                        Hasta
                    </label>
                    <input
                        type="date"
                        value={endDate}
                        onChange={(e) => setEndDate(e.target.value)}
                        className="rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
                    />
                </div>
                <button
                    type="button"
                    onClick={() => refetch()}
                    className="rounded-xl bg-indigo-600 px-5 py-2 text-sm font-semibold text-white shadow-md shadow-indigo-600/25 transition hover:bg-indigo-500"
                >
                    Actualizar
                </button>
                <p className="text-sm font-medium text-slate-600 dark:text-slate-400">
                    {companyData?.company?.denomination}
                    <span className="text-slate-400"> · todas las sedes</span>
                </p>
            </div>

            {loading && (
                <p className="text-sm font-medium text-slate-500">
                    Cargando dashboard…
                </p>
            )}
            {error && (
                <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-300">
                    {error.message}
                </p>
            )}

            {dashboard && (
                <div className="grid w-full min-w-0 grid-cols-1 gap-5 xl:grid-cols-2">
                    <ChartCard
                        themeKey="sales"
                        title="Ventas"
                        subtitle="Monto vendido por sede"
                        totalLabel={currencyFormatter.format(totalSales)}
                    >
                        <SedeLineChart
                            sedeLabels={sedeLabels}
                            series={salesSeries}
                            yFormat="currency"
                            accentColor={THEMES.sales.chartColor}
                            emptyMessage="Sin ventas en el periodo"
                        />
                    </ChartCard>

                    <ChartCard
                        themeKey="expenses"
                        title="Egresos"
                        subtitle="Egresos pagados por sede"
                        totalLabel={currencyFormatter.format(totalExpenses)}
                    >
                        <SedeLineChart
                            sedeLabels={sedeLabels}
                            series={expensesSeries}
                            yFormat="currency"
                            accentColor={THEMES.expenses.chartColor}
                            emptyMessage="Sin egresos en el periodo"
                        />
                    </ChartCard>

                    <ChartCard
                        themeKey="products"
                        title="Productos vendidos"
                        subtitle="Plato estrella (más vendido) en cada sede"
                        yFormat="dish"
                        totalLabel={`${sedesWithStarDish}/${branches.length} sedes`}
                    >
                        <SedeLineChart
                            sedeLabels={sedeLabels}
                            series={productsSeries}
                            yFormat="dish"
                            yColumnLabels={starDishNames}
                            accentColor={THEMES.products.chartColor}
                            emptyMessage="Sin platos vendidos en el periodo"
                        />
                    </ChartCard>

                    <ChartCard
                        themeKey="payments"
                        title="Métodos de pago"
                        subtitle="Una línea por cada método de cobro"
                    >
                        <SedeLineChart
                            sedeLabels={sedeLabels}
                            series={paymentSeries}
                            yFormat="currency"
                            accentColor={THEMES.payments.chartColor}
                            emptyMessage="Sin cobros por método de pago"
                        />
                    </ChartCard>
                </div>
            )}
        </div>
    );
};

export default CompanyDashboard;