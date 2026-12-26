import React, { useEffect, useState } from "react";
import { useQuery } from "@apollo/client";
import { useAuth } from "../../hooks/useAuth";
import { GET_RESERVATION_HISTORY } from "../../graphql/queries";
import { formatLocalDateYYYYMMDD } from "../../utils/localDateTime";
import { getPaymentMethodLabel } from "../../utils/paymentMethodLabels";
import { formatScheduledDisplay } from "../../utils/tableReservations";

type HistoryStatus =
    | "CONFIRMED"
    | "UNCLOSED"
    | "SEATED"
    | "CANCELLED"
    | "NO_SHOW";

interface HistoryItem {
    id: string;
    status: HistoryStatus;
    scheduledAt: string;
    tableName: string;
    floorName: string;
    guestName: string;
    guestPhone: string;
    guestCount: number;
    notes: string;
    createdAt: string;
    createdByName: string;
    closedAt?: string | null;
    closedByName: string;
    closeReason: string;
    orderNumber?: string | null;
    documents: string[];
    depositStatus?: string | null;
    depositMethod?: string | null;
    depositAmount: number;
    depositApplied: number;
    depositRefunded: number;
}

interface HistorySummary {
    total: number;
    confirmed: number;
    unclosed: number;
    seated: number;
    cancelled: number;
    noShow: number;
    depositReceived: number;
    depositApplied: number;
    depositRefunded: number;
    depositRetained: number;
    depositHeld: number;
}

const PAGE_SIZE = 20;
const DEFAULT_DAYS = 30;

const STATUS: Record<HistoryStatus, { label: string; tone: string }> = {
    SEATED: {
        label: "Atendida",
        tone: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300",
    },
    NO_SHOW: {
        label: "No asistió",
        tone: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300",
    },
    CANCELLED: {
        label: "Cancelada",
        tone: "bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300",
    },
    CONFIRMED: {
        label: "Pendiente",
        tone: "bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300",
    },
    UNCLOSED: {
        label: "Sin cerrar",
        tone: "bg-slate-200 text-slate-800 dark:bg-slate-700 dark:text-slate-200",
    },
};

const DEPOSIT_STATUS: Record<string, string> = {
    HELD: "En caja",
    APPLIED: "Aplicado",
    REFUNDED: "Devuelto",
    RETAINED: "Retenido",
    NOT_REGISTERED: "Anotado, sin ingreso a caja",
};

const FILTERS: { value: HistoryStatus | ""; label: string; count: keyof HistorySummary }[] = [
    { value: "", label: "Todas", count: "total" },
    { value: "SEATED", label: "Atendidas", count: "seated" },
    { value: "NO_SHOW", label: "No asistieron", count: "noShow" },
    { value: "CANCELLED", label: "Canceladas", count: "cancelled" },
    { value: "CONFIRMED", label: "Pendientes", count: "confirmed" },
    { value: "UNCLOSED", label: "Sin cerrar", count: "unclosed" },
];

const DEPOSIT_TOTALS: { label: string; key: keyof HistorySummary }[] = [
    { label: "Recibido", key: "depositReceived" },
    { label: "Aplicado a cuentas", key: "depositApplied" },
    { label: "Devuelto", key: "depositRefunded" },
    { label: "Retenido", key: "depositRetained" },
    { label: "Por aplicar", key: "depositHeld" },
];

const money = (value: number) => `S/ ${Number(value || 0).toFixed(2)}`;

const daysFromToday = (days: number) => {
    const date = new Date();
    date.setDate(date.getDate() + days);
    return formatLocalDateYYYYMMDD(date);
};

const Detail: React.FC<{ label: string; children: React.ReactNode }> = ({
    label,
    children,
}) => (
    <div>
        <dt className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            {label}
        </dt>
        <dd className="text-sm text-slate-800 dark:text-slate-100">
            {children}
        </dd>
    </div>
);

const ItemDetail: React.FC<{ item: HistoryItem }> = ({ item }) => (
    <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Detail label="Registrada por">
            {item.createdByName || "—"},{" "}
            {formatScheduledDisplay(item.createdAt)}
        </Detail>
        {item.closedAt && (
            <Detail
                label={
                    item.status === "NO_SHOW"
                        ? "Marcó que no asistió"
                        : "Cancelada por"
                }
            >
                {item.closedByName || "—"},{" "}
                {formatScheduledDisplay(item.closedAt)}
            </Detail>
        )}
        {item.closeReason && (
            <Detail label="Motivo">{item.closeReason}</Detail>
        )}
        {item.orderNumber && (
            <Detail label="Orden">N.º {item.orderNumber}</Detail>
        )}
        {item.documents.length > 0 && (
            <Detail label="Comprobante">{item.documents.join(", ")}</Detail>
        )}
        {item.depositStatus && (
            <Detail label="Adelanto">
                {money(item.depositAmount)}
                {item.depositMethod &&
                    ` en ${getPaymentMethodLabel(item.depositMethod)}`}
                {item.depositApplied > 0 &&
                    ` · ${money(item.depositApplied)} aplicado a la cuenta`}
                {item.depositRefunded > 0 &&
                    ` · ${money(item.depositRefunded)} devuelto`}
                {item.depositStatus === "RETAINED" &&
                    ` · ${money(item.depositAmount - item.depositRefunded)} retenido`}
                {item.depositStatus === "HELD" && " · sigue en caja"}
                {item.depositStatus === "NOT_REGISTERED" &&
                    " · solo anotado, no entró a caja"}
            </Detail>
        )}
        {item.notes && <Detail label="Notas">{item.notes}</Detail>}
        {item.status === "UNCLOSED" && (
            <Detail label="Falta cerrarla">
                Ábrela en Mesas, botón Reservas, y registra la llegada, la
                cancelación o que no asistió.
            </Detail>
        )}
    </dl>
);

const ReportReservations: React.FC = () => {
    const { companyData } = useAuth();
    const branchId = companyData?.branch?.id;

    const [startDate, setStartDate] = useState(() =>
        daysFromToday(-DEFAULT_DAYS),
    );
    const [endDate, setEndDate] = useState(() => daysFromToday(0));
    const [status, setStatus] = useState<HistoryStatus | "">("");
    const [searchText, setSearchText] = useState("");
    const [search, setSearch] = useState("");
    const [page, setPage] = useState(1);
    const [openId, setOpenId] = useState<string | null>(null);

    useEffect(() => {
        const id = window.setTimeout(() => setSearch(searchText.trim()), 400);
        return () => window.clearTimeout(id);
    }, [searchText]);

    useEffect(() => {
        setPage(1);
        setOpenId(null);
    }, [startDate, endDate, status, search]);

    const badRange = Boolean(startDate && endDate && startDate > endDate);
    const { data, previousData, loading, error, refetch } = useQuery(
        GET_RESERVATION_HISTORY,
        {
            variables: {
                branchId: branchId!,
                startDate,
                endDate,
                status: status || null,
                search: search || null,
                page,
                pageSize: PAGE_SIZE,
            },
            skip: !branchId || !startDate || !endDate || badRange,
            fetchPolicy: "network-only",
        },
    );

    // Al cambiar un filtro se conserva lo anterior mientras llega lo nuevo.
    const history = (data ?? previousData)?.reservationHistory;
    const summary: HistorySummary | undefined = history?.summary;
    const items: HistoryItem[] = history?.items ?? [];
    const totalCount: number = history?.totalCount ?? 0;
    const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));
    const problem = badRange
        ? "La fecha «Desde» no puede ser posterior a «Hasta»."
        : error?.message;

    const fieldClass =
        "mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100";
    const labelClass =
        "block text-sm font-medium text-slate-700 dark:text-slate-300";
    const pageButton =
        "rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200";

    return (
        <div className="flex w-full flex-col gap-5 p-4 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
                    Historial de reservas
                </h1>
                <button
                    type="button"
                    onClick={() => void refetch()}
                    disabled={loading || badRange}
                    className={pageButton}
                >
                    {loading ? "Actualizando…" : "Actualizar"}
                </button>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                <label className={labelClass}>
                    Desde
                    <input
                        type="date"
                        className={fieldClass}
                        value={startDate}
                        onChange={(e) => setStartDate(e.target.value)}
                    />
                </label>
                <label className={labelClass}>
                    Hasta
                    <input
                        type="date"
                        className={fieldClass}
                        value={endDate}
                        onChange={(e) => setEndDate(e.target.value)}
                    />
                </label>
                <label className={`${labelClass} sm:col-span-2`}>
                    Cliente o teléfono
                    <input
                        type="search"
                        className={fieldClass}
                        value={searchText}
                        onChange={(e) => setSearchText(e.target.value)}
                    />
                </label>
            </div>

            <div className="flex flex-wrap gap-2">
                {FILTERS.map((f) => (
                    <button
                        key={f.value}
                        type="button"
                        aria-pressed={status === f.value}
                        onClick={() => setStatus(f.value)}
                        className={`rounded-xl px-4 py-2 text-sm font-semibold ${
                            status === f.value
                                ? "bg-blue-600 text-white"
                                : "bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50 dark:bg-slate-900 dark:text-slate-200 dark:ring-slate-700 dark:hover:bg-slate-800"
                        }`}
                    >
                        {f.label} ({summary?.[f.count] ?? 0})
                    </button>
                ))}
            </div>

            {summary && summary.depositReceived > 0 && (
                <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                    <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                        Adelantos de estas fechas
                    </h2>
                    <dl className="mt-3 grid grid-cols-2 gap-4 sm:grid-cols-5">
                        {DEPOSIT_TOTALS.map((t) => (
                            <div key={t.key}>
                                <dt className="text-xs text-slate-500 dark:text-slate-400">
                                    {t.label}
                                </dt>
                                <dd className="text-lg font-bold tabular-nums text-slate-900 dark:text-white">
                                    {money(summary[t.key])}
                                </dd>
                            </div>
                        ))}
                    </dl>
                </div>
            )}

            {problem ? (
                <p className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm font-semibold text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300">
                    {problem}
                </p>
            ) : items.length === 0 ? (
                <p className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
                    {loading
                        ? "Cargando…"
                        : "No hay reservas con estos filtros."}
                </p>
            ) : (
                <div
                    className={`overflow-x-auto rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 ${loading ? "opacity-60" : ""}`}
                >
                    <table className="w-full min-w-[760px] text-left text-sm text-slate-700 dark:text-slate-200">
                        <thead className="border-b border-slate-200 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                            <tr>
                                <th className="px-4 py-3">Fecha y hora</th>
                                <th className="px-4 py-3">Cliente</th>
                                <th className="px-4 py-3">Mesa</th>
                                <th className="px-4 py-3">Personas</th>
                                <th className="px-4 py-3">Estado</th>
                                <th className="px-4 py-3">Adelanto</th>
                                <th className="px-4 py-3">
                                    <span className="sr-only">Detalle</span>
                                </th>
                            </tr>
                        </thead>
                        <tbody>
                            {items.map((item) => {
                                const open = openId === item.id;
                                const state = STATUS[item.status];
                                return (
                                    <React.Fragment key={item.id}>
                                        <tr
                                            onClick={() =>
                                                setOpenId(open ? null : item.id)
                                            }
                                            className="cursor-pointer border-b border-slate-100 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/60"
                                        >
                                            <td className="whitespace-nowrap px-4 py-3">
                                                {formatScheduledDisplay(
                                                    item.scheduledAt,
                                                )}
                                            </td>
                                            <td className="px-4 py-3">
                                                <span className="block max-w-[16rem] truncate font-semibold text-slate-900 dark:text-white">
                                                    {item.guestName}
                                                </span>
                                                {item.guestPhone && (
                                                    <span className="block text-xs text-slate-500 dark:text-slate-400">
                                                        {item.guestPhone}
                                                    </span>
                                                )}
                                            </td>
                                            <td className="px-4 py-3">
                                                {item.tableName}
                                                <span className="block text-xs text-slate-500 dark:text-slate-400">
                                                    {item.floorName}
                                                </span>
                                            </td>
                                            <td className="px-4 py-3 tabular-nums">
                                                {item.guestCount}
                                            </td>
                                            <td className="px-4 py-3">
                                                <span
                                                    className={`whitespace-nowrap rounded-lg px-2 py-1 text-xs font-semibold ${state?.tone ?? ""}`}
                                                >
                                                    {state?.label ??
                                                        item.status}
                                                </span>
                                            </td>
                                            <td className="px-4 py-3">
                                                {item.depositStatus ? (
                                                    <>
                                                        <span className="whitespace-nowrap font-semibold tabular-nums">
                                                            {money(
                                                                item.depositAmount,
                                                            )}
                                                        </span>
                                                        <span className="block text-xs text-slate-500 dark:text-slate-400">
                                                            {
                                                                DEPOSIT_STATUS[
                                                                    item
                                                                        .depositStatus
                                                                ]
                                                            }
                                                        </span>
                                                    </>
                                                ) : (
                                                    "—"
                                                )}
                                            </td>
                                            <td className="px-4 py-3 text-right">
                                                <button
                                                    type="button"
                                                    aria-expanded={open}
                                                    className="rounded-lg px-2 py-1 text-xs font-semibold text-blue-700 dark:text-blue-300"
                                                >
                                                    {open
                                                        ? "Ocultar"
                                                        : "Detalle"}
                                                </button>
                                            </td>
                                        </tr>
                                        {open && (
                                            <tr className="border-b border-slate-100 bg-slate-50 dark:border-slate-800 dark:bg-slate-950/60">
                                                <td
                                                    colSpan={7}
                                                    className="px-4 py-4"
                                                >
                                                    <ItemDetail item={item} />
                                                </td>
                                            </tr>
                                        )}
                                    </React.Fragment>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
            )}

            {!problem && totalCount > PAGE_SIZE && (
                <div className="flex items-center justify-end gap-3">
                    <button
                        type="button"
                        disabled={loading || page <= 1}
                        onClick={() => setPage(page - 1)}
                        className={pageButton}
                    >
                        Anterior
                    </button>
                    <span className="text-sm tabular-nums text-slate-600 dark:text-slate-300">
                        {page} de {totalPages}
                    </span>
                    <button
                        type="button"
                        disabled={loading || page >= totalPages}
                        onClick={() => setPage(page + 1)}
                        className={pageButton}
                    >
                        Siguiente
                    </button>
                </div>
            )}
        </div>
    );
};

export default ReportReservations;
