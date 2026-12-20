/**
 * Aviso global cuando el backend rechaza un cambio de una cuenta de soporte sin
 * modo escritura. Lo emite el errorLink de Apollo y lo muestra
 * SupportElevationControl, así se ve desde cualquier pantalla.
 */
const SUPPORT_WRITE_BLOCKED_EVENT = "sumapp:support-write-blocked";

// Debe coincidir con el inicio del mensaje de SupportAuditMiddleware (backend).
const BLOCKED_MESSAGE_PREFIX = "Modo escritura desactivado";

export const isSupportWriteBlockedError = (message?: string | null) =>
    !!message?.startsWith(BLOCKED_MESSAGE_PREFIX);

export const notifySupportWriteBlocked = () =>
    window.dispatchEvent(new Event(SUPPORT_WRITE_BLOCKED_EVENT));

export const onSupportWriteBlocked = (listener: () => void) => {
    window.addEventListener(SUPPORT_WRITE_BLOCKED_EVENT, listener);
    return () =>
        window.removeEventListener(SUPPORT_WRITE_BLOCKED_EVENT, listener);
};
