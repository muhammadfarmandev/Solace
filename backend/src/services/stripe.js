import Stripe from "stripe";
import { supabase } from "../lib/supabase.js";

const stripeSecretKey = process.env.STRIPE_SECRET_KEY;
export const stripe = stripeSecretKey
  ? new Stripe(stripeSecretKey, { apiVersion: "2024-06-20" })
  : null;

function requireStripe() {
  if (!stripe) {
    throw new Error("Stripe is not configured. Set STRIPE_SECRET_KEY.");
  }
  return stripe;
}

export async function getOrCreateStripeCustomer(userId) {
  const { data: profile, error } = await supabase
    .from("profiles")
    .select("id, display_name, stripe_customer_id")
    .eq("id", userId)
    .single();
  if (error || !profile) throw error || new Error("Profile not found");

  if (profile.stripe_customer_id) {
    return profile.stripe_customer_id;
  }

  const stripeClient = requireStripe();
  const { data: userRes } = await supabase.auth.admin.getUserById(userId);
  const email = userRes?.user?.email || undefined;

  const customer = await stripeClient.customers.create({
    email,
    name: profile.display_name || undefined,
    metadata: { user_id: userId },
  });

  const { error: updateError } = await supabase
    .from("profiles")
    .update({ stripe_customer_id: customer.id })
    .eq("id", userId);
  if (updateError) throw updateError;

  return customer.id;
}

export function constructStripeEvent(rawBody, signature) {
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!webhookSecret) throw new Error("Missing STRIPE_WEBHOOK_SECRET");
  const stripeClient = requireStripe();
  return stripeClient.webhooks.constructEvent(rawBody, signature, webhookSecret);
}

export async function markWebhookEventProcessed(event) {
  const { data, error } = await supabase
    .from("stripe_webhook_events")
    .insert({
      stripe_event_id: event.id,
      event_type: event.type,
    })
    .select("id")
    .single();

  if (error) {
    if (error.code === "23505") return false;
    throw error;
  }
  return Boolean(data?.id);
}

export async function applySubscriptionStateFromStripe({
  stripeCustomerId,
  stripeSubscriptionId,
  status,
  priceId,
}) {
  const tierMap = {
    [process.env.STRIPE_PRICE_PRO_MONTHLY || ""]: "pro",
    [process.env.STRIPE_PRICE_PLUS_MONTHLY || ""]: "plus",
  };

  const nextTier = tierMap[priceId] || "free";
  const normalizedStatus = status || "inactive";

  const { error } = await supabase
    .from("profiles")
    .update({
      stripe_customer_id: stripeCustomerId || null,
      stripe_subscription_id: stripeSubscriptionId || null,
      subscription_tier: nextTier,
      subscription_status: normalizedStatus,
    })
    .eq("stripe_customer_id", stripeCustomerId);
  if (error) throw error;
}
