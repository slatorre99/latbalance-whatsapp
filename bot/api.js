import { config } from './config.js';

export async function searchCatalog(query) {
  const params = new URLSearchParams({ limit: '5' });
  if (query === '__stock__') params.set('category', 'instock');
  else params.set('q', query);
  const res = await fetch(`${config.appUrl}/api/catalog?${params}`, { signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`catalog ${res.status}`);
  const data = await res.json();
  return data.items ?? [];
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
