import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation } from "@apollo/client";
import { USER_LOGIN } from "../graphql/mutations";
import { useAuth } from "../hooks/useAuth";
import { useToast } from "../context/ToastContext";

/**
 * Acceso de soporte técnico: una cuenta por técnico (User.isSupport).
 * No pasa por el login de empresa; después elige empresa/sucursal.
 */
const LoginSupport: React.FC = () => {
    const navigate = useNavigate();
    const { loginUser, clearCompanyData, getMacAddress } = useAuth();
    const { showToast } = useToast();

    const [formData, setFormData] = useState({
        dni: "",
        password: "",
        totpCode: "",
    });
    const [showPassword, setShowPassword] = useState(false);
    const [userLoginMutation, { loading }] = useMutation(USER_LOGIN);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        const dni = formData.dni.trim();
        if (!/^\d{8}$/.test(dni)) {
            showToast("El DNI debe tener exactamente 8 dígitos", "error");
            return;
        }
        if (!formData.password.trim()) {
            showToast("Ingresa tu contraseña", "error");
            return;
        }

        try {
            const deviceId = await getMacAddress();
            const { data } = await userLoginMutation({
                variables: {
                    dni,
                    password: formData.password,
                    deviceId,
                    totpCode: formData.totpCode.trim() || undefined,
                },
            });

            const result = data?.userLogin;
            if (!result?.success) {
                // El backend pide sucursal a las cuentas normales: aquí significa
                // que la cuenta no pertenece al equipo de soporte.
                const message =
                    result?.message === "Sucursal requerida"
                        ? "Esta cuenta no forma parte del equipo de soporte."
                        : result?.message || "No se pudo iniciar sesión";
                showToast(message, "error");
                return;
            }
            if (!result.user?.isSupport) {
                showToast("Esta cuenta no está habilitada como soporte", "error");
                return;
            }

            // El contexto de empresa lo elige el técnico en la siguiente pantalla.
            clearCompanyData();
            loginUser(
                result.token,
                result.refreshToken,
                {
                    id: result.user.id,
                    dni: result.user.dni,
                    firstName: result.user.firstName,
                    lastName: result.user.lastName,
                    fullName: result.user.fullName,
                    role: result.user.role,
                    isSupport: true,
                },
                result.userPhotoBase64 ?? undefined,
            );

            navigate("/support-branch");
        } catch (err: any) {
            showToast(
                err?.graphQLErrors?.[0]?.message ||
                    err?.message ||
                    "Error al iniciar sesión",
                "error",
            );
        }
    };

    return (
        <div className="flex min-h-screen items-center justify-center bg-slate-100 p-6 dark:bg-slate-950">
            <form
                onSubmit={handleSubmit}
                className="w-full max-w-md rounded-3xl bg-white p-8 shadow-xl dark:bg-slate-900"
            >
                <div className="mb-6 text-center">
                    <div className="text-4xl">🛠️</div>
                    <h1 className="mt-3 text-2xl font-bold text-slate-900 dark:text-white">
                        Acceso de soporte
                    </h1>
                    <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                        Cuenta técnica de SumApp. Después elegirás la empresa y
                        sucursal.
                    </p>
                </div>

                <label className="mb-1 block text-xs font-semibold uppercase tracking-widest text-slate-500">
                    DNI
                </label>
                <input
                    type="text"
                    inputMode="numeric"
                    maxLength={8}
                    value={formData.dni}
                    onChange={(e) =>
                        setFormData((prev) => ({
                            ...prev,
                            dni: e.target.value.replace(/\D/g, ""),
                        }))
                    }
                    placeholder="8 dígitos"
                    autoFocus
                    className="mb-4 w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-slate-900 outline-none focus:border-slate-400 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />

                <label className="mb-1 block text-xs font-semibold uppercase tracking-widest text-slate-500">
                    Contraseña
                </label>
                <div className="mb-6 flex items-center gap-2">
                    <input
                        type={showPassword ? "text" : "password"}
                        value={formData.password}
                        onChange={(e) =>
                            setFormData((prev) => ({
                                ...prev,
                                password: e.target.value,
                            }))
                        }
                        placeholder="Contraseña"
                        className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-slate-900 outline-none focus:border-slate-400 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    />
                    <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        className="rounded-xl bg-slate-100 px-3 py-3 text-lg dark:bg-slate-800"
                        title={
                            showPassword
                                ? "Ocultar contraseña"
                                : "Mostrar contraseña"
                        }
                    >
                        {showPassword ? "🙈" : "👁️"}
                    </button>
                </div>

                <label className="mb-1 block text-xs font-semibold uppercase tracking-widest text-slate-500">
                    Código MFA (si está activo)
                </label>
                <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={formData.totpCode}
                    onChange={(e) =>
                        setFormData((prev) => ({
                            ...prev,
                            totpCode: e.target.value.replace(/\D/g, ""),
                        }))
                    }
                    placeholder="123456"
                    className="mb-6 w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 tracking-[0.3em] text-slate-900 outline-none focus:border-slate-400 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />

                <button
                    type="submit"
                    disabled={loading}
                    className="w-full rounded-xl bg-slate-900 py-3 font-semibold text-white transition hover:bg-slate-800 disabled:cursor-wait disabled:opacity-60 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-200"
                >
                    {loading ? "Ingresando…" : "Ingresar"}
                </button>

                <button
                    type="button"
                    onClick={() => navigate("/login-company")}
                    className="mt-4 w-full text-center text-sm font-medium text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                >
                    ← Volver al acceso de empresa
                </button>
            </form>
        </div>
    );
};

export default LoginSupport;
