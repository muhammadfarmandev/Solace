"use client";

import { useEffect, useMemo, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { apiGet, apiPost, apiPut } from "@/lib/api";

type UserRes = {
  profile: {
    notification_preferences?: { email?: boolean; push?: boolean } | null;
    push_subscription?: unknown;
  };
  activePersona: {
    id: string;
    name: string;
    description?: string | null;
    voice_description?: string | null;
    hume_config_id?: string | null;
  } | null;
};

type Persona = {
  id: string;
  name: string;
  description?: string | null;
  voice_description?: string | null;
  hume_config_id?: string | null;
};

type BillingStatus = {
  subscription_tier?: string;
  subscription_status?: string;
  calls_this_month?: number;
  calls_month_start?: string;
};

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export default function SettingsPage() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [emailEnabled, setEmailEnabled] = useState(true);
  const [pushEnabled, setPushEnabled] = useState(false);
  const [hasPushSubscription, setHasPushSubscription] = useState(false);
  const [savingEmail, setSavingEmail] = useState(false);
  const [savingPush, setSavingPush] = useState(false);
  const [sendingTestPush, setSendingTestPush] = useState(false);
  const [savingPersona, setSavingPersona] = useState(false);
  const [permissionState, setPermissionState] = useState<NotificationPermission>("default");
  const [personas, setPersonas] = useState<Persona[]>([]);
  const [selectedPersonaId, setSelectedPersonaId] = useState("");
  const [activePersonaId, setActivePersonaId] = useState("");
  const [billing, setBilling] = useState<BillingStatus | null>(null);
  const [startingCheckout, setStartingCheckout] = useState(false);

  const vapidPublicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || "";
  const pushSupported = useMemo(
    () =>
      typeof window !== "undefined" &&
      "serviceWorker" in navigator &&
      "PushManager" in window &&
      "Notification" in window,
    []
  );

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const [user, personaRows] = await Promise.all([
          apiGet<UserRes>("/api/user"),
          apiGet<Persona[]>("/api/personas"),
        ]);
        if (cancelled) return;
        const prefs = user.profile?.notification_preferences || {};
        setEmailEnabled(prefs.email ?? true);
        setPushEnabled(prefs.push ?? false);
        setHasPushSubscription(Boolean(user.profile?.push_subscription));
        setPersonas(personaRows || []);
        const currentPersonaId = user.activePersona?.id || "";
        setSelectedPersonaId(currentPersonaId);
        setActivePersonaId(currentPersonaId);
        try {
          const billingStatus = await apiGet<BillingStatus>("/api/billing/status");
          if (!cancelled) setBilling(billingStatus);
        } catch {
          // Billing may not be configured in all environments yet.
        }
        if (typeof Notification !== "undefined") {
          setPermissionState(Notification.permission);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to load settings");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  async function toggleEmail() {
    const next = !emailEnabled;
    setSavingEmail(true);
    setError(null);
    setSuccess(null);
    try {
      await apiPut("/api/notifications/preferences", { email: next });
      setEmailEnabled(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update email setting");
    } finally {
      setSavingEmail(false);
    }
  }

  async function enablePush() {
    if (!pushSupported) {
      setError("Push notifications are not supported in this browser.");
      return;
    }
    if (!vapidPublicKey) {
      setError("NEXT_PUBLIC_VAPID_PUBLIC_KEY is missing.");
      return;
    }
    setSavingPush(true);
    setError(null);
    setSuccess(null);
    try {
      const permission = await Notification.requestPermission();
      setPermissionState(permission);
      if (permission !== "granted") {
        throw new Error("Notification permission was not granted.");
      }

      const registration = await navigator.serviceWorker.register("/sw.js");
      let subscription = await registration.pushManager.getSubscription();
      if (!subscription) {
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
        });
      }

      await apiPost("/api/notifications/push-subscribe", {
        subscription: subscription.toJSON(),
      });
      await apiPut("/api/notifications/preferences", { push: true });
      setPushEnabled(true);
      setHasPushSubscription(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to enable push notifications");
    } finally {
      setSavingPush(false);
    }
  }

  async function disablePush() {
    setSavingPush(true);
    setError(null);
    setSuccess(null);
    try {
      const registration = await navigator.serviceWorker.getRegistration();
      const subscription = await registration?.pushManager.getSubscription();
      if (subscription) {
        await subscription.unsubscribe();
      }
      await apiPost("/api/notifications/push-unsubscribe", {});
      await apiPut("/api/notifications/preferences", { push: false });
      setPushEnabled(false);
      setHasPushSubscription(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to disable push notifications");
    } finally {
      setSavingPush(false);
    }
  }

  async function sendTestPushNow() {
    setSendingTestPush(true);
    setError(null);
    setSuccess(null);
    try {
      await apiPost("/api/notifications/test-push", {});
      setSuccess("Test push sent. Check your browser notifications.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to send test push");
    } finally {
      setSendingTestPush(false);
    }
  }

  async function savePersona() {
    if (!selectedPersonaId || selectedPersonaId === activePersonaId) return;
    setSavingPersona(true);
    setError(null);
    setSuccess(null);
    try {
      const user = await apiPut<UserRes>("/api/user/persona", {
        persona_id: selectedPersonaId,
      });
      const currentPersonaId = user.activePersona?.id || selectedPersonaId;
      setActivePersonaId(currentPersonaId);
      setSelectedPersonaId(currentPersonaId);
      setSuccess("Persona updated. Your next call will use this voice configuration.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update persona");
    } finally {
      setSavingPersona(false);
    }
  }

  async function startCheckout() {
    const priceId = process.env.NEXT_PUBLIC_STRIPE_PRICE_PRO_MONTHLY || "";
    if (!priceId) {
      setError("NEXT_PUBLIC_STRIPE_PRICE_PRO_MONTHLY is missing.");
      return;
    }
    setStartingCheckout(true);
    setError(null);
    setSuccess(null);
    try {
      const result = await apiPost<{ checkout_url?: string }>("/api/billing/checkout", {
        price_id: priceId,
      });
      if (result.checkout_url) {
        window.location.href = result.checkout_url;
        return;
      }
      throw new Error("Checkout URL was not returned.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to start checkout");
    } finally {
      setStartingCheckout(false);
    }
  }

  if (loading) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-semibold">Settings</h1>
        <p className="text-muted-foreground">Loading notification settings...</p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Settings</h1>
        <p className="text-muted-foreground">
          Manage how Solace keeps in touch with you.
        </p>
      </div>

      {error && (
        <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
          {error}
        </div>
      )}
      {success && (
        <div className="rounded-md border border-emerald-500/40 bg-emerald-500/10 p-3 text-sm text-emerald-700">
          {success}
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Persona</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm text-muted-foreground">
            Choose the voice/persona for future calls.
          </p>
          <div className="space-y-1">
            <p className="text-xs text-muted-foreground">Active persona</p>
            <select
              value={selectedPersonaId}
              onChange={(e) => setSelectedPersonaId(e.target.value)}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
            >
              <option value="">Select persona</option>
              {personas.map((persona) => (
                <option key={persona.id} value={persona.id}>
                  {persona.name}
                </option>
              ))}
            </select>
          </div>
          {personas.find((p) => p.id === selectedPersonaId)?.description && (
            <p className="rounded-md border bg-muted/30 p-3 text-sm text-muted-foreground">
              {personas.find((p) => p.id === selectedPersonaId)?.description}
            </p>
          )}
          <div className="flex justify-end">
            <Button
              onClick={savePersona}
              disabled={
                savingPersona ||
                !selectedPersonaId ||
                selectedPersonaId === activePersonaId
              }
              variant="outline"
            >
              {savingPersona ? "Saving..." : "Save persona"}
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Billing</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm text-muted-foreground">
            Manage subscription tier and monthly usage limits.
          </p>
          <div className="grid gap-2 text-sm text-muted-foreground">
            <p>Tier: {(billing?.subscription_tier || "free").toUpperCase()}</p>
            <p>Status: {billing?.subscription_status || "inactive"}</p>
            <p>Calls this month: {billing?.calls_this_month ?? 0}</p>
          </div>
          <div className="flex justify-end">
            <Button onClick={startCheckout} disabled={startingCheckout} variant="outline">
              {startingCheckout ? "Redirecting..." : "Upgrade to Pro"}
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Email notifications</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm text-muted-foreground">
            Receive daily reminders and weekly emotional summaries by email.
          </p>
          <div className="flex items-center justify-between rounded-md border p-3">
            <span className="text-sm font-medium">
              {emailEnabled ? "Enabled" : "Disabled"}
            </span>
            <Button onClick={toggleEmail} disabled={savingEmail} variant="outline">
              {savingEmail ? "Saving..." : emailEnabled ? "Disable" : "Enable"}
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Push notifications</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm text-muted-foreground">
            Get browser reminders to check in, even when this app is closed.
          </p>
          <div className="grid gap-2 text-sm text-muted-foreground">
            <p>Browser support: {pushSupported ? "Yes" : "No"}</p>
            <p>Permission: {permissionState}</p>
            <p>Subscription: {hasPushSubscription ? "Active" : "Not active"}</p>
            {!hasPushSubscription && (
              <p>
                Not active means this browser has not created a push subscription
                with your VAPID key yet.
              </p>
            )}
          </div>
          {!pushSupported && (
            <p className="rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-amber-700">
              Your browser does not support web push notifications.
            </p>
          )}
          {pushSupported && !vapidPublicKey && (
            <p className="rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-amber-700">
              NEXT_PUBLIC_VAPID_PUBLIC_KEY is missing. Add it to frontend env to
              enable push.
            </p>
          )}
          <div className="flex items-center justify-between rounded-md border p-3">
            <span className="text-sm font-medium">
              {pushEnabled ? "Enabled" : "Disabled"}
            </span>
            {pushEnabled ? (
              <Button onClick={disablePush} disabled={savingPush} variant="outline">
                {savingPush ? "Saving..." : "Disable"}
              </Button>
            ) : (
              <Button
                onClick={enablePush}
                disabled={savingPush || !pushSupported || !vapidPublicKey}
                variant="outline"
              >
                {savingPush ? "Saving..." : "Enable"}
              </Button>
            )}
          </div>
          <div className="flex items-center justify-between rounded-md border p-3">
            <span className="text-sm font-medium">Send test push</span>
            <Button
              onClick={sendTestPushNow}
              disabled={sendingTestPush || !hasPushSubscription}
              variant="outline"
            >
              {sendingTestPush ? "Sending..." : "Send test"}
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
