import { Hono } from "hono";
import { authValidator } from "../validators/authValidators.js";

const auth = new Hono({
  strict: false,
});

auth.post("/register", authValidator, async (c) => {
  const { email, password } = c.req.valid("json");
  try {
    const supabase = c.get("supabase");
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
    });
    if (!error) {
      return c.json(
        {
          user: data.user,
        },
        201,
      );
    }
    throw error;
  } catch (error: any) {
    console.warn("Error in registering", error);
    if (error?.code === "weak_password") {
      return c.json({ message: "Password is too weak" }, 400);
    }
    if (error?.status === 429) {
      return c.json({ message: "Too many attempts, try again later" }, 429);
    }
    // Same answer for existing accounts and other rejections
    if (error?.status >= 400 && error?.status < 500) {
      return c.json({ message: "Could not create account" }, 400);
    }
    return c.json({ message: "Could not create account" }, 500);
  }
});

auth.post("/login", authValidator, async (c) => {
  const { email, password } = c.req.valid("json");
  try {
    const supabase = c.get("supabase");
    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });
    if (!error) {
      return c.json({
        user: data.user,
      });
    }
    throw error;
  } catch (error: any) {
    console.warn("Error in login", error);
    if (error?.code === "invalid_credentials") {
      return c.json({ message: "Invalid email or password" }, 401);
    }
    if (error?.code === "email_not_confirmed") {
      return c.json({ message: "Please confirm your email first" }, 403);
    }
    if (error?.status === 429) {
      return c.json({ message: "Too many attempts, try again later" }, 429);
    }
    return c.json({ message: "Could not log in" }, 500);
  }
});

auth.get("/me", (c) => {
  const user = c.get("user");
  const me = user ? { id: user.id, email: user.email } : null;

  return c.json({ user: me });
});

auth.post("/logout", async (c) => {
  try {
    const supabase = c.get("supabase");
    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser();
    if (userError || !user) {
      return c.json({ message: "Invalid user session" }, 401);
    }

    const { error } = await supabase.auth.signOut();
    if (!error) {
      return c.json({
        message: "Logged out successfully",
      });
    }
    throw error;
  } catch (error: any) {
    console.warn("Error in logout", error);
    return c.json({ message: error?.message }, 500);
  }
});

export default auth;
