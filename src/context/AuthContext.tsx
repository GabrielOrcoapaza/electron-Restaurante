import React, { createContext, useState, useEffect } from "react";
import type { ReactNode } from "react";
import type { Table } from "../types/table";
import {
    mergeBranchIntoCompanyData,
    normalizeTaxAffectationType,
    type BranchSessionPatch,
} from "../utils/getBranchIgvPercentage";
import {
    clearStaleUserSessionPreservingCompany,
    ensureValidAccessToken,
} from "../utils/tokenRefresh";

// Tipos para los datos de autenticación

// Tipo para notas de subcategorías
export interface Note {
    id: string;
    note: string;
    isActive: boolean;
}

// Tipo para subcategorías
export interface Subcategory {
    id: string;
    name: string;
    description?: string;
    order: number;
    isActive: boolean;
    notes?: Note[];
}

// Tipo para categorías
export interface Category {
    id: string;
    name: string;
    description?: string;
    icon?: string;
    color?: string;
    order: number;
    isActive: boolean;
    subcategories?: Subcategory[];
}

// Tipo para pisos con sus mesas
export interface Floor {
    id: string;
    name: string;
    capacity: number;
    floorImage?: string;
    isActive: boolean;
    order: number;
    tables?: Array<
        Table & {
            floorId?: string;
            floorName?: string;
        }
    >;
}

// Datos de la empresa y sucursal (primer login)
export interface CompanyData {
    company: {
        id: string;
        ruc: string;
        denomination: string;
        commercialName?: string;
        address?: string;
        phone?: string;
        email: string;
        logo?: string;
        isActive: boolean;
        usesWarehouses?: boolean;
        usesMasterIngredients?: boolean;
        usesConglomerateTransfers?: boolean;
    };
    branch: {
        id: string;
        serial?: string;
        name: string;
        address?: string;
        phone?: string;
        logo?: string;
        latitude?: number;
        longitude?: number;
        igvPercentage?: number;
        taxAffectationType?: string; // Catálogo SUNAT 07: "10" Gravado, "20" Exonerado, "30" Inafecto
        pdfSize?: string;
        pdfColor?: string;
        isActive: boolean;
        isPayment?: boolean;
        isBilling?: boolean;
        isDelivery?: boolean;
        isMultiWaiterEnabled?: boolean;
        isCommandItemMode?: boolean;
        separateRepeatedItems?: boolean;
        allowCloseWithOccupiedTables?: boolean;
        allowCashOpenings?: boolean;
        allowCashClosureSheet?: boolean;
        tipsEnabled?: boolean;
        suggestedTipPercent?: number | null;
        tipAllowSplit?: boolean;
        tipDefaultRecipientMode?: string;
        isKitchenPrint?: boolean;
        isKitchenDisplay?: boolean;
        requireWaiterPassword?: boolean;
        printCancellations?: boolean;
        users?: Array<{
            id: string;
            firstName: string;
            lastName: string;
            dni: string;
            role: string;
        }>;
        floors?: Floor[];
        categories?: Category[];
        tables?: Array<
            Table & {
                floorId?: string;
                floorName?: string;
            }
        >;
    };
    companyLogo?: string;
    branchLogo?: string;
    availableBranches?: any[];
}

// Datos del usuario (segundo login)
export interface UserData {
    id: string;
    dni: string;
    firstName: string;
    lastName: string;
    fullName: string;
    role: string;
    /** Cuenta de soporte: puede cambiar de empresa/sucursal. */
    isSupport?: boolean;
    /** Sucursal asignada al usuario en backend (multisucursal). */
    branchId?: string;
    branchName?: string;
}

// Tipo para actualizar una mesa
export interface UpdatedTable {
    id: string;
    status: string;
    statusColors?: any;
    currentOperationId?: number | null;
    occupiedById?: number | null;
    userName?: string | null;
    /** Observación de la operación activa (Operation.notes). */
    operationNotes?: string | null;
}

// Tipo del contexto de autenticación
export interface AuthContextType {
    // Estado
    isAuthenticated: boolean;
    token: string | null;
    user: UserData | null;
    companyData: CompanyData | null;
    deviceId: string | null;

    // Métodos de autenticación
    loginCompany: (data: CompanyData) => void;
    loginUser: (
        token: string,
        refreshToken: string,
        userData: UserData,
        userPhoto?: string,
        branchFromLogin?: BranchSessionPatch | null,
    ) => void;
    logout: () => void;
    clearCompanyData: () => void; // Limpiar solo los datos de la compañía
    switchBranch: (newBranch: CompanyData["branch"]) => void; // Cambiar sucursal (multisucursal)

    // Métodos para mesas
    updateTableInContext: (updatedTable: UpdatedTable) => void;

    // Utilidades
    getDeviceId: () => string;
    getMacAddress: () => Promise<string>;
}

// Crear el contexto
export const AuthContext = createContext<AuthContextType | undefined>(
    undefined,
);

// Props del provider
interface AuthProviderProps {
    children: ReactNode;
}

// Provider del contexto
export const AuthProvider: React.FC<AuthProviderProps> = ({ children }) => {
    // Cargar datos de localStorage de forma síncrona para evitar parpadeos/redirecciones
    const [isAuthenticated, setIsAuthenticated] = useState(
        () => !!localStorage.getItem("token"),
    );
    const [token, setToken] = useState<string | null>(() =>
        localStorage.getItem("token"),
    );
    const [user, setUser] = useState<UserData | null>(() => {
        const storedUser = localStorage.getItem("userData");
        if (storedUser) {
            try {
                return JSON.parse(storedUser);
            } catch (error) {
                console.error("Error al parsear userData inicial:", error);
            }
        }
        return null;
    });
    const [companyData, setCompanyData] = useState<CompanyData | null>(() => {
        const storedCompany = localStorage.getItem("companyData");
        if (storedCompany) {
            try {
                return JSON.parse(storedCompany);
            } catch (error) {
                console.error("Error al parsear companyData inicial:", error);
            }
        }
        return null;
    });
    const [deviceId, setDeviceId] = useState<string | null>(() =>
        localStorage.getItem("device_id"),
    );

    useEffect(() => {
        clearStaleUserSessionPreservingCompany();
    }, []);

    // Sincronización adicional si fuera necesaria
    useEffect(() => {
        // Escuchar cambios en localStorage (para cuando client.ts limpia el token)
        const handleStorageChange = () => {
            const currentToken = localStorage.getItem("token");
            const currentUser = localStorage.getItem("userData");
            const currentCompany = localStorage.getItem("companyData");

            // Actualizar token
            setToken(currentToken);
            setIsAuthenticated(!!currentToken);

            // Actualizar userData
            if (currentUser) {
                try {
                    setUser(JSON.parse(currentUser));
                } catch (error) {
                    console.error(
                        "Error al parsear userData en storage change:",
                        error,
                    );
                    setUser(null);
                }
            } else {
                setUser(null);
            }

            // Actualizar companyData
            if (currentCompany) {
                try {
                    setCompanyData(JSON.parse(currentCompany));
                } catch (error) {
                    console.error(
                        "Error al parsear companyData en storage change:",
                        error,
                    );
                    setCompanyData(null);
                }
            }
        };

        // Escuchar evento storage
        window.addEventListener("storage", handleStorageChange);

        // También verificar periódicamente el token por seguridad (cada 30 segundos)
        const interval = setInterval(() => {
            handleStorageChange();
        }, 30000);

        return () => {
            window.removeEventListener("storage", handleStorageChange);
            clearInterval(interval);
        };
    }, []);

    // Renovar access token antes de que venza (turnos largos / uso nocturno).
    useEffect(() => {
        if (!isAuthenticated || !localStorage.getItem("refreshToken")) {
            return;
        }

        const runRefreshCheck = () => {
            void ensureValidAccessToken();
        };

        runRefreshCheck();
        const refreshInterval = window.setInterval(runRefreshCheck, 5 * 60 * 1000);

        return () => {
            window.clearInterval(refreshInterval);
        };
    }, [isAuthenticated]);

    // Obtener o crear device_id
    const getDeviceId = (): string => {
        if (deviceId) return deviceId;

        const storedDeviceId = localStorage.getItem("device_id");
        if (storedDeviceId) {
            setDeviceId(storedDeviceId);
            return storedDeviceId;
        }

        // Generar device_id de forma síncrona para compatibilidad
        // En una implementación real, esto debería ser asíncrono
        const newDeviceId = `device_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
        localStorage.setItem("device_id", newDeviceId);
        setDeviceId(newDeviceId);
        return newDeviceId;
    };

    /** True si la app corre en SumApp/Electron (escritorio), donde sí hay MAC de la PC vía Node. */
    const isElectronRuntime = (): boolean =>
        typeof window !== "undefined" &&
        Boolean((window as any).process?.versions?.electron);

    /** Adaptadores virtuales/no físicos que Windows expone junto a la MAC real (Hyper-V, WSL, VPN, etc.). */
    const VIRTUAL_ADAPTER_PATTERN =
        /virtual|vethernet|hyper-v|wsl|vmware|virtualbox|loopback|npcap|tap-|tun|bluetooth|docker|wan miniport|teredo/i;

    /**
     * Identificador del **equipo cliente** (PC con SumApp) para backend / impresión:
     * - Electron: MAC de una interfaz de red de esta PC, priorizando el adaptador físico
     *   (Ethernet/Wi-Fi) sobre adaptadores virtuales (vEthernet de Hyper-V/WSL, VPN, etc.).
     * - Navegador u otro: `device_id` persistente en localStorage de **este** equipo (no es MAC).
     */
    const getMacAddress = async (): Promise<string> => {
        try {
            if (
                isElectronRuntime() &&
                typeof window !== "undefined" &&
                typeof (window as any).require === "function"
            ) {
                const os = (window as any).require("os");
                const networkInterfaces = os.networkInterfaces() as Record<
                    string,
                    Array<{ mac?: string; internal?: boolean }> | undefined
                >;

                const candidates: { name: string; mac: string }[] = [];
                for (const interfaceName of Object.keys(networkInterfaces)) {
                    const list = networkInterfaces[interfaceName];
                    if (!list) continue;
                    const iface = list.find(
                        (i) => i.mac && i.mac !== "00:00:00:00:00:00" && !i.internal,
                    );
                    if (iface?.mac) {
                        candidates.push({ name: interfaceName, mac: iface.mac.toUpperCase() });
                    }
                }

                // 1) Adaptador físico típico (Ethernet/Wi-Fi) que no sea virtual.
                const physical = candidates.find(
                    (c) =>
                        /^(ethernet|wi-?fi|wlan)/i.test(c.name) &&
                        !VIRTUAL_ADAPTER_PATTERN.test(c.name),
                );
                if (physical) return physical.mac;

                // 2) Cualquier interfaz que no parezca virtual.
                const nonVirtual = candidates.find(
                    (c) => !VIRTUAL_ADAPTER_PATTERN.test(c.name),
                );
                if (nonVirtual) return nonVirtual.mac;

                // 3) Último recurso: la primera MAC válida, aunque sea de un adaptador virtual.
                if (candidates.length > 0) return candidates[0].mac;
            }

            return getDeviceId();
        } catch (error) {
            console.error("Error obteniendo MAC:", error);
            return getDeviceId();
        }
    };

    // Login de empresa (primer paso)
    const loginCompany = (data: CompanyData) => {
        // taxAffectationType llega del servidor como enum GraphQL ("A_10"/"A_20"/"A_30"),
        // normalizar a código SUNAT ("10"/"20"/"30") antes de guardarlo.
        const normalized: CompanyData = {
            ...data,
            branch: {
                ...data.branch,
                taxAffectationType: normalizeTaxAffectationType(
                    data.branch?.taxAffectationType,
                ),
            },
            availableBranches: data.availableBranches?.map((b: any) => ({
                ...b,
                taxAffectationType: normalizeTaxAffectationType(
                    b?.taxAffectationType,
                ),
            })),
        };
        console.log("💼 Guardando datos de empresa:", normalized);
        localStorage.setItem("companyData", JSON.stringify(normalized));
        setCompanyData(normalized);
    };

    // Login de usuario (segundo paso)
    const loginUser = (
        jwtToken: string,
        refreshToken: string,
        userData: UserData,
        userPhoto?: string,
        branchFromLogin?: BranchSessionPatch | null,
    ) => {
        console.log("👤 Guardando datos de usuario:", userData);

        const storedUser: UserData = {
            ...userData,
            branchId:
                userData.branchId ??
                (branchFromLogin?.id != null
                    ? String(branchFromLogin.id)
                    : undefined),
            branchName:
                userData.branchName ?? branchFromLogin?.name ?? undefined,
        };

        // Guardar en localStorage
        localStorage.setItem("token", jwtToken);
        localStorage.setItem("refreshToken", refreshToken);
        localStorage.setItem("userData", JSON.stringify(storedUser));

        if (userPhoto) {
            localStorage.setItem("userPhoto", userPhoto);
        }

        if (branchFromLogin) {
            setCompanyData((prev) => {
                if (!prev) return prev;
                const updated = mergeBranchIntoCompanyData(
                    prev,
                    branchFromLogin,
                );
                localStorage.setItem("companyData", JSON.stringify(updated));
                console.log(
                    "🏢 IGV actualizado tras login de usuario:",
                    updated.branch.igvPercentage,
                );
                return updated;
            });
        }

        // Actualizar estado
        setToken(jwtToken);
        setUser(storedUser);
        setIsAuthenticated(true);
    };

    // Limpiar solo los datos de la compañía (para cambiar de compañía)
    // Limpiar caché de logo solo al iniciar sesión con otra empresa (no al cerrar sesión de usuario)
    const clearCompanyData = () => {
        console.log("🧹 Limpiando datos de compañía...");
        localStorage.removeItem("companyData");
        setCompanyData(null);
    };

    // Cambiar sucursal activa (multisucursal) - actualiza branch manteniendo company
    const switchBranch = (newBranch: CompanyData["branch"]) => {
        if (!companyData) return;
        const allTables = (newBranch.floors || []).flatMap((floor) =>
            (floor.tables || []).map((t) => ({
                ...t,
                floorId: floor.id,
                floorName: floor.name,
            })),
        );
        const updated: CompanyData = {
            ...companyData,
            branch: {
                ...newBranch,
                taxAffectationType: normalizeTaxAffectationType(
                    newBranch.taxAffectationType,
                ),
                tables: allTables,
            },
        };
        console.log("🏢 Cambiando sucursal a:", newBranch.name);
        setCompanyData(updated);
        localStorage.setItem("companyData", JSON.stringify(updated));

        setUser((prev) => {
            if (!prev) return prev;
            const userUpdated: UserData = {
                ...prev,
                branchId: String(newBranch.id),
                branchName: newBranch.name,
            };
            localStorage.setItem("userData", JSON.stringify(userUpdated));
            return userUpdated;
        });
    };

    // Actualizar el estado de una mesa en el contexto
    const updateTableInContext = (updatedTable: UpdatedTable) => {
        if (!companyData) return;

        console.log("🪑 Actualizando mesa en contexto:", updatedTable);

        const applyTablePatch = (table: Table): Table => {
            if (table.id !== updatedTable.id) return table;

            const next: Table = {
                ...table,
                status: updatedTable.status as Table["status"],
                statusColors:
                    updatedTable.statusColors !== undefined
                        ? updatedTable.statusColors
                        : table.statusColors,
                currentOperationId:
                    updatedTable.currentOperationId !== undefined
                        ? (updatedTable.currentOperationId ?? undefined)
                        : table.currentOperationId,
                occupiedById:
                    updatedTable.occupiedById !== undefined
                        ? (updatedTable.occupiedById ?? undefined)
                        : table.occupiedById,
                userName:
                    updatedTable.userName !== undefined
                        ? (updatedTable.userName ?? undefined)
                        : table.userName,
            };

            if (updatedTable.operationNotes !== undefined) {
                next.currentOperation = {
                    ...(table.currentOperation ?? {}),
                    id:
                        table.currentOperation?.id ??
                        (table.currentOperationId != null
                            ? String(table.currentOperationId)
                            : undefined),
                    notes: updatedTable.operationNotes ?? undefined,
                };
            }

            return next;
        };

        const newCompanyData: CompanyData = {
            ...companyData,
            branch: {
                ...companyData.branch,
                // Actualizar en floors
                floors: companyData.branch.floors?.map((floor) => ({
                    ...floor,
                    tables: floor.tables?.map(applyTablePatch),
                })),
                // Actualizar en tables (lista plana)
                tables: companyData.branch.tables?.map(applyTablePatch),
            },
        };

        // Actualizar estado y localStorage
        setCompanyData(newCompanyData);
        localStorage.setItem("companyData", JSON.stringify(newCompanyData));
        console.log("✅ Mesa actualizada en contexto");
    };

    // Logout - Solo limpia datos del usuario, mantiene datos de la empresa en Electron
    const logout = () => {
        console.log("🚪 Cerrando sesión de usuario...");

        const isElectron =
            typeof navigator !== "undefined" &&
            navigator.userAgent.toLowerCase().includes("electron");

        // Limpiar localStorage obligatorio (Token y Datos de Usuario)
        localStorage.removeItem("token");
        localStorage.removeItem("refreshToken");
        localStorage.removeItem("userData");
        localStorage.removeItem("userPhoto");

        if (!isElectron) {
            // EN WEB: Limpiar TAMBIÉN datos de la empresa para un cierre completo
            localStorage.removeItem("companyData");
            setCompanyData(null);
        }

        // Limpiar estado
        setToken(null);
        setUser(null);
        setIsAuthenticated(false);
    };

    const value: AuthContextType = {
        isAuthenticated,
        token,
        user,
        companyData,
        deviceId,
        loginCompany,
        loginUser,
        logout,
        clearCompanyData,
        switchBranch,
        updateTableInContext,
        getDeviceId,
        getMacAddress,
    };

    return (
        <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
    );
};
