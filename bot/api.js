import { config } from './config.js';

export async function searchCatalog(query, offset = 0, limit = 5, category = null) {
  const params = new URLSearchParams({ limit: String(limit), offset: String(offset) });
  if (query === '__stock__') params.set('category', 'instock');
  else { params.set('q', query); if (category) params.set('category', category); }
  const res = await fetch(`${config.appUrl}/api/catalog?${params}`, { signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`catalog ${res.status}`);
  const data = await res.json();
  return { items: data.items ?? [], hasMore: Boolean(data.hasMore) };
}

export async function createOrder(payload) {
  const res = await fetch(`${config.appUrl}/api/bot/order`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-api-key': config.apiKey },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(25_000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? `order ${res.status}`);
  return data;
}

export function imageUrl(raw) {
  if (!raw) return null;
  return /yupoo\.com/.test(raw) ? `${config.appUrl}/api/img?url=${encodeURIComponent(raw)}` : raw;
}

export async function getItem(id) {
  const res = await fetch(`${config.appUrl}/api/catalog?id=${encodeURIComponent(id)}&limit=1&offset=0`, { signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`catalog item ${res.status}`);
  const data = await res.json();
  return data.items?.[0] ?? null;
}
