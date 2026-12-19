import type { Context, Next } from "hono";
import { getCookie, setCookie } from "hono/cookie";
import { HTTPException } from "hono/http-exception";
import { createServerClient } from "@supabase/ssr";

import { env } from "../env.js";
import type { BasicSupabaseClient } from "../types/supabase.js";

const isProduction = env.nodeEnv === "production" || process.env.VERCEL === "1";

function createSupabaseForRequest(c: Context) {
  return createServerClient(env.supabaseUrl, env.supabaseKey, {
    cookies: {
      getAll() {
        const cookies = getCookie(c);

        return Object.entries(cookies).map(([name, value]) => ({
          name,
          value,
        }));
      },

      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value, options }) => {
          setCookie(c, name, value, {
            domain: options.domain,
            expires: options.expires,
            maxAge: options.maxAge,
            httpOnly: true,
            secure: isProduction,
            // The frontend calls the API through its own /api proxy, so the cookie
            // is first-party. Lax keeps it out of cross-site posts (CSRF).
            sameSite: "lax",
            path: "/",
          });
        });
      },
    },
  });
}

async function setSupabaseContext(c: Context): Promise<void> {
  const existingClient = c.get("supabase") as BasicSupabaseClient | undefined;

  if (existingClient) {
    return;
  }

  const supabase = createSupabaseForRequest(c);

  c.set("supabase", supabase as any);

  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  c.set("user", error ? null : user);
}

export async function optionalAuth(c: Context, next: Next) {
  await setSupabaseContext(c);
  await next();
}

export async function requireAuth(c: Context, next: Next) {
  await setSupabaseContext(c);
  const user = c.get("user");

  if (!user) {
    throw new HTTPException(401, {
      message: "unauthorized",
    });
  }
  await next();
}
