import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

/** Erneuert die Supabase-Sitzung und schickt Nicht-Angemeldete zur Anmeldung. */
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (liste) => {
          for (const { name, value } of liste) request.cookies.set(name, value);
          response = NextResponse.next({ request });
          for (const { name, value, options } of liste) response.cookies.set(name, value, options);
        },
      },
    },
  );
  const { data } = await supabase.auth.getUser();
  const pfad = request.nextUrl.pathname;
  const oeffentlich = pfad.startsWith("/anmelden") || pfad.startsWith("/einrichten") || pfad.startsWith("/k/") || pfad.startsWith("/api/");
  if (!data.user && !oeffentlich) {
    const url = request.nextUrl.clone();
    url.pathname = "/anmelden";
    url.search = "";
    return NextResponse.redirect(url);
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|webp|ico)$).*)"],
};
