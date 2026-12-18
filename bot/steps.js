import { msg, sizesOf, itemName } from './messages.js';
import { imageUrl } from './api.js';

const YES = /^(s[ií]+|dale|listo|ok|confirmo|confirmar|correcto|claro)(\s|[.!]|$)/i;
const NO = /^(no|cambiar|corregir)(\s|[.!]|$)/i;
const FILLER = /\b(quiero|busco|una|un|la|el|los|las|de|del|camisetas?|cat[aá]logo|comprar|hola|ver|me|das|dame|tienes|tienen|necesito|buenas|buenos|dias|tardes|noches)\b/gi;

export function newState(phone) {
  return { step: 'search', phone, items: [], item: null, size: null, name: null, address: null };
}

const titleCase = (t) => t.toLowerCase().replace(/(^|\s)\S/g, (c) => c.toUpperCase());

async function doSearch(s, text, io) {
  const wantsStock = /\b(stock|inmediata|disponible|disponibles)\b/i.test(text);
  const query = wantsStock ? '__stock__' : text.replace(FILLER, ' ').replace(/\s+/g, ' ').trim();
  if (!query) return io.reply(msg.welcome);
  const items = await io.searchCatalog(query);
  if (!items.length) return io.reply(msg.noResults);
  s.items = items;
  s.step = 'pick';
  // Foto + nombre + tallas por camiseta; si falla una foto, va solo el texto.
  for (const [i, it] of items.entries()) {
    const img = imageUrl(it.images?.[0]);
    let sent = false;
    if (img) sent = await io.image(img, msg.card(it, i)).then(() => true, () => false);
    if (!sent) await io.reply(msg.card(it, i));
  }
  return io.reply(msg.listEnd);
}

async function doPick(s, text, io) {
  if (!/^\d{1,2}$/.test(text)) {
    if (text.length > 2) return doSearch(s, text, io);
    return io.reply(msg.pickInvalid);
  }
  const item = s.items[Number(text) - 1];
  if (!item) return io.reply(msg.pickInvalid);
  s.item = item;
  const sizes = sizesOf(item);
  if (sizes.length === 1) {
    s.size = sizes[0];
    s.step = 'name';
    await io.reply(msg.sizeOnly(item, s.size));
    await io.reply(msg.sizeNote(item.inStock && item.sizesInStock?.includes(s.size)));
    return io.reply(msg.askName);
  }
  s.step = 'size';
  return io.reply(msg.sizePrompt(item));
}

async function doSize(s, text, io) {
  const size = sizesOf(s.item).find((z) => z.toLowerCase() === text.trim().toLowerCase());
  if (!size) return io.reply(msg.sizeInvalid(s.item));
  s.size = size;
  s.step = 'name';
  const immediate = s.item.inStock && s.item.sizesInStock?.includes(size);
  await io.reply(msg.sizeNote(immediate));
  return io.reply(msg.askName);
}

async function doName(s, text, io) {
  if (text.length < 3) return io.reply(msg.askName);
  s.name = titleCase(text.slice(0, 80));
  s.step = 'address';
  return io.reply(msg.askAddress);
}

async function doAddress(s, text, io) {
  if (text.length < 8) return io.reply(msg.addressInvalid);
  s.address = text.slice(0, 200);
  if (s.phone) { s.step = 'confirm'; return io.reply(msg.confirm(s)); }
  s.step = 'phone';
  return io.reply(msg.askPhone);
}

async function doPhone(s, text, io) {
  const digits = text.replace(/\D/g, '');
  if (digits.length < 10) return io.reply(msg.phoneInvalid);
  s.phone = digits.slice(-10);
  s.step = 'confirm';
  return io.reply(msg.confirm(s));
}

async function doConfirm(s, text, io) {
  if (NO.test(text)) { Object.assign(s, newState(s.phone), { phone: s.phone }); await io.reply(msg.restart); return io.reply(msg.welcome); }
  if (!YES.test(text)) return io.reply(msg.confirm(s));
  const result = await io.createOrder({
    itemId: s.item.id, size: s.size, quantity: 1,
    clientName: s.name, phone: s.phone, address: s.address,
  });
  s.step = 'done';
  await io.reply(msg.done(result));
  await io.notifyOwner(msg.owner(s, result));
}

const HANDLERS = { search: doSearch, pick: doPick, size: doSize, name: doName, address: doAddress, phone: doPhone, confirm: doConfirm };

export async function step(s, text, io) {
  const handler = HANDLERS[s.step];
  if (!handler) return io.reply(msg.welcome);
  return handler(s, text.trim(), io);
}
