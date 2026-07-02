// client/src/lib/api.js
//
// Client API centralisé. Le token JWT est stocké en mémoire + localStorage
// (localStorage uniquement pour persister entre rechargements de page —
// pas utilisé dans les artifacts de démonstration, seulement dans cette
// vraie app Vite qui tourne dans un navigateur classique).

const API_BASE = import.meta.env.VITE_API_URL || "";

let inMemoryToken = localStorage.getItem("meva_token") || null;

export function setToken(token) {
  inMemoryToken = token;
  if (token) localStorage.setItem("meva_token", token);
  else localStorage.removeItem("meva_token");
}

export function getToken() {
  return inMemoryToken;
}

async function request(path, options = {}) {
  const headers = { ...(options.headers || {}) };
  if (inMemoryToken) headers.Authorization = `Bearer ${inMemoryToken}`;
  if (options.json !== undefined) {
    headers["Content-Type"] = "application/json";
    options.body = JSON.stringify(options.json);
  }

  const res = await fetch(`${API_BASE}${path}`, { ...options, headers });

  if (res.status === 401) {
    setToken(null);
    window.location.href = "/login";
    throw new Error("Session expirée");
  }

  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error(err.error || `Erreur ${res.status}`);
  }

  const contentType = res.headers.get("content-type") || "";
  if (contentType.includes("application/json")) return res.json();
  return res;
}

export const api = {
  get: (path) => request(path),
  post: (path, json) => request(path, { method: "POST", json }),
  put: (path, json) => request(path, { method: "PUT", json }),
  patch: (path, json) => request(path, { method: "PATCH", json }),
  del: (path) => request(path, { method: "DELETE" }),

  // Upload multipart (pour datasets / knowledge documents)
  async upload(path, file, extraFields = {}) {
    const form = new FormData();
    form.append("file", file);
    Object.entries(extraFields).forEach(([k, v]) => form.append(k, v));

    const headers = {};
    if (inMemoryToken) headers.Authorization = `Bearer ${inMemoryToken}`;

    const res = await fetch(`${API_BASE}${path}`, { method: "POST", body: form, headers });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: res.statusText }));
      throw new Error(err.error || `Erreur ${res.status}`);
    }
    return res.json();
  },

  // Streaming SSE (chat). onToken appelé pour chaque fragment reçu.
  async streamChat(conversationId, message, { onToken, onDraft, onError, onDone }) {
    const headers = { "Content-Type": "application/json" };
    if (inMemoryToken) headers.Authorization = `Bearer ${inMemoryToken}`;

    const res = await fetch(`${API_BASE}/api/conversations/${conversationId}/messages`, {
      method: "POST",
      headers,
      body: JSON.stringify({ message }),
    });

    if (!res.ok || !res.body) {
      onError?.(new Error(`Erreur ${res.status}`));
      return;
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const events = buffer.split("\n\n");
      buffer = events.pop();

      for (const evt of events) {
        const line = evt.replace(/^data:\s*/, "");
        if (!line.trim()) continue;
        const payload = JSON.parse(line);
        if (payload.error) onError?.(new Error(payload.error));
        else if (payload.done) onDone?.(payload.draft);
        else if (payload.token) onToken?.(payload.token);
      }
    }
  },
};
