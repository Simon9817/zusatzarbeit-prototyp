"use client";
import { createBrowserClient } from "@supabase/ssr";

export function browserDb(url: string, key: string) {
  return createBrowserClient(url, key);
}
