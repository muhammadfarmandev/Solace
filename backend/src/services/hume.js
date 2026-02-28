import { fetchAccessToken } from "hume";

const TTL_MS = 10 * 60 * 1000; // 10 minutes
let cachedToken = null;
let cachedAt = 0;

export async function getHumeAccessToken() {
  if (cachedToken && Date.now() - cachedAt < TTL_MS) {
    return cachedToken;
  }
  const apiKey = process.env.HUME_API_KEY;
  const secretKey = process.env.HUME_SECRET_KEY;
  if (!apiKey || !secretKey) {
    throw new Error("Missing HUME_API_KEY or HUME_SECRET_KEY");
  }
  const token = await fetchAccessToken({ apiKey, secretKey });
  if (!token || token === "undefined") {
    throw new Error("Failed to get Hume access token");
  }
  cachedToken = token;
  cachedAt = Date.now();
  return token;
}

/**
 * List chat events for a single chat (Hume REST API).
 * Endpoint: GET /v0/evi/chats/:id with query params; response has events_page.
 * Auth: X-Hume-Api-Key per Hume docs.
 */
export async function getChatEvents(chatId) {
  const apiKey = process.env.HUME_API_KEY;
  if (!apiKey) throw new Error("Missing HUME_API_KEY");
  const retryableStatuses = new Set([404, 409, 425, 429, 500, 502, 503, 504]);

  for (let attempt = 0; attempt < 4; attempt++) {
    const url = new URL(
      `https://api.hume.ai/v0/evi/chats/${encodeURIComponent(chatId)}`
    );
    url.searchParams.set("page_size", "100");
    url.searchParams.set("page_number", "0");
    url.searchParams.set("ascending_order", "true");

    const res = await fetch(url.toString(), {
      headers: { "X-Hume-Api-Key": apiKey },
    });
    if (res.ok) {
      const data = await res.json();
      const raw = data.events_page || data.events || [];
      return raw.map((e) => ({
        ...e,
        type: e.type?.toUpperCase?.() ?? e.type,
      }));
    }

    const text = await res.text();
    const shouldRetry = retryableStatuses.has(res.status) && attempt < 3;
    if (!shouldRetry) {
      throw new Error(`Hume chat events failed: ${res.status} ${text}`);
    }

    const delayMs = [1000, 2000, 4000][attempt] ?? 4000;
    await new Promise((resolve) => setTimeout(resolve, delayMs));
  }

  throw new Error("Hume chat events failed after retries");
}
