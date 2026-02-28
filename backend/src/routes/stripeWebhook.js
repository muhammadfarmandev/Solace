import express from "express";
import {
  applySubscriptionStateFromStripe,
  constructStripeEvent,
  markWebhookEventProcessed,
  stripe,
} from "../services/stripe.js";

const router = express.Router();

router.post("/webhook", express.raw({ type: "application/json" }), async (req, res) => {
  try {
    const signature = req.headers["stripe-signature"];
    if (!signature || typeof signature !== "string") {
      return res.status(400).send("Missing stripe-signature");
    }

    const event = constructStripeEvent(req.body, signature);
    const shouldProcess = await markWebhookEventProcessed(event);
    if (!shouldProcess) return res.json({ received: true, duplicate: true });

    if (event.type === "checkout.session.completed") {
      const session = event.data.object;
      const customerId = session.customer;
      const subscriptionId = session.subscription;
      let priceId = "";
      if (stripe && typeof subscriptionId === "string") {
        const sub = await stripe.subscriptions.retrieve(subscriptionId);
        priceId = sub.items?.data?.[0]?.price?.id || "";
      }
      await applySubscriptionStateFromStripe({
        stripeCustomerId: customerId,
        stripeSubscriptionId: subscriptionId,
        status: "active",
        priceId,
      });
    }

    if (event.type === "customer.subscription.updated" || event.type === "customer.subscription.created") {
      const sub = event.data.object;
      await applySubscriptionStateFromStripe({
        stripeCustomerId: sub.customer,
        stripeSubscriptionId: sub.id,
        status: sub.status,
        priceId: sub.items?.data?.[0]?.price?.id || "",
      });
    }

    if (event.type === "customer.subscription.deleted") {
      const sub = event.data.object;
      await applySubscriptionStateFromStripe({
        stripeCustomerId: sub.customer,
        stripeSubscriptionId: sub.id,
        status: "canceled",
        priceId: "",
      });
    }

    res.json({ received: true });
  } catch (err) {
    console.error("[stripe/webhook] error", err.message || err);
    res.status(400).send(`Webhook error: ${err.message || err}`);
  }
});

export default router;
