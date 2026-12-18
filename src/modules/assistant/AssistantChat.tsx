import React, { useEffect, useRef, useState } from "react";
import { useMutation, useQuery } from "@apollo/client";
import { ASK_ASSISTANT } from "../../graphql/mutations";
import { GET_ASSISTANT_STATUS } from "../../graphql/queries";
import { useAuth } from "../../hooks/useAuth";
import { useUserPermissions } from "../../hooks/useUserPermissions";
import { useToast } from "../../context/ToastContext";
import Markdown from "../../components/Markdown";
import { useResponsive } from "../../hooks/useResponsive";

export type AssistantChatProps = {
    /** `header`: botón en la barra superior del dashboard (no flotante). */
    triggerMode?: "floating" | "header";
};

interface ChatMessage {
    id: string;
    role: "user" | "assistant";
    text: string;
    toolsUsed?: string[];
    inputTokens?: number;
    outputTokens?: number;
    isError?: boolean;
}

const SUGGESTIONS = [
    "¿Cuánto vendí hoy?",
    "¿Cuáles fueron los 5 productos más vendidos este mes?",
    "Resumen de caja de esta semana",
    "¿Cuánto compré este mes y a qué proveedores?",
    "¿Cuál fue mi última compra?",
    "¿Cuál es la última factura emitida?",
    "¿Qué productos están por agotarse?",
    "¿En qué estado está la mesa 01 del piso 7?",
];

/**
 * Panel de chat del asistente financiero IA.
 * Solo se muestra a quien tenga el permiso `assistant.use` (ADMIN).
 * No guarda claves: la configuración vive en el servidor.
 */
const AssistantChat: React.FC<AssistantChatProps> = ({
    triggerMode = "floating",
}) => {
    const { companyData, user } = useAuth();
    const { hasPermission } = useUserPermissions();
    const { showToast } = useToast();
    const { isPosTouchScreen, isMobile } = useResponsive();

    const [open, setOpen] = useState(false);
    const [question, setQuestion] = useState("");
    const [scope, setScope] = useState<"branch" | "company">("branch");
    const [start, setStart] = useState("");
    const [end, setEnd] = useState("");
    const [messages, setMessages] = useState<ChatMessage[]>([]);
    const bottomRef = useRef<HTMLDivElement | null>(null);

    const { data: statusData, error: statusError } = useQuery(
        GET_ASSISTANT_STATUS,
        {
            skip: !open,
            fetchPolicy: "network-only",
        },
    );
    const [askAssistant, { loading }] = useMutation(ASK_ASSISTANT, {
        // Actualiza el medidor de tokens tras cada consulta.
        refetchQueries: [{ query: GET_ASSISTANT_STATUS }],
    });

    useEffect(() => {
        bottomRef.current?.scrollIntoView({ behavior: "smooth" });
    }, [messages, loading]);

    // ADMIN con assistant.use, y también cuentas de soporte.
    if (!hasPermission("assistant.use") && !user?.isSupport) return null;

    const status = statusData?.assistantStatus;
    const branchId = companyData?.branch?.id;
    const statusReady = !!status && status.isEnabled && status.hasApiKey;
    const canAsk = !!branchId && !loading && statusReady;

    const formatNumber = (value?: number | null) =>
        (value ?? 0).toLocaleString("es-PE");
    const tokensUsed = status?.tokensUsedMonth ?? 0;
    const tokenLimit = status?.monthlyTokenLimit ?? null;
    const tokensPercent = status?.tokensRemainingPercent ?? null;
    const lowTokens =
        tokensPercent !== null && tokensPercent !== undefined && tokensPercent <= 20;

    const send = async (text?: string) => {
        const value = (text ?? question).trim();
        if (!value || !canAsk) return;

        setMessages((prev) => [
            ...prev,
            { id: `u-${Date.now()}`, role: "user", text: value },
        ]);
        setQuestion("");

        try {
            const { data } = await askAssistant({
                variables: {
                    question: value,
                    scope,
                    start: start || undefined,
                    end: end || undefined,
                },
            });
            const result = data?.askAssistant;
            setMessages((prev) => [
                ...prev,
                {
                    id: `a-${Date.now()}`,
                    role: "assistant",
                    text: result?.success
                        ? result.answer
                        : result?.message || "No se pudo obtener respuesta",
                    toolsUsed: result?.toolsUsed || [],
                    inputTokens: result?.inputTokens || 0,
                    outputTokens: result?.outputTokens || 0,
                    isError: !result?.success,
                },
            ]);
        } catch (err: any) {
            const message =
                err?.graphQLErrors?.[0]?.message ||
                err?.message ||
                "Error al consultar el asistente";
            showToast(message, "error");
            setMessages((prev) => [
                ...prev,
                {
                    id: `a-${Date.now()}`,
                    role: "assistant",
                    text: message,
                    isError: true,
                },
            ]);
        }
    };

    const headerTriggerClass = `flex shrink-0 items-center gap-2 rounded-xl border border-slate-200 bg-white text-sm font-semibold text-slate-900 shadow-sm transition hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-800 dark:text-white dark:hover:bg-slate-700 ${
        isPosTouchScreen ? "h-11" : "h-12"
    } ${isMobile ? "px-3 text-xs" : "px-4"}`;

    return (
        <>
            {!open && triggerMode === "floating" && (
                <button
                    type="button"
                    onClick={() => setOpen(true)}
                    title="Asistente financiero IA"
                    className="fixed bottom-6 right-6 z-40 flex items-center gap-2 rounded-full bg-slate-900 px-5 py-3 text-sm font-semibold text-white shadow-xl transition hover:bg-slate-800 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-200"
                >
                    ✨ Asistente IA
                </button>
            )}
            {!open && triggerMode === "header" && (
                <button
                    type="button"
                    onClick={() => setOpen(true)}
                    title="Asistente financiero IA"
                    className={headerTriggerClass}
                >
                    <span aria-hidden>✨</span>
                    {isMobile ? "IA" : "Asistente IA"}
                </button>
            )}

            {open && (
                <aside className="fixed inset-y-0 right-0 z-50 flex w-full max-w-md flex-col border-l border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-950">
                    <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-4 py-3 dark:border-slate-800">
                        <div className="min-w-0">
                            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                                ✨ Asistente financiero
                            </h2>
                            <p className="truncate text-[11px] text-slate-400">
                                {companyData?.company?.denomination}
                                {companyData?.branch?.name
                                    ? ` · ${companyData.branch.name}`
                                    : ""}
                            </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                            <span className="rounded-full bg-emerald-50 px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-emerald-600 dark:bg-emerald-900/30 dark:text-emerald-300">
                                Solo lectura
                            </span>
                            <button
                                type="button"
                                onClick={() => setOpen(false)}
                                aria-label="Cerrar asistente"
                                className="flex h-8 w-8 items-center justify-center rounded-lg text-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                            >
                                ×
                            </button>
                        </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-4 py-2 dark:border-slate-800">
                        <select
                            value={scope}
                            onChange={(e) =>
                                setScope(e.target.value as "branch" | "company")
                            }
                            className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-xs text-slate-700 outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                        >
                            <option value="branch">Sucursal actual</option>
                            <option value="company">Toda la empresa</option>
                        </select>
                        <input
                            type="date"
                            value={start}
                            onChange={(e) => setStart(e.target.value)}
                            title="Fecha inicial"
                            className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-xs text-slate-700 outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                        />
                        <input
                            type="date"
                            value={end}
                            onChange={(e) => setEnd(e.target.value)}
                            title="Fecha final"
                            className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-xs text-slate-700 outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                        />
                        {!start && !end && (
                            <span className="text-[10px] text-slate-400">
                                Sin fechas: últimos 30 días
                            </span>
                        )}
                        {status && (
                            <span
                                title={
                                    tokenLimit
                                        ? `${formatNumber(tokensUsed)} de ${formatNumber(tokenLimit)} tokens usados este mes`
                                        : `${formatNumber(tokensUsed)} tokens usados este mes (sin tope configurado)`
                                }
                                className={`rounded-full px-2 py-1 text-[10px] font-bold ${
                                    lowTokens
                                        ? "bg-red-50 text-red-600 dark:bg-red-900/30 dark:text-red-300"
                                        : "bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-300"
                                }`}
                            >
                                🧮{" "}
                                {tokensPercent !== null &&
                                tokensPercent !== undefined
                                    ? `${tokensPercent}% restante`
                                    : `${formatNumber(tokensUsed)} tokens`}
                            </span>
                        )}
                        {messages.length > 0 && (
                            <button
                                type="button"
                                onClick={() => setMessages([])}
                                className="ml-auto text-[11px] font-semibold text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                            >
                                Limpiar
                            </button>
                        )}
                    </div>

                    {!branchId && (
                        <p className="border-b border-amber-100 bg-amber-50 px-4 py-2 text-xs text-amber-700 dark:border-amber-900 dark:bg-amber-900/20 dark:text-amber-200">
                            No hay sucursal seleccionada. Elige una para
                            consultar.
                        </p>
                    )}
                    {statusError && (
                        <p className="border-b border-red-100 bg-red-50 px-4 py-2 text-xs text-red-700 dark:border-red-900 dark:bg-red-900/20 dark:text-red-200">
                            No se pudo consultar el asistente:{" "}
                            {statusError.graphQLErrors?.[0]?.message ||
                                statusError.message}
                        </p>
                    )}
                    {statusData && !status && !statusError && (
                        <p className="border-b border-amber-100 bg-amber-50 px-4 py-2 text-xs text-amber-700 dark:border-amber-900 dark:bg-amber-900/20 dark:text-amber-200">
                            El asistente no está configurado para{" "}
                            {companyData?.company?.denomination ||
                                "esta empresa"}
                            .
                        </p>
                    )}
                    {statusData && status && !status.isEnabled && (
                        <p className="border-b border-amber-100 bg-amber-50 px-4 py-2 text-xs text-amber-700 dark:border-amber-900 dark:bg-amber-900/20 dark:text-amber-200">
                            El asistente está desactivado para esta empresa.
                        </p>
                    )}
                    {statusData && status?.isEnabled && !status?.hasApiKey && (
                        <p className="border-b border-amber-100 bg-amber-50 px-4 py-2 text-xs text-amber-700 dark:border-amber-900 dark:bg-amber-900/20 dark:text-amber-200">
                            Falta la API key del asistente en la configuración
                            de la empresa.
                        </p>
                    )}

                    <div className="flex-1 space-y-3 overflow-y-auto px-4 py-4">
                        {messages.length === 0 && (
                            <div>
                                <p className="text-[11px] font-semibold uppercase tracking-widest text-slate-400">
                                    Preguntas sugeridas
                                </p>
                                <div className="mt-2 flex flex-col gap-2">
                                    {SUGGESTIONS.map((suggestion) => (
                                        <button
                                            key={suggestion}
                                            type="button"
                                            onClick={() => void send(suggestion)}
                                            disabled={!canAsk}
                                            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-left text-xs text-slate-600 transition hover:border-slate-300 hover:bg-white disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
                                        >
                                            {suggestion}
                                        </button>
                                    ))}
                                </div>
                            </div>
                        )}

                        {messages.map((message) => (
                            <div
                                key={message.id}
                                className={
                                    message.role === "user"
                                        ? "ml-8 rounded-2xl rounded-br-sm bg-slate-900 px-3 py-2 text-white dark:bg-white dark:text-slate-900"
                                        : message.isError
                                          ? "mr-8 rounded-2xl rounded-bl-sm bg-red-50 px-3 py-2 text-red-700 dark:bg-red-900/20 dark:text-red-200"
                                          : "mr-8 rounded-2xl rounded-bl-sm bg-slate-100 px-3 py-2 text-slate-800 dark:bg-slate-800 dark:text-slate-100"
                                }
                            >
                                {message.role === "assistant" ? (
                                    <div className="text-sm">
                                        <Markdown text={message.text} />
                                    </div>
                                ) : (
                                    <p className="whitespace-pre-wrap text-sm">
                                        {message.text}
                                    </p>
                                )}
                                {message.role === "assistant" &&
                                    !message.isError && (
                                        <div className="mt-1 flex flex-wrap items-center gap-1 text-[10px] text-slate-400">
                                            {(message.toolsUsed || []).map(
                                                (tool) => (
                                                    <span
                                                        key={tool}
                                                        className="rounded bg-white px-1.5 py-0.5 font-mono dark:bg-slate-900"
                                                    >
                                                        {tool}
                                                    </span>
                                                ),
                                            )}
                                            {(message.inputTokens ||
                                                message.outputTokens) && (
                                                <span>
                                                    {message.inputTokens} in /{" "}
                                                    {message.outputTokens} out
                                                </span>
                                            )}
                                        </div>
                                    )}
                            </div>
                        ))}

                        {loading && (
                            <p className="text-xs text-slate-400">
                                Consultando…
                            </p>
                        )}
                        <div ref={bottomRef} />
                    </div>

                    <form
                        onSubmit={(e) => {
                            e.preventDefault();
                            void send();
                        }}
                        className="border-t border-slate-200 p-3 dark:border-slate-800"
                    >
                        <div className="flex items-end gap-2">
                            <textarea
                                value={question}
                                onChange={(e) => setQuestion(e.target.value)}
                                onKeyDown={(e) => {
                                    if (e.key === "Enter" && !e.shiftKey) {
                                        e.preventDefault();
                                        void send();
                                    }
                                }}
                                rows={2}
                                placeholder={
                                    canAsk
                                        ? "Pregunta sobre ventas, caja, productos…"
                                        : "Asistente no disponible"
                                }
                                disabled={!canAsk}
                                className="flex-1 resize-none rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 outline-none focus:border-slate-400 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                            />
                            <button
                                type="submit"
                                disabled={!canAsk || !question.trim()}
                                className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-200"
                            >
                                ➤
                            </button>
                        </div>
                    </form>
                </aside>
            )}
        </>
    );
};

export default AssistantChat;
