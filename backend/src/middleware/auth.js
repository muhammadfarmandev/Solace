import { supabase } from "../lib/supabase.js";

/**
 * Verifies Supabase JWT from Authorization: Bearer <token>.
 * Attaches req.user = { id, email, ... } on success.
 * Sends 401 with { error, code } on failure.
 */
export async function requireAuth(req, res, next) {
  const authHeader = req.headers.authorization;
  const token = authHeader?.startsWith("Bearer ") ? authHeader.slice(7) : null;

  if (!token) {
    return res.status(401).json({
      error: "Missing or invalid Authorization header",
      code: "UNAUTHORIZED",
    });
  }

  try {
    const {
      data: { user },
      error,
    } = await supabase.auth.getUser(token);

    if (error || !user) {
      return res.status(401).json({
        error: error?.message ?? "Invalid or expired token",
        code: "UNAUTHORIZED",
      });
    }

    req.user = user;
    next();
  } catch (err) {
    return res.status(401).json({
      error: "Authentication failed",
      code: "UNAUTHORIZED",
    });
  }
}
