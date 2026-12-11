import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

// NOTE: "/menu" is deliberately absent — it is the public, no-auth ordering surface.
// "/admin" only gets a signed-in check here; admin capability is enforced separately by
// requireAdmin() in src/lib/admin.ts and by RLS on the underlying tables.
const PROTECTED_PREFIXES = ["/coffees", "/inventory", "/equipment", "/recipes", "/sessions", "/reference", "/brew", "/feedback", "/admin"];
// Signed-in visitors are sent home from these. "/welcome" is the signed-out front door.
const AUTH_PAGES = ["/login", "/signup", "/welcome"];

// Refreshes the auth session on every request and enforces route protection.
export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value),
          );
          supabaseResponse = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options),
          );
        },
      },
    },
  );

  // IMPORTANT: getUser() must be called to refresh the token; do not run logic between
  // createServerClient and getUser().
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { pathname } = request.nextUrl;
  const isProtected = PROTECTED_PREFIXES.some((p) => pathname.startsWith(p));
  const isAuthPage = AUTH_PAGES.some((p) => pathname.startsWith(p));

  if (!user && isProtected) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    return NextResponse.redirect(url);
  }

  // Signed out at "/": show the public landing page. A rewrite, not a redirect, so the address
  // stays the bare domain. Carry over any cookies the session refresh set on the way.
  if (!user && pathname === "/") {
    const url = request.nextUrl.clone();
    url.pathname = "/welcome";
    const res = NextResponse.rewrite(url);
    supabaseResponse.cookies.getAll().forEach((c) => res.cookies.set(c));
    return res;
  }

  if (user && isAuthPage) {
    const url = request.nextUrl.clone();
    url.pathname = "/";
    return NextResponse.redirect(url);
  }

  return supabaseResponse;
}
