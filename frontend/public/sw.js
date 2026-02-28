self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("push", (event) => {
  let data = { title: "Solace", body: "You have a new reminder." };
  try {
    if (event.data) data = event.data.json();
  } catch {
    // Ignore malformed payloads and use fallback content.
  }
  event.waitUntil(
    self.registration.showNotification(data.title || "Solace", {
      body: data.body || "You have a new reminder.",
    })
  );
});
