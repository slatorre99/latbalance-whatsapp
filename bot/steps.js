import { msg, sizesOf, itemName } from './messages.js';
import { imageUrl } from './api.js';

const YES = /^(s[ií]+|dale|listo|ok|confirmo|confirmar|correcto|claro)(\s|[.!]|$)/i;
const NO = /^(no|cambiar|corregir)(\s|[.!]|$)/i;
const FILLER = /(?<![\p{L}\p{N}])(quiero|busco|buscando|una|un|la|el|los|las|de|del|camisetas?|cat[aá]logo|comprar|hola|ver|me|das|dame|dime|tienes|tienen|tiene|hay|necesito|buenas|buenos|buen|buena|dias?|tardes|noches|gracias|amable|amablemente|hey|manda|mandame|mandar|enviar|envia|enviame|pasa|pasame|muestra|no|gust[oó]|gusta|ninguna|ninguno|otra|otro|otras|otros|algo|alg[uú]n|alguna|que|qu[eé]|con|para|por|favor|porfa|pero|y|o|en|mas|m[aá]s|muestrame|mu[eé]strame|mostrar|enviame|env[ií]ame|pasame|p[aá]same|quisiera|me\s+gustar[ií]a|jersey|camisa|camisa)(?![\p{L}\p{N}])/giu;

export function newState(phone) {
  return { step: 'search', phone, items: [], base: 0, hasMore: false, query: '', mode: 'api', pool: [], wantSize: null, item: null, size: null, name: null, address: null };
}

const titleCase = (t) => t.toLowerCase().replace(/(^|\s)\S/g, (c) => c.toUpperCase());

const MORE = /\b(m[aá]s|otras|otros|siguientes?|solo (tienes|hay|son|esas|estas)|nada m[aá]s)\b/i;
const ORD = { primera: 1, primero: 1, uno: 1, segunda: 2, segundo: 2, dos: 2, tercera: 3, tercero: 3, tres: 3, cuarta: 4, cuarto: 4, cuatro: 4, quinta: 5, quinto: 5, cinco: 5 };

const PAGE = 10;   // camisetas por búsqueda
const PHOTOS = 5;  // con foto; el resto va en lista de texto (la foto llega al elegir)

async function sendPhoto(io, it, caption) {
  const img = imageUrl(it.images?.[0]);
  return img ? io.image(img, caption).then(() => true, () => false) : false;
}

// Primeras PHOTOS con foto + ficha; las demás en un solo mensaje compacto.
async function renderList(s, items, offset, io) {
  s.photoed = new Set();
  for (const [i, it] of items.slice(0, PHOTOS).entries()) {
    const card = msg.card(it, offset + i + 1);
    if (await sendPhoto(io, it, card)) s.photoed.add(it.id);
    else await io.reply(card);
  }
  const rest = items.slice(PHOTOS);
  if (rest.length) await io.reply(msg.compact(rest, offset + PHOTOS));
  if (items.length === 1) {
    const sizes = sizesOf(items[0]);
    return io.reply(msg.oneEnd(s.wantSize ? sizes.find((z) => normSize(z) === normSize(s.wantSize)) : sizes.length === 1 ? sizes[0] : null));
  }
  return io.reply(msg.listEnd(s.hasMore));
}

// Prendas que no son camiseta: solo se muestran si el cliente las pide.
const NOT_JERSEY = /\b(jackets?|hoodie|hooded|puffer|vest|windbreaker|track ?suits?|pants|trousers|shorts|coat|sweatshirt|sweater|scarf|backpack|bag|cap|hat)\b/i;
const WANTS_OTHER = /chaqueta|jacket|hoodie|buzo|sudadera|chaleco|pantaloneta|short|pants|vest|abrigo|windbreaker|puffer|gorra|morral|bolso|bufanda/i;

// Busca en el catálogo (hasta 100 resultados), quita lo que no es camiseta y pagina localmente.
async function showPage(s, query, io, rawText = query) {
  const { items } = await io.searchCatalog(query, 0, 100);
  s.pool = WANTS_OTHER.test(rawText) ? items : items.filter((it) => !NOT_JERSEY.test(itemName(it)));
  s.query = query;
  s.wantSize = null;
  if (!s.pool.length) return io.reply(msg.noResults);
  // Muchos resultados (ej. "Real Madrid"): no se inunda el chat de fotos, se manda el catálogo ya filtrado.
  if (s.pool.length > PHOTOS) {
    s.step = 'search';
    const { items: ready } = await io.searchCatalog(query, 0, 100, 'instock');
    const nStock = WANTS_OTHER.test(rawText) ? ready.length : ready.filter((it) => !NOT_JERSEY.test(itemName(it))).length;
    // Si hay stock, el cliente puede responder directamente con su talla.
    if (nStock > 0) { s.step = 'stocksize'; s.stockTeam = query; }
    return io.reply(msg.catalogLink(query, items.length, nStock));
  }
  return showPool(s, 0, io);
}

const normSize = (z) => String(z).toLowerCase().replace(/^xxxl$/, '3xl').replace(/^xxl$/, '2xl').replace(/^xxxxl$/, '4xl');

// Stock filtrado por talla: se trae todo el stock y se pagina localmente.
async function showPool(s, offset, io) {
  const items = s.pool.slice(offset, offset + PAGE);
  Object.assign(s, { items, base: offset, hasMore: s.pool.length > offset + PAGE, step: 'pick', mode: 'pool' });
  return renderList(s, items, offset, io);
}

async function doStockSize(s, text, io) {
  const { items: raw } = await io.searchCatalog('__stock__', 0, 100);
  let items = raw.filter((it) => !NOT_JERSEY.test(itemName(it)));
  if (s.stockTeam) {
    const words = s.stockTeam.toLowerCase().split(' ').filter((w) => w.length >= 3);
    const mine = items.filter((it) => words.every((w) => itemName(it).toLowerCase().includes(w)));
    if (!mine.length) { const t = s.stockTeam; s.stockTeam = null; return io.reply(msg.noStockTeam(t)); }
    items = mine;
  }
  const all = /\b(todas?|todo|cualquiera|cualquier)\b/i.test(text);
  const words = text.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean).map(normSize);
  const avail = [...new Set(items.flatMap((it) => it.sizesInStock ?? []))];
  const want = all ? null : avail.find((z) => words.includes(normSize(z))) ?? null;
  if (!all && !want) {
    const asked = words.find((w) => /^(xs|s|m|l|xl|[2-4]xl)$/.test(w));
    if (!asked) return /stock|disponible|inmediata/i.test(text) ? io.reply(msg.askStockSize) : doSearch(s, text, io);
    return io.reply(msg.noStockSize(asked.toUpperCase(), avail));
  }
  s.pool = want ? items.filter((it) => it.sizesInStock?.some((z) => normSize(z) === normSize(want))) : items;
  s.wantSize = want;
  if (!s.pool.length) return io.reply(msg.noResults);
  return showPool(s, 0, io);
}

// Palabras demasiado genéricas: solas ("retro", "local") devuelven cientos de resultados que no son lo que pidió.
const GENERIC = new Set(['retro', 'local', 'home', 'visitante', 'away', 'tercera', 'camiseta', 'camisetas', 'jersey', 'version', 'edition', 'edicion', 'jugador', 'player', 'original', 'nueva', 'nuevo', 'vieja', 'viejo', 'antigua', 'antiguo', 'ultima', 'temporada']);

// Prueba con las palabras clave (de más largas a más cortas) hasta que el catálogo devuelva algo.
async function bestQuery(query, io) {
  const tokens = query.split(' ').filter((w) => w.length >= 3).slice(0, 6);
  if (!tokens.length) return null;
  const hasSpecific = tokens.some((w) => !GENERIC.has(w.toLowerCase()));
  const tried = new Set();
  for (let size = Math.min(tokens.length, 3); size >= 1; size--) {
    for (let i = 0; i + size <= tokens.length; i++) {
      const q = tokens.slice(i, i + size).join(' ');
      if (tried.has(q) || tried.size >= 10) continue;
      // Si hay una palabra específica (ej. un jugador), no se acepta una búsqueda solo con palabras genéricas.
      if (hasSpecific && tokens.slice(i, i + size).every((w) => GENERIC.has(w.toLowerCase()))) continue;
      tried.add(q);
      const { items } = await io.searchCatalog(q, 0, 1);
      if (items.length) return q;
    }
  }
  return null;
}

async function doSearch(s, text, io) {
  const wantsStock = /\b(stock|inmediata|disponible|disponibles)\b/i.test(text);
  const query = wantsStock ? '__stock__' : text.normalize('NFD').replace(/\p{M}/gu, '').replace(FILLER, ' ').replace(/[^\p{L}\p{N}\s/]/gu, ' ').replace(/\s+/g, ' ').trim();
  if (!query) return io.reply(msg.welcome);
  if (!wantsStock) {
    const q = await bestQuery(query, io);
    if (!q) return io.reply(msg.noResults);
    return showPage(s, q, io, text);
  }
  // "stock de barcelona" o "¿y para entrega inmediata?" tras ver un equipo: limitar el stock a ese equipo.
  const named = text.replace(/stock|inmediata|disponibles?|entrega/gi, ' ').replace(FILLER, ' ').replace(/[^\p{L}\p{N}\s/]/gu, ' ').replace(/\s+/g, ' ').trim();
  const prev = s.step === 'pick' && s.query && s.query !== '__stock__' ? s.query : '';
  s.stockTeam = named.length >= 3 ? named : prev;
  s.step = 'stocksize';
  return io.reply(msg.askStockSize);
}

// Entiende "la 2", "la segunda", "la del Santos", "más", etc.
function pickIndex(s, text) {
  const t = text.toLowerCase();
  const num = t.match(/^\D*?(\d{1,2})\D*$/);
  if (num) return Number(num[1]) - 1 - s.base;
  const ord = Object.keys(ORD).find((w) => new RegExp(`\\b${w}\\b`).test(t));
  if (ord) return ORD[ord] - 1;
  const words = t.replace(FILLER, ' ').split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 3);
  if (!words.length) return -1;
  const hits = s.items.map((it, i) => [i, itemName(it).toLowerCase()]).filter(([, n]) => words.every((w) => n.includes(w)));
  return hits.length === 1 ? hits[0][0] : -1;
}

async function doPick(s, text, io) {
  if (MORE.test(text) && !/\d/.test(text)) {
    if (!s.hasMore) return io.reply(msg.noMore);
    return showPool(s, s.base + s.items.length, io);
  }
  const idx = s.items.length === 1 && YES.test(text) ? 0 : pickIndex(s, text);
  const item = s.items[idx];
  if (!item) {
    // Si parece un número o texto muy corto, aclaramos; si no, lo tratamos como búsqueda nueva.
    if (/^\D*\d{1,2}\D*$/.test(text) || text.length <= 2) return io.reply(msg.pickInvalid);
    return doSearch(s, text, io);
  }
  s.item = item;
  if (!s.photoed?.has(item.id)) await sendPhoto(io, item, itemName(item));
  const sizes = sizesOf(item);
  const chosen = s.wantSize ? sizes.find((z) => normSize(z) === normSize(s.wantSize)) : null;
  if (chosen) {
    s.size = chosen;
    s.step = 'name';
    await io.reply(msg.sizeChosen(item, chosen));
    await io.reply(msg.sizeNote(true));
    return io.reply(msg.askName);
  }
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
  const words = text.toLowerCase().split(/[^\p{L}\p{N}]+/u);
  const size = sizesOf(s.item).find((z) => words.includes(z.toLowerCase()));
  if (!size) return io.reply(words.some((w) => /^(xs|s|m|l|xl|[2-4]?xl)$/.test(w)) ? msg.sizeUnavailable(s.item) : msg.sizeInvalid(s.item));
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
  let result;
  try {
    result = await io.createOrder({
      itemId: s.item.id, size: s.size, quantity: 1,
      clientName: s.name, phone: s.phone, address: s.address,
    });
  } catch (e) {
    // Otro cliente se llevó la unidad entre que eligió y confirmó.
    if (/stock insuficiente|talla no disponible/i.test(e.message)) {
      s.step = 'search';
      return io.reply(msg.soldOut);
    }
    throw e;
  }
  s.step = 'done';
  await io.reply(msg.done(result));
  await io.notifyOwner(msg.owner(s, result));
}

const HANDLERS = { search: doSearch, stocksize: doStockSize, pick: doPick, size: doSize, name: doName, address: doAddress, phone: doPhone, confirm: doConfirm };

export async function step(s, text, io) {
  const handler = HANDLERS[s.step];
  if (!handler) return io.reply(msg.welcome);
  return handler(s, text.trim(), io);
}
