import { randomBytes } from "node:crypto";
import { sha256 } from "./hash";

/** 32 zufällige Bytes, URL-tauglich (43 Zeichen). Gespeichert wird nur der Hash. */
export function neuerToken(): string {
  return randomBytes(32).toString("base64url");
}

export function tokenHash(token: string): string {
  return sha256(`kundenlink:${token}`);
}

export function tokenFormatGueltig(token: string): boolean {
  return /^[A-Za-z0-9_-]{43}$/.test(token);
}
