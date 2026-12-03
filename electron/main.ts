import { execFileSync } from "child_process";
import * as fs from "fs";
import * as os from "os";
import {
    app,
    BrowserWindow,
    nativeImage,
    session,
    dialog,
    ipcMain,
    shell,
    screen,
} from "electron";
import type { NativeImage } from "electron";
import type { Rectangle } from "electron";
import type { WebContentsPrintOptions } from "electron";
import { autoUpdater } from "electron-updater";
import log from "electron-log";
import * as path from "path";
import { documentDataJsonToHtml } from "./documentToPrintHtml";
import { net } from "electron";
import { registerPrintHandler } from "./printHandler";
import { registerDocumentPreviewHandler } from "./documentPreviewHandler";
import { registerSunatDownloadHandler } from "./sunatDownloadHandler";
import { registerExcelDownloadHandler } from "./excelDownloadHandler";

type AppRuntimeConfig = {
    graphqlUrl?: string;
    wsUrl?: string;
};

/** Orígenes extra para CSP según VITE_GRAPHQL_URL / VITE_WS_URL del build. */
function loadAppRuntimeConfig(): AppRuntimeConfig {
    try {
        const configPath = path.join(__dirname, "../dist/app-config.json");
        if (!fs.existsSync(configPath)) return {};
        return JSON.parse(fs.readFileSync(configPath, "utf-8")) as AppRuntimeConfig;
    } catch (error) {
        log.warn("No se pudo leer dist/app-config.json para CSP:", error);
        return {};
    }
}

function originsFromBackendUrls(...urls: (string | undefined)[]): string[] {
    const origins = new Set<string>();
    for (const raw of urls) {
        if (!raw?.trim()) continue;
        try {
            const u = new URL(raw.trim());
            origins.add(`${u.protocol}//${u.host}`);
            if (u.protocol === "http:") origins.add(`ws://${u.host}`);
            if (u.protocol === "https:") origins.add(`wss://${u.host}`);
        } catch {
            log.warn("URL de backend inválida para CSP:", raw);
        }
    }
    return [...origins];
}

function buildProductionCsp(): string {
    const runtimeConfig = loadAppRuntimeConfig();
    const localOrigins = originsFromBackendUrls(
        runtimeConfig.graphqlUrl,
        runtimeConfig.wsUrl,
    );
    const localOriginsStr = localOrigins.join(" ");

    const sumappOrigins =
        "https://api.sumapp.pe https://sumapp.pe wss://api.sumapp.pe wss://sumapp.pe";
    const connectSrc = [
        "'self'",
        sumappOrigins,
        ...localOrigins,
    ].join(" ");

    const defaultSrc = ["'self'", "'unsafe-inline'", "data:", sumappOrigins, ...localOrigins].join(
        " ",
    );
    const imgMediaSrc = ["'self'", "data:", "blob:", "https:", ...localOrigins].join(" ");

    return [
        `default-src ${defaultSrc}`,
        "script-src 'self' 'unsafe-inline'",
        "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
        "font-src 'self' data: https://fonts.gstatic.com",
        `connect-src ${connectSrc}`,
        `img-src ${imgMediaSrc}`,
        `media-src ${imgMediaSrc}`,
    ].join("; ");
}

// Configurar switches de línea de comandos antes de que la app esté lista
app.commandLine.appendSwitch("ignore-certificate-errors");
app.commandLine.appendSwitch("disable-web-security");
app.commandLine.appendSwitch("disable-site-isolation-trials");
app.commandLine.appendSwitch("no-proxy-server");

// Configurar logging más detallado
log.transports.file.level = "debug";
log.transports.console.level = "debug";

const isDev = process.env.NODE_ENV === "development" || !app.isPackaged;

/**
 * En Windows, AppUserModelId + setAppDetails pueden dejar el botón de la barra en blanco
 * aunque el .ico exista. La barra debe tomar el icono embebido en SumApp.exe (electron-builder).
 * En electron:dev el proceso es electron.exe: tampoco forzamos AUMID.
 */
function appIconCandidates(): string[] {
    const execDir = path.dirname(process.execPath);
    const resources = process.resourcesPath;

    if (app.isPackaged) {
        return [
            path.join(resources, "SumApp.ico"),
            path.join(execDir, "resources", "SumApp.ico"),
            path.join(
                resources,
                "app.asar.unpacked",
                "dist-electron",
                "SumApp.ico",
            ),
            path.join(__dirname, "SumApp.ico"),
        ];
    }
    return [
        path.join(__dirname, "../public/SumApp.ico"),
        path.join(__dirname, "../public/SumApp.png"),
        path.join(__dirname, "SumApp.ico"),
    ];
}

function resolveAppIconPath(): string | undefined {
    for (const iconPath of appIconCandidates()) {
        if (fs.existsSync(iconPath)) return path.resolve(iconPath);
    }
    return undefined;
}

function resolveAppIcon(): NativeImage | undefined {
    const iconPath = resolveAppIconPath();
    if (!iconPath) {
        log.warn(
            "[main] No se encontró SumApp.ico en:",
            appIconCandidates().join(", "),
        );
        return undefined;
    }

    const image = nativeImage.createFromPath(iconPath);
    if (image.isEmpty()) {
        log.warn("[main] SumApp.ico está vacío o no se pudo leer:", iconPath);
        return undefined;
    }

    log.info("[main] Icono de aplicación:", iconPath);
    return image;
}

function logWindowsTaskbarStrategy(): void {
    if (process.platform !== "win32") return;

    if (app.isPackaged) {
        log.info(
            "[main] Barra de tareas: icono del SumApp.exe (sin AppUserModelId ni setAppDetails).",
            "Ejecutable:",
            process.execPath,
        );
        return;
    }

    log.info(
        "[main] Modo desarrollo: barra con electron.exe; ventana usa SumApp.ico.",
    );
}

/** Tras abrir: maximizar al inicio; el botón maximizar permanece habilitado. */
const LOCK_MAXIMIZE_BUTTON = false;

/** Mínimos absolutos para pantallas pequeñas (ej. 1024×768). Nunca superan el workArea. */
const MAIN_WINDOW_ABS_MIN_WIDTH = 800;
const MAIN_WINDOW_ABS_MIN_HEIGHT = 600;

/** Ventana principal: para IPC que necesita webContents (p. ej. listar impresoras del SO). */
let mainWindowRef: BrowserWindow | null = null;

/** Actualización obligatoria en curso (descarga / instalación). */
let mandatoryUpdateActive = false;
let mandatoryUpdateReady = false;
let mandatoryUpdateDownloadStarted = false;
let mandatoryUpdateVersion: string | null = null;
/** Permite cerrar el proceso para que NSIS/electron-updater complete la instalación. */
let mandatoryUpdateInstalling = false;
let mandatoryUpdateCheckScheduled = false;
/** Último estado enviado al renderer (reintento si el IPC llegó antes de que React montara). */
let mandatoryUpdateLastStatus: Record<string, unknown> | null = null;

function parseVersionParts(version: string): number[] {
    return version
        .replace(/^v/i, "")
        .split(/[.-]/)
        .map((part) => {
            const n = parseInt(part.replace(/\D/g, ""), 10);
            return Number.isFinite(n) ? n : 0;
        });
}

/** True si `remote` es estrictamente mayor que `current` (evita bucles si GitHub devuelve la misma versión). */
function isRemoteVersionNewer(remote: string, current: string): boolean {
    const r = parseVersionParts(remote);
    const c = parseVersionParts(current);
    const len = Math.max(r.length, c.length);
    for (let i = 0; i < len; i++) {
        const rv = r[i] ?? 0;
        const cv = c[i] ?? 0;
        if (rv > cv) return true;
        if (rv < cv) return false;
    }
    return false;
}

function scheduleMandatoryUpdateCheck(): void {
    if (isDev || mandatoryUpdateCheckScheduled) return;
    mandatoryUpdateCheckScheduled = true;
    setTimeout(() => {
        void autoUpdater.checkForUpdates().catch((err) => {
            log.warn("checkForUpdates falló:", err);
        });
    }, 2000);
}

function notifyMandatoryUpdateStatus(payload: Record<string, unknown>): void {
    if (payload.phase === "idle") {
        mandatoryUpdateLastStatus = null;
    } else {
        mandatoryUpdateLastStatus = payload;
    }
    const win = mainWindowRef;
    if (!win || win.isDestroyed()) return;
    if (win.webContents.isDestroyed()) return;
    win.webContents.send("mandatory-update-status", payload);
}

function flushMandatoryUpdateStatusToRenderer(): void {
    if (!mandatoryUpdateLastStatus) return;
    const win = mainWindowRef;
    if (!win || win.isDestroyed() || win.webContents.isDestroyed()) return;
    win.webContents.send("mandatory-update-status", mandatoryUpdateLastStatus);
}

async function beginMandatoryDownload(): Promise<void> {
    if (!mandatoryUpdateActive || mandatoryUpdateDownloadStarted) return;
    mandatoryUpdateDownloadStarted = true;
    notifyMandatoryUpdateStatus({
        phase: "downloading",
        version: mandatoryUpdateVersion,
        currentVersion: app.getVersion(),
        percent: 0,
    });
    try {
        await autoUpdater.downloadUpdate();
    } catch (err: unknown) {
        mandatoryUpdateDownloadStarted = false;
        const errorMessage = String((err as Error)?.message || err);
        notifyMandatoryUpdateStatus({
            phase: "error",
            message: errorMessage,
            version: mandatoryUpdateVersion,
            currentVersion: app.getVersion(),
        });
    }
}

function attachMandatoryUpdateCloseGuard(mainWindow: BrowserWindow): void {
    mainWindow.on("close", (event) => {
        if (mandatoryUpdateActive && !mandatoryUpdateInstalling) {
            event.preventDefault();
        }
    });
}

function setupMandatoryAutoUpdater(): void {
    autoUpdater.autoDownload = false;
    autoUpdater.autoInstallOnAppQuit = true;
    autoUpdater.autoRunAppAfterInstall = true;

    autoUpdater.on("update-available", (info) => {
        const currentVersion = app.getVersion();
        const remoteVersion = info.version ?? "";
        if (!remoteVersion || !isRemoteVersionNewer(remoteVersion, currentVersion)) {
            log.info(
                "[autoUpdater] update-available ignorado (remota no es mayor):",
                { remoteVersion, currentVersion },
            );
            mandatoryUpdateActive = false;
            mandatoryUpdateReady = false;
            mandatoryUpdateDownloadStarted = false;
            mandatoryUpdateVersion = null;
            notifyMandatoryUpdateStatus({ phase: "idle" });
            return;
        }

        mandatoryUpdateActive = true;
        mandatoryUpdateReady = false;
        mandatoryUpdateDownloadStarted = false;
        mandatoryUpdateInstalling = false;
        mandatoryUpdateVersion = remoteVersion;
        notifyMandatoryUpdateStatus({
            phase: "notice",
            version: remoteVersion,
            currentVersion,
        });
        void beginMandatoryDownload();
    });

    autoUpdater.on("download-progress", (progress) => {
        if (!mandatoryUpdateDownloadStarted) return;
        notifyMandatoryUpdateStatus({
            phase: "downloading",
            version: mandatoryUpdateVersion,
            currentVersion: app.getVersion(),
            percent: progress.percent,
            transferred: progress.transferred,
            total: progress.total,
        });
    });

    autoUpdater.on("update-downloaded", (info) => {
        mandatoryUpdateReady = true;
        notifyMandatoryUpdateStatus({
            phase: "ready",
            version: info.version,
            currentVersion: app.getVersion(),
        });
    });

    autoUpdater.on("update-not-available", () => {
        mandatoryUpdateActive = false;
        mandatoryUpdateReady = false;
        mandatoryUpdateDownloadStarted = false;
        mandatoryUpdateVersion = null;
        notifyMandatoryUpdateStatus({ phase: "idle" });
    });

    autoUpdater.on("error", (err) => {
        log.error("Error en autoUpdater:", err);
        const errorMessage = String((err as Error)?.message || err);
        const failedDuringMandatoryDownload =
            mandatoryUpdateActive &&
            !mandatoryUpdateReady &&
            mandatoryUpdateDownloadStarted;

        if (failedDuringMandatoryDownload) {
            mandatoryUpdateDownloadStarted = false;
            notifyMandatoryUpdateStatus({
                phase: "error",
                message: errorMessage,
                version: mandatoryUpdateVersion,
                currentVersion: app.getVersion(),
            });
            return;
        }

        mandatoryUpdateActive = false;
        mandatoryUpdateReady = false;
        mandatoryUpdateDownloadStarted = false;
        mandatoryUpdateVersion = null;
    });

    ipcMain.removeHandler("mandatory-update-continue");
    ipcMain.handle("mandatory-update-continue", async () => {
        if (!mandatoryUpdateActive) {
            return {
                ok: false,
                message: "No hay actualización pendiente.",
            };
        }
        if (mandatoryUpdateDownloadStarted) {
            return { ok: true };
        }
        await beginMandatoryDownload();
        return { ok: mandatoryUpdateDownloadStarted || mandatoryUpdateReady };
    });

    ipcMain.removeHandler("mandatory-update-install");
    ipcMain.handle("mandatory-update-install", () => {
        if (!mandatoryUpdateReady) {
            return { ok: false, message: "La actualización aún no está lista." };
        }
        mandatoryUpdateInstalling = true;
        setImmediate(() => {
            autoUpdater.quitAndInstall(false, true);
        });
        return { ok: true };
    });

    ipcMain.removeHandler("mandatory-update-dismiss-error");
    ipcMain.handle("mandatory-update-dismiss-error", () => {
        if (mandatoryUpdateActive) {
            return {
                ok: false,
                message: "La actualización es obligatoria. Debe actualizar para continuar.",
            };
        }
        mandatoryUpdateReady = false;
        mandatoryUpdateDownloadStarted = false;
        mandatoryUpdateVersion = null;
        notifyMandatoryUpdateStatus({ phase: "idle" });
        return { ok: true };
    });

    ipcMain.removeHandler("mandatory-update-sync");
    ipcMain.handle("mandatory-update-sync", () => mandatoryUpdateLastStatus);
}

function getPrimaryWorkArea(): Rectangle {
    return screen.getPrimaryDisplay().workArea;
}

/** minWidth/minHeight acotados al monitor (evita ventana más ancha que la pantalla). */
function getMainWindowMinimumSize(workArea: Rectangle): {
    minWidth: number;
    minHeight: number;
} {
    return {
        minWidth: Math.min(workArea.width, MAIN_WINDOW_ABS_MIN_WIDTH),
        minHeight: Math.min(workArea.height, MAIN_WINDOW_ABS_MIN_HEIGHT),
    };
}

/**
 * Maximiza con el SO y luego bloquea el botón maximizar (sigue en pantalla completa).
 */
function maximizeAndLock(mainWindow: BrowserWindow): void {
    if (LOCK_MAXIMIZE_BUTTON) {
        mainWindow.setMaximizable(true);
        mainWindow.maximize();
        mainWindow.setMaximizable(false);
    } else {
        mainWindow.maximize();
    }
}

function showMainWindowWhenReady(mainWindow: BrowserWindow): void {
    maximizeAndLock(mainWindow);
    mainWindow.show();
}

function onDisplayMetricsChanged(): void {
    const mainWindow = mainWindowRef;
    if (!mainWindow || mainWindow.isDestroyed()) return;
    maximizeAndLock(mainWindow);
}

/**
 * Instancia única: evita dos procesos Electron (dos ventanas sueltas) si el usuario
 * abre la app otra vez (acceso directo, .exe duplicado, etc.).
 *
 * - requestSingleInstanceLock(): la primera instancia obtiene el "candado"; las demás no.
 * - Si no somos la primera: mostramos un mensaje y salimos con app.quit().
 * - Si somos la primera: al intentar abrir de nuevo, Electron dispara "second-instance"
 *   aquí (no en el segundo proceso) para traer la ventana ya abierta al frente.
 */
// En desarrollo se permiten varias instancias (p. ej. para probar dos empresas a la
// vez). En producción (app empaquetada) sigue siendo instancia única.
const gotTheLock = isDev || app.requestSingleInstanceLock();
if (!gotTheLock) {
    // Mostrar aviso en el proceso que no obtuvo el candado (showErrorBox tras ready
    // evita fallos en algunas plataformas si se muestra antes del evento "ready").
    app.whenReady().then(() => {
        dialog.showErrorBox(
            "SumApp ya está en ejecución",
            "La aplicación ya está abierta. Solo puede haber una instancia a la vez.",
        );
        app.quit();
    });
} else {
    app.on("second-instance", () => {
        const win = mainWindowRef;
        if (win && !win.isDestroyed()) {
            if (win.isMinimized()) {
                win.restore();
            }
            win.show();
            win.focus();
        }
    });
}

/**
 * Arranque real de la app (autoUpdater, IPC, ventana, etc.).
 * Solo debe ejecutarse en la primera instancia: si lo corriéramos también cuando
 * gotTheLock es false, el segundo proceso registraría listeners antes de salir.
 */
function startApplication(): void {
// LOGS DEL AUTOUPDATE
autoUpdater.logger = log as any;
(autoUpdater.logger as any).transports.file.level = "info";

// Actualizaciones obligatorias en producción (aviso → descarga tras «Entendido» → reinicio).
if (!isDev) {
    setupMandatoryAutoUpdater();
}

// Capturar todas las solicitudes de red
app.on("ready", () => {
    session.defaultSession.webRequest.onBeforeSendHeaders(
        { urls: ["*://api.sumapp.pe/*"] },
        (details, callback) => {
            // Forzar Origin y Referer para que el servidor de producción acepte la conexión
            details.requestHeaders["Origin"] = "https://sumapp.pe";
            details.requestHeaders["Referer"] = "https://sumapp.pe/";
            details.requestHeaders["User-Agent"] =
                "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

            callback({ requestHeaders: details.requestHeaders });
        },
    );
});

function createWindow() {
    const workArea = getPrimaryWorkArea();
    const { minWidth, minHeight } = getMainWindowMinimumSize(workArea);

    const appIcon = resolveAppIcon();

    const mainWindow = new BrowserWindow({
        width: Math.min(workArea.width, 1280),
        height: Math.min(workArea.height, 800),
        minWidth,
        minHeight,
        maximizable: true,
        show: false,
        title: "SumApp",
        ...(appIcon ? { icon: appIcon } : {}),
        webPreferences: {
            contextIsolation: false,
            nodeIntegration: true,
            webSecurity: false,
            allowRunningInsecureContent: true,
        },
        autoHideMenuBar: true, // Ocultar barra de menú (File, Edit, etc)
    });

    mainWindowRef = mainWindow;

    mainWindow.webContents.setWindowOpenHandler(({ url }) => {
        const target = String(url || "").trim();
        if (!target || target === "about:blank") {
            return { action: "allow" };
        }
        if (isDev && target.startsWith("http://localhost:5173")) {
            return { action: "allow" };
        }
        shell.openExternal(target).catch((err) => {
            log.warn("[main] openExternal falló:", err);
        });
        return { action: "deny" };
    });

    mainWindow.webContents.on("will-navigate", (event, navigationUrl) => {
        const allowed = isDev
            ? navigationUrl.startsWith("http://localhost:5173")
            : navigationUrl.startsWith("file://");
        if (!allowed) {
            event.preventDefault();
            shell.openExternal(navigationUrl).catch((err) => {
                log.warn("[main] will-navigate openExternal falló:", err);
            });
        }
    });

    mainWindow.once("ready-to-show", () => {
        showMainWindowWhenReady(mainWindow);
    });

    screen.removeListener("display-metrics-changed", onDisplayMetricsChanged);
    screen.on("display-metrics-changed", onDisplayMetricsChanged);

    attachMandatoryUpdateCloseGuard(mainWindow);

    mainWindow.webContents.on("did-finish-load", () => {
        flushMandatoryUpdateStatusToRenderer();
        scheduleMandatoryUpdateCheck();
    });

    mainWindow.on("closed", () => {
        mainWindowRef = null;
        screen.removeListener("display-metrics-changed", onDisplayMetricsChanged);
    });

    if (isDev) {
        // En desarrollo: cargar desde el servidor de Vite
        mainWindow.loadURL("http://localhost:5173");
        mainWindow.webContents.on("before-input-event", (event, input) => {
            if (input.type === "keyDown" && input.key === "F12") {
                mainWindow?.webContents.toggleDevTools();
            }
        });
    } else {
        // En producción: cargar desde archivos estáticos
        // Limpiar caché antes de cargar para asegurar que se carguen los últimos cambios
        mainWindow.webContents.session.clearCache().then(() => {
            mainWindow.loadFile(path.join(__dirname, "../dist/index.html"));
        });
    }
}

function normalizePrinterKey(s: string): string {
    return s
        .trim()
        .replace(/^\uFEFF/, "")
        .toLowerCase()
        .replace(/\s+/g, " ");
}

/** Quita sufijos típicos para alinear nombre WMI con el de Chromium. */
function stripPrinterNoise(s: string): string {
    return s
        .replace(/\s+printer\s*$/i, "")
        .replace(/\s+impresora\s*$/i, "")
        .trim();
}

/**
 * ¿Coincide el nombre de la impresora predeterminada del SO con la fila de Chromium?
 * Windows suele devolver "Brother X" y Chromium "Brother X Printer".
 */
function printerNamesMatch(
    osDefault: string,
    chromiumName: string,
    chromiumDisplay: string,
): boolean {
    const a = normalizePrinterKey(stripPrinterNoise(osDefault));
    if (!a) return false;
    const candidates = [
        normalizePrinterKey(stripPrinterNoise(chromiumName)),
        normalizePrinterKey(stripPrinterNoise(chromiumDisplay)),
    ].filter(Boolean);
    for (const b of candidates) {
        if (!b) continue;
        if (a === b) return true;
        if (
            a.length >= 6 &&
            b.length >= 6 &&
            (a.includes(b) || b.includes(a))
        ) {
            return true;
        }
    }
    return false;
}

function parsePowerShellPrinterName(out: string): string | null {
    const lines = out
        .split(/\r?\n/)
        .map((l) => l.trim().replace(/^\uFEFF/, ""))
        .filter(
            (l) =>
                l.length > 0 &&
                !/^Get-CimInstance|^CategoryInfo|^FullyQualifiedErrorId|^\+/i.test(
                    l,
                ),
        );
    if (lines.length === 0) return null;
    return lines[0] ?? null;
}

/** Impresora predeterminada del sistema operativo (no la de Chromium). */
function getDefaultSystemPrinterName(): string | null {
    try {
        if (process.platform === "win32") {
            try {
                const out = execFileSync(
                    "powershell.exe",
                    [
                        "-NoProfile",
                        "-NonInteractive",
                        "-ExecutionPolicy",
                        "Bypass",
                        "-Command",
                        'Get-CimInstance -ClassName Win32_Printer -Filter "Default=True" | Select-Object -ExpandProperty Name',
                    ],
                    {
                        encoding: "utf-8",
                        windowsHide: true,
                        timeout: 25000,
                        maxBuffer: 1024 * 1024,
                    },
                );
                const name = parsePowerShellPrinterName(out);
                if (name) {
                    log.info(
                        `[get-system-printers] Predeterminada Windows (CIM): "${name}"`,
                    );
                    return name;
                }
            } catch (e: any) {
                log.warn(
                    "getDefaultSystemPrinterName PowerShell CIM:",
                    e?.message || e,
                );
            }

            try {
                const out = execFileSync(
                    "powershell.exe",
                    [
                        "-NoProfile",
                        "-NonInteractive",
                        "-ExecutionPolicy",
                        "Bypass",
                        "-Command",
                        "(Get-CimInstance Win32_Printer | Where-Object { $_.Default -eq $true } | Select-Object -First 1 -ExpandProperty Name)",
                    ],
                    {
                        encoding: "utf-8",
                        windowsHide: true,
                        timeout: 25000,
                        maxBuffer: 1024 * 1024,
                    },
                );
                const name = parsePowerShellPrinterName(out);
                if (name) {
                    log.info(
                        `[get-system-printers] Predeterminada Windows (Where-Object): "${name}"`,
                    );
                    return name;
                }
            } catch (e: any) {
                log.warn(
                    "getDefaultSystemPrinterName PowerShell Where:",
                    e?.message || e,
                );
            }

            try {
                const out = execFileSync(
                    "cmd.exe",
                    [
                        "/d",
                        "/s",
                        "/c",
                        "wmic printer where Default=true get Name /value 2>nul",
                    ],
                    {
                        encoding: "utf-8",
                        windowsHide: true,
                        timeout: 20000,
                        maxBuffer: 1024 * 1024,
                    },
                );
                const m = out.match(/Name=([^\r\n]+)/i);
                const name = m?.[1]?.trim();
                if (name) {
                    log.info(
                        `[get-system-printers] Predeterminada Windows (wmic): "${name}"`,
                    );
                    return name;
                }
            } catch (e: any) {
                log.warn("getDefaultSystemPrinterName wmic:", e?.message || e);
            }

            log.warn(
                "[get-system-printers] No se pudo obtener impresora predeterminada en Windows.",
            );
            return null;
        }
        if (process.platform === "darwin" || process.platform === "linux") {
            const out = execFileSync("lpstat", ["-d"], {
                encoding: "utf-8",
                timeout: 10000,
            });
            const line = out
                .split(/\r?\n/)
                .find((l) =>
                    /default destination|destino predeterminado|predeterminad/i.test(
                        l,
                    ),
                );
            if (!line) return null;
            const m = line.match(/:\s*(.+?)\s*$/);
            const name = m ? m[1].trim() : null;
            if (!name || /^no default|ningún|ningun/i.test(name)) return null;
            return name;
        }
    } catch (e: any) {
        log.warn("getDefaultSystemPrinterName:", e?.message || e);
    }
    return null;
}

function registerIpcHandlers(): void {
    ipcMain.removeHandler("get-system-printers");
    /** Impresoras del SO (Chromium PrinterInfo: name, displayName, description, options). */
    ipcMain.handle(
        "get-system-printers",
        async (): Promise<{
            ok: boolean;
            printers: Array<{
                name: string;
                displayName: string;
                description: string;
                isSystemDefault: boolean;
                options?: Record<string, string>;
            }>;
            defaultPrinterName: string | null;
            message?: string;
        }> => {
            try {
                const win =
                    mainWindowRef ||
                    BrowserWindow.getFocusedWindow() ||
                    BrowserWindow.getAllWindows()[0];
                if (!win || win.isDestroyed()) {
                    return {
                        ok: false,
                        printers: [],
                        defaultPrinterName: null,
                        message:
                            "No hay ventana activa para consultar impresoras.",
                    };
                }
                const osDefaultName = getDefaultSystemPrinterName();

                const list = await win.webContents.getPrintersAsync();
                const chromiumDefaultRaw = list.find(
                    (p) => (p as { isDefault?: boolean }).isDefault === true,
                );
                const chromiumDefaultLabel =
                    chromiumDefaultRaw?.displayName ||
                    chromiumDefaultRaw?.name ||
                    null;

                const bannerDefaultName = osDefaultName || chromiumDefaultLabel;

                const printers = list.map((p) => {
                    const name = p.name ?? "";
                    const displayName = p.displayName ?? "";
                    const chromiumSaysDefault =
                        (p as { isDefault?: boolean }).isDefault === true;
                    const matchesOs =
                        !!osDefaultName &&
                        printerNamesMatch(osDefaultName, name, displayName);
                    const isSystemDefault = matchesOs || chromiumSaysDefault;
                    return {
                        name,
                        displayName,
                        description: p.description ?? "",
                        isSystemDefault,
                        options:
                            p.options && typeof p.options === "object"
                                ? { ...(p.options as Record<string, string>) }
                                : undefined,
                    };
                });

                const marked = printers.some((x) => x.isSystemDefault);
                if (osDefaultName && !marked) {
                    log.info(
                        `[get-system-printers] Predeterminada SO "${osDefaultName}" no coincide con ninguna fila; cabecera igual muestra el nombre de Windows.`,
                    );
                }
                if (!osDefaultName && chromiumDefaultLabel) {
                    log.info(
                        `[get-system-printers] Predeterminada vía Chromium isDefault: "${chromiumDefaultLabel}"`,
                    );
                }

                return {
                    ok: true,
                    printers,
                    defaultPrinterName: bannerDefaultName,
                };
            } catch (err: any) {
                log.error("get-system-printers:", err);
                return {
                    ok: false,
                    printers: [],
                    defaultPrinterName: null,
                    message: err?.message || String(err),
                };
            }
        },
    );

    registerPrintHandler();
    registerDocumentPreviewHandler();
    registerSunatDownloadHandler();
    registerExcelDownloadHandler();

    ipcMain.removeHandler("check-for-updates");
    ipcMain.handle("check-for-updates", async () => {
        if (isDev) {
            return {
                success: false,
                message: "En modo desarrollo no se buscan actualizaciones.",
            };
        }
        try {
            const result = await autoUpdater.checkForUpdates();
            const hasUpdate = result?.updateInfo != null;
            return {
                success: true,
                hasUpdate,
                message: hasUpdate
                    ? "Actualización encontrada. Se está descargando..."
                    : "No hay actualizaciones disponibles. Ya tienes la última versión.",
            };
        } catch (err: any) {
            log.error("Error al buscar actualizaciones:", err);
            return {
                success: false,
                message: err?.message || "Error al buscar actualizaciones.",
            };
        }
    });

    log.info(
        "[main] Handlers IPC registrados: get-system-printers, print-json-document, print-json-document-dialog, document-json-to-pdf, document-json-to-html, download-html-a4-pdf, download-document-pdf, open-external-url, download-official-document-pdf, download-remote-file, download-excel-file, check-for-updates",
    );
}
if (isDev) {
    // Ignorar errores de certificado en desarrollo
    app.commandLine.appendSwitch("ignore-certificate-errors");
}

// También puedes agregar un handler para errores de certificado
app.on(
    "certificate-error",
    (event, webContents, url, error, certificate, callback) => {
        log.error(`❌ Certificate Error: ${url} - ${error}`);
        if (isDev) {
            event.preventDefault();
            callback(true); // Continuar con la conexión
        } else {
            callback(false);
        }
    },
);
app.whenReady().then(() => {
    registerIpcHandlers();

    // Configurar CSP para seguridad y permitir medios externos
    session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
        const responseHeaders = { ...details.responseHeaders };

        if (isDev) {
            // En desarrollo, desactivamos el CSP que estamos inyectando para evitar bloqueos de fuentes/estilos
            // Electron mostrará una advertencia de seguridad en la consola, lo cual es normal en dev.
            callback({ responseHeaders });
            return;
        }

        // Cabecera de seguridad CSP para PRODUCCIÓN (incluye IP local del build si existe app-config.json)
        const csp = buildProductionCsp();
        responseHeaders["Content-Security-Policy"] = [csp];

        callback({ responseHeaders });
    });

    // Desactivar caché en producción para asegurar que se carguen los últimos cambios
    if (!isDev) {
        // Limpiar solo el caché (NO el localStorage para mantener datos de autenticación)
        session.defaultSession.clearCache();
        // NO limpiar clearStorageData() para mantener companyData y otros datos de autenticación

        // Interceptar solicitudes para desactivar caché (solo una vez al iniciar)
        session.defaultSession.webRequest.onBeforeSendHeaders(
            (details, callback) => {
                callback({
                    requestHeaders: {
                        ...details.requestHeaders,
                        "Cache-Control": "no-cache, no-store, must-revalidate",
                        Pragma: "no-cache",
                        Expires: "0",
                    },
                });
            },
        );
    }

    logWindowsTaskbarStrategy();
    createWindow();

    app.on("activate", () => {
        if (BrowserWindow.getAllWindows().length === 0) {
            // Limpiar caché también al reactivar
            if (!isDev) {
                session.defaultSession.clearCache();
            }
            createWindow();
        }
    });
});

app.on("window-all-closed", () => {
    if (process.platform !== "darwin") app.quit();
});
}

// Segunda instancia: no entra aquí (mostró el cuadro de error y hizo app.quit() arriba).
if (gotTheLock) {
    startApplication();
}
