import React, { useEffect, useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { useApolloClient, useMutation, useQuery } from "@apollo/client";
import {
    GET_BRANCH_FULL,
    GET_CATEGORIES_BY_BRANCH,
    GET_SUPPORT_PERMISSIONS,
    SUPPORT_BRANCHES,
} from "../graphql/queries";
import { SWITCH_ACTIVE_BRANCH } from "../graphql/mutations";
import { useAuth } from "../hooks/useAuth";
import { useToast } from "../context/ToastContext";
import { normalizeTaxAffectationType } from "../utils/getBranchIgvPercentage";

/**
 * Selector de empresa/sucursal para cuentas de soporte.
 * Fija el contexto con switchActiveBranch y reconstruye companyData
 * (empresa + sucursal) para que el resto de la app funcione igual.
 */
const SelectSupportBranch: React.FC = () => {
    const navigate = useNavigate();
    const client = useApolloClient();
    const { user, isAuthenticated, loginCompany, logout, clearCompanyData } =
        useAuth();
    const { showToast } = useToast();

    const [searchInput, setSearchInput] = useState("");
    const [search, setSearch] = useState("");
    const [selectingId, setSelectingId] = useState<string | null>(null);

    const [switchActiveBranch] = useMutation(SWITCH_ACTIVE_BRANCH);

    useEffect(() => {
        const timer = setTimeout(() => setSearch(searchInput.trim()), 300);
        return () => clearTimeout(timer);
    }, [searchInput]);

    const { data, loading } = useQuery(SUPPORT_BRANCHES, {
        variables: { search: search || undefined },
        fetchPolicy: "network-only",
        skip: !isAuthenticated,
    });

    // Aviso: si la escritura de soporte está habilitada, recordarlo antes de elegir sucursal.
    const { data: supportData } = useQuery(GET_SUPPORT_PERMISSIONS, {
        skip: !isAuthenticated,
        fetchPolicy: "cache-first",
    });
    const elevationExpiresAt: string | null =
        supportData?.currentUser?.supportElevationExpiresAt ?? null;
    const elevationTicket: string =
        supportData?.currentUser?.supportElevationTicket ?? "";
    const elevationActive =
        !!elevationExpiresAt &&
        new Date(elevationExpiresAt).getTime() > Date.now();

    if (!isAuthenticated) {
        return <Navigate to="/login-support" replace />;
    }
    if (user && !user.isSupport) {
        return <Navigate to="/dashboard" replace />;
    }

    const branches = data?.supportBranches ?? [];

    const handleSelect = async (branch: any) => {
        setSelectingId(String(branch.id));
        try {
            const { data: switchData } = await switchActiveBranch({
                variables: { branchId: branch.id },
            });
            const switchResult = switchData?.switchActiveBranch;
            if (!switchResult?.success) {
                showToast(
                    switchResult?.message ||
                        "No se pudo establecer la sucursal",
                    "error",
                );
                return;
            }

            const { data: fullData } = await client.query({
                query: GET_BRANCH_FULL,
                variables: { branchId: branch.id },
                fetchPolicy: "network-only",
            });
            const fullBranch = fullData?.branchById ?? {};

            let categories: any[] = [];
            try {
                const { data: catData } = await client.query({
                    query: GET_CATEGORIES_BY_BRANCH,
                    variables: { branchId: branch.id },
                    fetchPolicy: "network-only",
                });
                categories = catData?.categoriesByBranch ?? [];
            } catch {
                // Categorías es opcional para reportes.
            }

            let availableBranches: any[] = [branch];
            try {
                const { data: companyBranches } = await client.query({
                    query: SUPPORT_BRANCHES,
                    variables: { companyId: branch.company?.id },
                    fetchPolicy: "network-only",
                });
                availableBranches =
                    companyBranches?.supportBranches?.length > 0
                        ? companyBranches.supportBranches
                        : [branch];
            } catch {
                // Si falla, el selector del header queda con la sucursal elegida.
            }

            const floors = fullBranch.floors ?? [];
            const tables = floors.flatMap((floor: any) =>
                (floor.tables || []).map((table: any) => ({
                    ...table,
                    floorId: floor.id,
                    floorName: floor.name,
                })),
            );

            loginCompany({
                company: branch.company,
                branch: {
                    ...fullBranch,
                    id: String(branch.id),
                    name: branch.name,
                    serial: branch.serial,
                    users: fullBranch.users ?? [],
                    floors,
                    categories,
                    tables,
                    igvPercentage:
                        fullBranch.igvPercentage ?? branch.igvPercentage,
                    taxAffectationType: normalizeTaxAffectationType(
                        fullBranch.taxAffectationType ??
                            branch.taxAffectationType,
                    ),
                },
                companyLogo: branch.company?.logo ?? undefined,
                branchLogo: fullBranch.logo ?? branch.logo ?? undefined,
                availableBranches,
            } as any);

            await client.resetStore();
            showToast(
                `Contexto: ${branch.company?.denomination || branch.company?.commercialName || "Empresa"} / ${branch.name}`,
                "success",
            );
            navigate("/dashboard");
        } catch (err: any) {
            showToast(
                err?.graphQLErrors?.[0]?.message ||
                    err?.message ||
                    "Error al seleccionar la sucursal",
                "error",
            );
        } finally {
            setSelectingId(null);
        }
    };

    return (
        <div className="flex min-h-screen flex-col bg-slate-100 dark:bg-slate-950">
            <header className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 bg-white px-6 py-4 dark:border-slate-800 dark:bg-slate-900">
                <div>
                    <h1 className="text-lg font-bold text-slate-900 dark:text-white">
                        🛠️ Elegir empresa / sucursal
                    </h1>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                        Soporte: {user?.fullName || user?.dni} · el acceso queda
                        auditado
                    </p>
                </div>
                <button
                    type="button"
                    onClick={() => {
                        logout();
                        clearCompanyData();
                        navigate("/login-support");
                    }}
                    className="rounded-xl bg-slate-100 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                    Cerrar sesión
                </button>
            </header>

            <div className="mx-auto w-full max-w-5xl flex-1 p-6">
                {elevationActive && (
                    <div className="mb-4 flex items-center gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:border-amber-800 dark:bg-amber-900/30 dark:text-amber-100">
                        <span className="text-lg">⚠️</span>
                        <div>
                            <div className="font-semibold">
                                Modo escritura activo
                            </div>
                            <div className="text-xs">
                                {elevationTicket
                                    ? `Ticket ${elevationTicket} · `
                                    : ""}
                                vence a las{" "}
                                {new Date(
                                    elevationExpiresAt!,
                                ).toLocaleTimeString([], {
                                    hour: "2-digit",
                                    minute: "2-digit",
                                })}
                                . Las modificaciones quedarán auditadas.
                            </div>
                        </div>
                    </div>
                )}

                <input
                    type="text"
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                    placeholder="Buscar por empresa, RUC, sucursal o serie…"
                    autoFocus
                    className="mb-6 w-full rounded-2xl border border-slate-200 bg-white px-5 py-4 text-slate-900 shadow-sm outline-none focus:border-slate-400 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />

                {loading && (
                    <p className="py-8 text-center text-sm text-slate-500">
                        Cargando sucursales…
                    </p>
                )}

                {!loading && branches.length === 0 && (
                    <p className="py-8 text-center text-sm text-slate-500">
                        No se encontraron sucursales activas.
                    </p>
                )}

                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                    {branches.map((branch: any) => {
                        const isSelecting = selectingId === String(branch.id);
                        return (
                            <button
                                key={branch.id}
                                type="button"
                                onClick={() => handleSelect(branch)}
                                disabled={selectingId !== null}
                                className="rounded-2xl border border-slate-200 bg-white p-4 text-left shadow-sm transition hover:border-slate-400 hover:shadow disabled:cursor-wait disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:hover:border-slate-500"
                            >
                                <div className="text-[11px] font-semibold uppercase tracking-widest text-slate-400">
                                    {branch.company?.denomination ||
                                        branch.company?.commercialName ||
                                        "Empresa"}
                                    {branch.company?.ruc
                                        ? ` · RUC ${branch.company.ruc}`
                                        : ""}
                                </div>
                                <div className="mt-1 text-base font-bold text-slate-900 dark:text-white">
                                    {branch.name}
                                    {branch.serial ? ` (${branch.serial})` : ""}
                                </div>
                                {branch.address && (
                                    <div className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
                                        {branch.address}
                                    </div>
                                )}
                                {isSelecting && (
                                    <div className="mt-2 text-xs font-semibold text-amber-600">
                                        Estableciendo contexto…
                                    </div>
                                )}
                            </button>
                        );
                    })}
                </div>
            </div>
        </div>
    );
};

export default SelectSupportBranch;
