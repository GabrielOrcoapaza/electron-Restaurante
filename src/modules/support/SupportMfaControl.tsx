import React, { useEffect, useState } from "react";
import { useMutation, useQuery } from "@apollo/client";
import QRCode from "qrcode";
import {
    CONFIRM_SUPPORT_TOTP,
    DISABLE_SUPPORT_TOTP,
    START_SUPPORT_TOTP_SETUP,
} from "../../graphql/mutations";
import { GET_SUPPORT_PERMISSIONS } from "../../graphql/queries";
import { useAuth } from "../../hooks/useAuth";
import { useToast } from "../../context/ToastContext";

/**
 * MFA (TOTP) de la cuenta de soporte: enrolar, confirmar y desactivar.
 */
const SupportMfaControl: React.FC = () => {
    const { user } = useAuth();
    const { showToast } = useToast();

    const [open, setOpen] = useState(false);
    const [secret, setSecret] = useState("");
    const [uri, setUri] = useState("");
    const [qrDataUrl, setQrDataUrl] = useState("");
    const [code, setCode] = useState("");

    // El QR se genera en el propio equipo: el secreto no se envía a terceros.
    useEffect(() => {
        if (!uri) {
            setQrDataUrl("");
            return;
        }
        let cancelled = false;
        QRCode.toDataURL(uri, { margin: 2, width: 220 })
            .then((url) => {
                if (!cancelled) setQrDataUrl(url);
            })
            .catch(() => {
                if (!cancelled) setQrDataUrl("");
            });
        return () => {
            cancelled = true;
        };
    }, [uri]);

    const { data } = useQuery(GET_SUPPORT_PERMISSIONS, {
        skip: !user?.isSupport,
        fetchPolicy: "cache-first",
    });
    const enabled: boolean = data?.currentUser?.supportTotpEnabled ?? false;

    const refetchQueries = [{ query: GET_SUPPORT_PERMISSIONS }];

    const [startSetup, { loading: starting }] = useMutation(
        START_SUPPORT_TOTP_SETUP,
    );
    const [confirmTotp, { loading: confirming }] = useMutation(
        CONFIRM_SUPPORT_TOTP,
        { refetchQueries },
    );
    const [disableTotp, { loading: disabling }] = useMutation(
        DISABLE_SUPPORT_TOTP,
        { refetchQueries },
    );

    if (!user?.isSupport) return null;

    const handleStart = async () => {
        try {
            const { data: result } = await startSetup();
            const res = result?.startSupportTotpSetup;
            if (!res?.success) {
                showToast(res?.message || "No se pudo iniciar MFA", "error");
                return;
            }
            setSecret(res.secret || "");
            setUri(res.provisioningUri || "");
            setCode("");
        } catch (err: any) {
            showToast(
                err?.graphQLErrors?.[0]?.message ||
                    err?.message ||
                    "Error al iniciar MFA",
                "error",
            );
        }
    };

    const handleConfirm = async (e: React.FormEvent) => {
        e.preventDefault();
        try {
            const { data: result } = await confirmTotp({
                variables: { code: code.trim() },
            });
            const res = result?.confirmSupportTotp;
            if (!res?.success) {
                showToast(res?.message || "Código inválido", "error");
                return;
            }
            showToast(res.message || "MFA activado", "success");
            setSecret("");
            setUri("");
            setCode("");
            setOpen(false);
        } catch (err: any) {
            showToast(
                err?.graphQLErrors?.[0]?.message ||
                    err?.message ||
                    "Error al confirmar MFA",
                "error",
            );
        }
    };

    const handleDisable = async (e: React.FormEvent) => {
        e.preventDefault();
        try {
            const { data: result } = await disableTotp({
                variables: { code: code.trim() },
            });
            const res = result?.disableSupportTotp;
            if (!res?.success) {
                showToast(res?.message || "Código inválido", "error");
                return;
            }
            showToast(res.message || "MFA desactivado", "success");
            setCode("");
            setOpen(false);
        } catch (err: any) {
            showToast(
                err?.graphQLErrors?.[0]?.message ||
                    err?.message ||
                    "Error al desactivar MFA",
                "error",
            );
        }
    };

    return (
        <>
            <button
                type="button"
                onClick={() => setOpen(true)}
                title="Seguridad MFA de la cuenta de soporte"
                className={`hidden items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold transition md:flex ${
                    enabled
                        ? "bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-900/30 dark:text-emerald-200"
                        : "bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
                }`}
            >
                🔐 MFA {enabled ? "activo" : "inactivo"}
            </button>

            {open && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
                    <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl dark:bg-slate-900">
                        <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                            MFA de la cuenta de soporte
                        </h2>
                        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                            Usa Google Authenticator, Authy, 1Password o similar.
                        </p>

                        {enabled ? (
                            <form onSubmit={handleDisable} className="mt-4">
                                <p className="rounded-xl bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-200">
                                    MFA activo en esta cuenta.
                                </p>
                                <label className="mt-4 mb-1 block text-xs font-semibold uppercase tracking-widest text-slate-500">
                                    Código actual
                                </label>
                                <input
                                    type="text"
                                    inputMode="numeric"
                                    maxLength={6}
                                    value={code}
                                    onChange={(e) =>
                                        setCode(
                                            e.target.value.replace(/\D/g, ""),
                                        )
                                    }
                                    placeholder="123456"
                                    autoFocus
                                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 tracking-[0.3em] text-slate-900 outline-none focus:border-slate-400 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                                />
                                <div className="mt-6 flex justify-end gap-2">
                                    <button
                                        type="button"
                                        onClick={() => setOpen(false)}
                                        className="rounded-xl px-4 py-2 text-sm font-semibold text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                                    >
                                        Cerrar
                                    </button>
                                    <button
                                        type="submit"
                                        disabled={disabling}
                                        className="rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-red-700 disabled:cursor-wait disabled:opacity-60"
                                    >
                                        {disabling
                                            ? "Desactivando…"
                                            : "Desactivar MFA"}
                                    </button>
                                </div>
                            </form>
                        ) : secret ? (
                            <form onSubmit={handleConfirm} className="mt-4">
                                <p className="text-sm text-slate-600 dark:text-slate-300">
                                    Escanea el QR con una app autenticadora:
                                </p>
                                <ol className="mt-2 list-decimal space-y-1 pl-5 text-xs text-slate-500 dark:text-slate-400">
                                    <li>
                                        Instala <strong>Aegis</strong> (Android),
                                        Google Authenticator, Authy o 1Password.
                                    </li>
                                    <li>
                                        En la app elige "Escanear QR" (o
                                        "Introducir clave" con la clave de
                                        abajo).
                                    </li>
                                    <li>
                                        Ponle un nombre, por ejemplo "SumApp
                                        Soporte".
                                    </li>
                                    <li>
                                        Escribe el código de 6 dígitos y pulsa
                                        "Activar MFA".
                                    </li>
                                </ol>
                                {qrDataUrl && (
                                    <div className="mt-3 flex justify-center rounded-xl bg-white p-3">
                                        <img
                                            src={qrDataUrl}
                                            alt="QR para app autenticadora"
                                            width={220}
                                            height={220}
                                        />
                                    </div>
                                )}
                                <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
                                    O ingresa la clave manualmente:
                                </p>
                                <p className="mt-1 break-all rounded-xl bg-slate-100 px-3 py-2 font-mono text-xs text-slate-800 dark:bg-slate-800 dark:text-slate-100">
                                    {secret}
                                </p>
                                <p className="mt-2 break-all text-[11px] text-slate-400">
                                    {uri}
                                </p>
                                <label className="mt-4 mb-1 block text-xs font-semibold uppercase tracking-widest text-slate-500">
                                    Código de 6 dígitos
                                </label>
                                <input
                                    type="text"
                                    inputMode="numeric"
                                    maxLength={6}
                                    value={code}
                                    onChange={(e) =>
                                        setCode(
                                            e.target.value.replace(/\D/g, ""),
                                        )
                                    }
                                    placeholder="123456"
                                    autoFocus
                                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 tracking-[0.3em] text-slate-900 outline-none focus:border-slate-400 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                                />
                                <div className="mt-6 flex justify-end gap-2">
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setSecret("");
                                            setUri("");
                                            setOpen(false);
                                        }}
                                        className="rounded-xl px-4 py-2 text-sm font-semibold text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                                    >
                                        Cancelar
                                    </button>
                                    <button
                                        type="submit"
                                        disabled={confirming}
                                        className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:cursor-wait disabled:opacity-60"
                                    >
                                        {confirming
                                            ? "Confirmando…"
                                            : "Activar MFA"}
                                    </button>
                                </div>
                            </form>
                        ) : (
                            <div className="mt-4">
                                <p className="text-sm text-slate-600 dark:text-slate-300">
                                    Sin MFA, una contraseña filtrada basta para
                                    entrar a la cuenta de soporte.
                                </p>
                                <div className="mt-6 flex justify-end gap-2">
                                    <button
                                        type="button"
                                        onClick={() => setOpen(false)}
                                        className="rounded-xl px-4 py-2 text-sm font-semibold text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                                    >
                                        Cerrar
                                    </button>
                                    <button
                                        type="button"
                                        onClick={handleStart}
                                        disabled={starting}
                                        className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:cursor-wait disabled:opacity-60 dark:bg-white dark:text-slate-900"
                                    >
                                        {starting
                                            ? "Generando…"
                                            : "Configurar MFA"}
                                    </button>
                                </div>
                            </div>
                        )}
                    </div>
                </div>
            )}
        </>
    );
};

export default SupportMfaControl;
