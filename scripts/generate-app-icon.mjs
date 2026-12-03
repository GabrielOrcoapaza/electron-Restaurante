/**
 * Genera public/SumApp.ico con varias resoluciones desde public/SumApp.png (512×512).
 * Windows necesita 16–256 px en el .exe; un .ico de un solo tamaño se ve borroso al escalar.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import pngToIco from "png-to-ico";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const srcPng = path.join(root, "public", "SumApp.png");
const outIco = path.join(root, "public", "SumApp.ico");
const outTaskbarIco = path.join(root, "public", "SumApp-taskbar.ico");

const meta = await sharp(srcPng).metadata();
if ((meta.width ?? 0) < 256 || (meta.height ?? 0) < 256) {
    throw new Error(
        `SumApp.png debe ser al menos 256×256 (actual: ${meta.width}×${meta.height})`,
    );
}

const sizes = [16, 24, 32, 48, 64, 128, 256];
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "sumapp-icon-"));
const tmpFiles = [];

try {
    for (const size of sizes) {
        const out = path.join(tmpDir, `${size}.png`);
        await sharp(srcPng).resize(size, size).png().toFile(out);
        tmpFiles.push(out);
    }

    const ico = await pngToIco(tmpFiles);
    fs.writeFileSync(outIco, ico);
    const count = ico.readUInt16LE(4);
    console.log(`[generate-app-icon] ${outIco} (${count} tamaños, ${ico.length} bytes)`);

    const taskbarSizes = ["16.png", "32.png", "48.png", "256.png"];
    const taskbarPngs = taskbarSizes.map((f) => path.join(tmpDir, f));
    const taskbarIco = await pngToIco(taskbarPngs);
    fs.writeFileSync(outTaskbarIco, taskbarIco);
    console.log(
        `[generate-app-icon] ${outTaskbarIco} (1 tamaño, ${taskbarIco.length} bytes, barra de tareas)`,
    );
} finally {
    for (const f of tmpFiles) {
        try {
            fs.unlinkSync(f);
        } catch {
            /* ignore */
        }
    }
    try {
        fs.rmdirSync(tmpDir);
    } catch {
        /* ignore */
    }
}