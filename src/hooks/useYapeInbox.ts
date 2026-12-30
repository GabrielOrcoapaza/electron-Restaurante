import { useEffect } from "react";
import { useQuery } from "@apollo/client";
import { useAuth } from "./useAuth";
import { useUserPermissions } from "./useUserPermissions";
import { useWebSocket } from "../context/WebSocketContext";
import { GET_YAPE_INBOX } from "../graphql/queries";
import type { YapeDevice, YapeReceipt } from "../utils/yape";

/**
 * Yapeos recientes de la sucursal. Se actualiza con el aviso en vivo y, por si se corta, cada minuto.
 * Sin celular vinculado (o con un servidor que aún no lo soporta) queda vacío y no se muestra nada.
 */
export function useYapeInbox() {
    const { companyData } = useAuth();
    const { hasPermission } = useUserPermissions();
    const { subscribe } = useWebSocket();
    const branchId = companyData?.branch?.id;
    const skip = !branchId || !hasPermission("sales.pay");

    const { data, error, refetch } = useQuery<{
        yapeInbox: { devices: YapeDevice[]; receipts: YapeReceipt[] };
    }>(GET_YAPE_INBOX, {
        variables: { branchId },
        skip,
        fetchPolicy: "cache-and-network",
        pollInterval: 60 * 1000,
    });

    useEffect(() => {
        if (skip) return;
        const reload = () => void refetch().catch(() => undefined);
        const stopUpdate = subscribe("yape_update", reload);
        const stopConnected = subscribe("connected", reload);
        return () => {
            stopUpdate();
            stopConnected();
        };
    }, [skip, subscribe, refetch]);

    const inbox = skip || error ? undefined : data?.yapeInbox;
    return {
        devices: inbox?.devices ?? [],
        receipts: inbox?.receipts ?? [],
        refetch,
    };
}
