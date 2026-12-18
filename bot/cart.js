import { msg, itemName, sizesOf } from './messages.js';
import { newState } from './steps.js';

// Mensaje armado por el carrito de la web: "• 1x Nombre · Talla M\n  https://…/catalogo?item=<uuid>"
export const WEB_CART = /quiero pedir estas camisetas/i;
const EXTRAS = /versi[oó]n jugador|parches?|dorsal/i;
const UUID = /item=([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i;

export function parseCart(text) {
  return text
    .split('•')
    .slice(1)
    .map((chunk) => ({
      id: chunk.match(UUID)?.[1] ?? null,
      size: chunk.match(/Talla\s+([A-Za-z0-9]+)/i)?.[1] ?? null,
      qty: Number(chunk.match(/^\s*(\d+)\s*x/i)?.[1] ?? 1),
      extras: EXTRAS.test(chunk),
    }));
}

// Un solo producto sin extras: el bot sigue con nombre y dirección. Si no, lo atiende una persona.
// Devuelve el estado nuevo de la conversación, o null si pasó a una persona.
export async function handleWebCart(text, phone, io, api) {
  const lines = parseCart(text);
  const one = lines.length === 1 && lines[0].qty === 1 && !lines[0].extras && lines[0].id && lines[0].size;
  const item = one ? await api.getItem(lines[0].id).catch(() => null) : null;
  const size = item ? sizesOf(item).find((z) => z.toLowerCase() === lines[0].size.toLowerCase()) : null;
  if (!item || !size) {
    await io.reply(msg.cartHuman);
    await io.notifyOwner(msg.ownerCart(text, phone));
    return null;
  }
  const s = newState(phone ? phone.slice(-10) : null);
  Object.assign(s, { item, size, step: 'name' });
  await io.reply(msg.cartChosen(item, size));
  await io.reply(msg.sizeNote(item.inStock && item.sizesInStock?.includes(size)));
  await io.reply(msg.askName);
  return s;
}
