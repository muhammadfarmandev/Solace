import webpush from "web-push";
import nodemailer from "nodemailer";

const vapidPublicKey = process.env.VAPID_PUBLIC_KEY;
const vapidPrivateKey = process.env.VAPID_PRIVATE_KEY;
const vapidEmail = process.env.VAPID_EMAIL;

if (vapidPublicKey && vapidPrivateKey && vapidEmail) {
  webpush.setVapidDetails(vapidEmail, vapidPublicKey, vapidPrivateKey);
}

function getMailTransporter() {
  const user = process.env.GMAIL_USER;
  const pass = process.env.GMAIL_APP_PASSWORD?.replace(/\s+/g, "");
  if (!user || !pass) return null;

  return nodemailer.createTransport({
    service: "gmail",
    auth: { user, pass },
  });
}

function toErrorMessage(err) {
  if (!err) return "Unknown error";
  if (err instanceof Error) return err.message;
  return String(err);
}

export async function sendPushNotification(subscription, payload) {
  if (!vapidPublicKey || !vapidPrivateKey || !vapidEmail) {
    return {
      ok: false,
      provider: "web-push",
      error: "Missing VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, or VAPID_EMAIL",
      statusCode: null,
      invalidSubscription: false,
    };
  }
  if (!subscription || typeof subscription !== "object") {
    return {
      ok: false,
      provider: "web-push",
      error: "Push subscription is missing",
      statusCode: null,
      invalidSubscription: false,
    };
  }

  try {
    await webpush.sendNotification(subscription, JSON.stringify(payload));
    return {
      ok: true,
      provider: "web-push",
      error: null,
      statusCode: 201,
      invalidSubscription: false,
    };
  } catch (err) {
    const statusCode = Number(err?.statusCode) || null;
    const invalidSubscription = statusCode === 404 || statusCode === 410;
    return {
      ok: false,
      provider: "web-push",
      error: toErrorMessage(err),
      statusCode,
      invalidSubscription,
    };
  }
}

export async function sendEmailNotification({ toEmail, subject, text, html }) {
  const transporter = getMailTransporter();
  if (!transporter) {
    return {
      ok: false,
      provider: "nodemailer",
      error: "Missing GMAIL_USER or GMAIL_APP_PASSWORD",
      statusCode: null,
    };
  }

  const from = process.env.GMAIL_USER;
  try {
    await transporter.sendMail({
      from: `"Solace" <${from}>`,
      to: toEmail,
      subject,
      text,
      html,
    });
    return {
      ok: true,
      provider: "nodemailer",
      error: null,
      statusCode: 200,
    };
  } catch (err) {
    return {
      ok: false,
      provider: "nodemailer",
      error: toErrorMessage(err),
      statusCode: null,
    };
  }
}

export async function sendTestPush(subscription, userId) {
  const payload = {
    title: "Solace Test Notification",
    body: `Push is working for user ${userId.slice(0, 8)}.`,
  };
  const result = await sendPushNotification(subscription, payload);
  if (!result.ok) throw new Error(result.error || "Failed to send test push");
}

export async function sendTestEmail(toEmail) {
  const result = await sendEmailNotification({
    toEmail,
    subject: "Solace test email",
    text: "Your Solace notification email channel is configured correctly.",
    html: "<p>Your <strong>Solace</strong> notification email channel is configured correctly.</p>",
  });
  if (!result.ok) throw new Error(result.error || "Failed to send test email");
}
