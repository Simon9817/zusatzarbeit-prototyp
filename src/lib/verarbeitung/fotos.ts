import "server-only";
import sharp from "sharp";

/**
 * Rechnet ein Foto neu: dreht es nach EXIF-Ausrichtung, verkleinert es und
 * schreibt es ohne Metadaten (also ohne GPS-Standort, Kamera, Zeitstempel) als JPEG.
 */
export async function fotoBereinigen(daten: Uint8Array): Promise<Buffer> {
  return sharp(daten, { failOn: "error" })
    .rotate()
    .resize({ width: 2000, height: 2000, fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: 82, mozjpeg: true })
    .toBuffer();
}

export const MAX_FOTO_BYTES = 15 * 1024 * 1024;
