import React, { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery } from "@apollo/client";
import { useWebSocket } from "../../context/WebSocketContext";
import { useToast } from "../../context/ToastContext";
import { GET_CONFIRMED_RESERVATIONS } from "../../graphql/queries";
import { SEAT_TABLE_RESERVATION } from "../../graphql/mutations";
import type { BranchReservation } from "../../types/table";
import {
    formatReservationTime,
    isReservationPending,
    isReservedTableBusy,
    minutesUntil,
    reservationCountdown,
    reservationStage,
    tableFromReservation,
    type ReservationStage,
} from "../../utils/tableReservations";
import {
    areReservationAlertsMuted,
    loadReservationAlertLog,
    saveReservationAlertLog,
    setReservationAlertsMuted,
} from "../../utils/reservationAlertLog";
import { playReservationChime } from "../../utils/reservationChime";
import {
    ReservationsListModal,
    ReservedTableModal,
} from "./TableReservationModals";

const POLL_MS = 60_000;
const TICK_MS = 10_000;
/** Los avisos previos se ocultan solos; el de cliente que no llegó espera a que lo cierren. */
const AUTO_HIDE_MS = 60_000;
const MAX_IN_BAR = 3;
const MAX_CARDS = 2;

const STAGE_TITLE: Record<ReservationStage, string> = {
    occupied: "Mesa reservada y sigue ocupada",
    soon: "Reserva próxima",
    now: "Es la hora de la reserva",
    late: "El cliente aún no llega",
};

type Tone = "blue" | "amber" | "red";

const CHIP_TONE: Record<Tone, string> = {
    blue: "bg-blue-600 text-white",
    amber: "bg-amber-400 text-slate-900",
    red: "bg-rose-600 text-white",
};

const CARD_TONE: Record<Tone, string> = {
    blue: "border-blue-500",
    amber: "border-amber-400",
    red: "border-rose-600",
};

function toneFor(res: BranchReservation, now: number): Tone {
    const stage = reservationStage(res, now);
    if (stage === "occupied" || (stage && isReservedTableBusy(res))) {
        return "red";
    }
    if (minutesUntil(res, now) < 0) return "red";
    return stage ? "amber" : "blue";
}

/** Con la hora: si la reserva se reprograma, vuelve a avisar. */
const alertKey = (res: BranchReservation, stage: ReservationStage) =>
    `${res.id}|${res.scheduledAt}|${stage}`;

interface ReservationRemindersProps {
    branchId: string;
    userId: string;
    /** Tras registrar la llegada o cancelar, para refrescar el plano. */
    onTablesChanged: () => void;
}

/** Franja con las reservas del día y avisos con sonido, visibles en cualquier pantalla. */
const ReservationReminders: React.FC<ReservationRemindersProps> = ({
    branchId,
    userId,
    onTablesChanged,
}) => {
    const { subscribe } = useWebSocket();
    const { showToast } = useToast();
    const [now, setNow] = useState(() => Date.now());
    const [log, setLog] = useState(loadReservationAlertLog);
    const [muted, setMuted] = useState(areReservationAlertsMuted);
    const [showList, setShowList] = useState(false);
    const [selected, setSelected] = useState<BranchReservation | null>(null);

    const { data, loading, error, refetch } = useQuery(
        GET_CONFIRMED_RESERVATIONS,
        {
            variables: { branchId },
            fetchPolicy: "network-only",
            pollInterval: POLL_MS,
        },
    );
    const [seatReservation, { loading: seating }] = useMutation(
        SEAT_TABLE_RESERVATION,
    );

    const reservations = useMemo<BranchReservation[]>(
        () => data?.tableReservationsByBranch ?? [],
        [data],
    );
    const pending = reservations.filter((r) => isReservationPending(r, now));
    const alerts = pending.flatMap((reservation) => {
        const stage = reservationStage(reservation, now);
        return stage
            ? [{ reservation, stage, key: alertKey(reservation, stage) }]
            : [];
    });
    const newKeys = alerts
        .map((a) => a.key)
        .filter((key) => !log.shown[key])
        .join("\n");
    const cards = alerts
        .filter(
            ({ key, stage }) =>
                log.shown[key] &&
                !log.closed[key] &&
                (stage === "late" || now - log.shown[key] < AUTO_HIDE_MS),
        )
        // El más reciente primero: es el que acaba de sonar.
        .sort((a, b) => log.shown[b.key] - log.shown[a.key])
        .slice(0, MAX_CARDS);

    useEffect(() => {
        const id = window.setInterval(() => setNow(Date.now()), TICK_MS);
        return () => window.clearInterval(id);
    }, []);

    useEffect(() => {
        if (!newKeys) return;
        // Se relee para no repetir el sonido si otra ventana ya avisó.
        const saved = loadReservationAlertLog();
        const unseen = newKeys.split("\n").filter((key) => !saved.shown[key]);
        const at = Date.now();
        for (const key of unseen) saved.shown[key] = at;
        saveReservationAlertLog(saved);
        setLog(saved);
        if (unseen.length > 0 && !areReservationAlertsMuted()) {
            playReservationChime();
        }
    }, [newKeys]);

    const pendingTableIds = useRef<Set<string>>(new Set());
    useEffect(() => {
        pendingTableIds.current = new Set(
            reservations.map((r) => String(r.tableId)),
        );
    }, [reservations]);

    useEffect(() => {
        let timer: number | undefined;
        const scheduleRefetch = () => {
            window.clearTimeout(timer);
            timer = window.setTimeout(() => {
                void refetch().catch(() => {});
            }, 1000);
        };
        const unsubscribers = [
            // Reservar y cancelar se anuncian con un mensaje a la sucursal.
            subscribe("broadcast_message", scheduleRefetch),
            subscribe("table_update", (message) => {
                const tableId = String(message.table_id ?? message.tableId);
                // Solo mesas con reserva: el resto no cambia la franja.
                if (pendingTableIds.current.has(tableId)) scheduleRefetch();
            }),
        ];
        return () => {
            window.clearTimeout(timer);
            unsubscribers.forEach((unsubscribe) => unsubscribe());
        };
    }, [subscribe, refetch]);

    const closeCard = (key: string) => {
        const saved = loadReservationAlertLog();
        saved.closed[key] = Date.now();
        saveReservationAlertLog(saved);
        setLog(saved);
    };

    const afterChange = (message: string) => {
        showToast(message, "success");
        setSelected(null);
        void refetch().catch(() => {});
        onTablesChanged();
    };

    // No se abre la orden: el usuario puede estar a mitad de un pedido o un cobro.
    const seatedMessage = (reservation: BranchReservation) =>
        `${reservation.guestName} en ${reservation.tableName}: tome la orden desde el plano`;

    const handleSeat = async (reservation: BranchReservation) => {
        try {
            const result = await seatReservation({
                variables: { branchId, reservationId: reservation.id, userId },
            });
            const payload = result.data?.seatTableReservation;
            if (!payload?.success) {
                showToast(
                    payload?.message || "No se pudo registrar la llegada",
                    "error",
                );
                return;
            }
            afterChange(seatedMessage(reservation));
        } catch (err: unknown) {
            showToast(
                err instanceof Error
                    ? err.message
                    : "No se pudo registrar la llegada",
                "error",
            );
        }
    };

    const toggleMuted = () => {
        setReservationAlertsMuted(!muted);
        setMuted(!muted);
        if (muted) playReservationChime();
    };

    return (
        <>
            {pending.length > 0 && (
                <div className="flex shrink-0 items-center gap-2 border-b border-slate-200 bg-white px-4 py-1.5 dark:border-slate-800 dark:bg-slate-950">
                    <div className="flex min-w-0 flex-1 items-center gap-2">
                        {pending.slice(0, MAX_IN_BAR).map((r, i) => (
                            <button
                                key={r.id}
                                type="button"
                                onClick={() => setSelected(r)}
                                title={`${formatReservationTime(r.scheduledAt)} · ${r.guestName} · ${r.guestCount} pers.`}
                                className={`min-w-0 truncate rounded-lg px-3 py-1.5 text-xs font-semibold ${i > 0 ? "hidden sm:block" : ""} ${CHIP_TONE[toneFor(r, now)]}`}
                            >
                                📅 {r.tableName}{" "}
                                <strong>{reservationCountdown(r, now)}</strong>
                                {isReservedTableBusy(r) && " · ocupada"} ·{" "}
                                {r.guestName}
                            </button>
                        ))}
                    </div>
                    <button
                        type="button"
                        onClick={() => setShowList(true)}
                        className="shrink-0 rounded-lg px-2 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-50 dark:text-blue-300 dark:hover:bg-slate-800"
                    >
                        Ver todas ({pending.length})
                    </button>
                    <button
                        type="button"
                        onClick={toggleMuted}
                        title={
                            muted
                                ? "Activar el sonido de los avisos"
                                : "Silenciar los avisos en este equipo"
                        }
                        aria-label={
                            muted
                                ? "Activar el sonido de los avisos"
                                : "Silenciar los avisos en este equipo"
                        }
                        className="shrink-0 rounded-lg px-2 py-1 text-base hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                        {muted ? "🔕" : "🔔"}
                    </button>
                </div>
            )}

            {cards.length > 0 && (
                <div className="fixed bottom-4 left-4 z-[10040] flex w-80 max-w-[calc(100vw-2rem)] flex-col gap-3">
                    {cards.map(({ reservation: r, stage, key }) => (
                        <div
                            key={key}
                            role="alert"
                            className={`rounded-2xl border-l-8 bg-white p-4 text-left shadow-2xl ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-700 ${CARD_TONE[toneFor(r, now)]}`}
                        >
                            <div className="flex items-start justify-between gap-2">
                                <p className="text-sm font-bold text-slate-900 dark:text-white">
                                    {STAGE_TITLE[stage]}
                                </p>
                                <button
                                    type="button"
                                    onClick={() => closeCard(key)}
                                    aria-label="Cerrar aviso"
                                    className="-mr-2 -mt-2 h-9 w-9 shrink-0 rounded-lg text-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                                >
                                    ×
                                </button>
                            </div>
                            <p className="mt-1 text-sm text-slate-700 dark:text-slate-200">
                                <strong>
                                    {r.tableName}
                                    {r.table?.floor?.name &&
                                        ` (${r.table.floor.name})`}
                                </strong>{" "}
                                · {r.guestName} · {r.guestCount} pers.
                            </p>
                            <p className="text-sm text-slate-700 dark:text-slate-200">
                                {formatReservationTime(r.scheduledAt)} ·{" "}
                                <strong>{reservationCountdown(r, now)}</strong>
                            </p>
                            {stage !== "occupied" && isReservedTableBusy(r) && (
                                <p className="text-sm font-semibold text-rose-600 dark:text-rose-400">
                                    La mesa sigue ocupada
                                </p>
                            )}
                            {stage === "late" && r.guestPhone && (
                                <p className="text-sm font-semibold text-slate-900 dark:text-white">
                                    📞 {r.guestPhone}
                                </p>
                            )}
                            <div className="mt-3 flex gap-2">
                                {(stage === "now" || stage === "late") &&
                                    !isReservedTableBusy(r) && (
                                        <button
                                            type="button"
                                            disabled={seating}
                                            onClick={() => void handleSeat(r)}
                                            className="flex-1 rounded-lg bg-indigo-600 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
                                        >
                                            Llegó
                                        </button>
                                    )}
                                <button
                                    type="button"
                                    onClick={() => setSelected(r)}
                                    className="flex-1 rounded-lg border border-slate-300 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-800"
                                >
                                    {stage === "late"
                                        ? "Ver o cancelar"
                                        : "Ver reserva"}
                                </button>
                            </div>
                        </div>
                    ))}
                </div>
            )}

            {showList && (
                <ReservationsListModal
                    reservations={reservations}
                    loading={loading}
                    error={error?.message}
                    onClose={() => setShowList(false)}
                    onSelect={(reservation) => {
                        setShowList(false);
                        setSelected(reservation);
                    }}
                />
            )}
            {selected && (
                <ReservedTableModal
                    table={tableFromReservation(selected)}
                    branchId={branchId}
                    userId={userId}
                    seatLabel="Cliente llegó"
                    onClose={() => setSelected(null)}
                    onCancelled={() => afterChange("Reserva cancelada")}
                    onEdited={() => afterChange("Reserva actualizada")}
                    onSeated={() => afterChange(seatedMessage(selected))}
                />
            )}
        </>
    );
};

export default ReservationReminders;
