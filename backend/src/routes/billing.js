import { Router } from "express";
import { supabase } from "../lib/supabase.js";
import { getOrCreateStripeCustomer, stripe } from "../services/stripe.js";

const router = Router();

router.get("/status", async (req, res) => {
  try {
    const { data, error } = await supabase
      .from("profiles")
      .select(
        "subscription_tier, subscription_status, stripe_customer_id, stripe_subscription_id, calls_this_month, calls_month_start"
      )
      .eq("id", req.user.id)
      .single();
    if (error) throw error;
    res.json(data);
  } catch (err) {
    res.status(500).json({
      error: err.message || "Failed to load billing status",
      code: "BILLING_STATUS_ERROR",
    });
  }
});

router.post("/checkout", async (req, res) => {
  try {
    const priceId = req.body?.price_id;
    if (!priceId || typeof priceId !== "string") {
      return res.status(400).json({
        error: "price_id is required",
        code: "BAD_REQUEST",
      });
    }

    if (!stripe) {
      return res.status(500).json({
        error: "Stripe is not configured",
        code: "STRIPE_NOT_CONFIGURED",
      });
    }

    const customerId = await getOrCreateStripeCustomer(req.user.id);
    const frontendUrl = process.env.FRONTEND_URL || "http://localhost:3000";

    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      customer: customerId,
      line_items: [{ price: priceId, quantity: 1 }],
      success_url: `${frontendUrl}/app/settings?billing=success`,
      cancel_url: `${frontendUrl}/app/settings?billing=cancelled`,
      metadata: { user_id: req.user.id },
    });

    res.json({ checkout_url: session.url });
  } catch (err) {
    res.status(500).json({
      error: err.message || "Failed to create checkout session",
      code: "CHECKOUT_SESSION_ERROR",
    });
  }
});

export default router;
