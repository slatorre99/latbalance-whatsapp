import { config } from './config.js';

export const fmt = (n) => new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 }).format(n);

export const unitPrice = (it) => (Number(it.salePrice) > 0 ? Number(it.salePrice) : Number(it.basePrice ?? 0));
const ENTITIES = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' ' };
const decode = (t) =>
  t.replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&([a-z]+);/gi, (m, n) => ENTITIES[n.toLowerCase()] ?? m);

// Mismos términos que traduce la página del catálogo (para que el cliente vea lo mismo en ambos lados).
const TRANSLATE = [
  [/\bPlayer Version\b/gi, 'Versión Jugador'], [/\bWorld Cup\b/gi, 'Copa del Mundo'], [/\bSpecial Edition\b/gi, 'Edición Especial'],
  [/\bAnniversary\b/gi, 'Aniversario'], [/\bHome\b/gi, 'Local'], [/\bAway\b/gi, 'Visitante'], [/\bThird\b/gi, 'Tercera'],
  [/\bGoalkeeper\b/gi, 'Portero'], [/\bGK\b/g, 'PO'], [/\bWomen'?s?\b/gi, 'Femenino'], [/\bKids Kit\b/gi, 'Kit Infantil'],
  [/\bLong[-\s]sleeved\b/gi, 'Manga Larga'], [/\bTraining\b/gi, 'Entrenamiento'], [/\bWindbreaker\b/gi, 'Cortaviento'],
  [/\bJacket\b/gi, 'Chaqueta'], [/\bTrack Top\b/gi, 'Top de Entrenamiento'], [/\bJersey\b/gi, 'Camiseta'],
  [/\bCrop Top Style\b/gi, 'Estilo Crop Top'], [/\bFootball Anthem\b/gi, 'Himno Fútbol'], [/\bSize\b/gi, 'Talla'],
];

// Limpia basura del scraping (entidades HTML, saltos de línea, "[2 fotos]", rangos de talla, "Columbia") y traduce.
export const itemName = (it) => {
  const clean = (t) =>
    decode(String(t || ''))
      .replace(/\[\s*\d+\s*fotos?\s*\]/gi, '')
      .replace(/\s+/g, ' ')
      .replace(/\s+(?:XS|S|M|L)\s*-\s*\d*X{0,3}L?\s*$/i, '')
      .replace(/\bColumbia\b/g, 'Colombia')
      .trim();
  if (it.nameEs) return clean(it.nameEs);
  return TRANSLATE.reduce((t, [re, to]) => t.replace(re, to), clean(it.name));
};
export const sizesOf = (it) => (it.inStock && it.sizesInStock?.length ? it.sizesInStock : it.sizes ?? []);

export const msg = {
  welcome: `¡Hola! 👋 Soy el asistente de *LatSports*. ¿Qué camiseta buscas? Escríbeme el equipo (ej: _Barcelona_, _Colombia_, _Real Madrid_) o *stock* para ver lo que tenemos listo para entregar.\n\n🔗 Mira todo el catálogo: ${config.appUrl}/catalogo\n\nEn cualquier momento escribe *asesor* para hablar con una persona.`,
  noResults: `No encontré nada con eso 😅 Prueba con otro equipo, escribe *stock* para ver lo disponible o mira todo el catálogo: ${config.appUrl}/catalogo\n\nSi buscas algo específico, escribe *asesor* y una persona te ayuda.`,
  card: (it, n) =>
    `*${n}.* ${itemName(it)}\n📏 Tallas: ${sizesOf(it).join(', ') || 'consultar'}\n${it.inStock ? '✅ Entrega inmediata' : '📦 Por encargo'}${unitPrice(it) > 0 ? '\n💰 ' + fmt(unitPrice(it)) : ''}`,
  compact: (items, from) =>
    items.map((it, i) => `*${from + i + 1}.* ${itemName(it)}\n📏 ${sizesOf(it).join(', ') || 'consultar'} · ${it.inStock ? '✅ Entrega inmediata' : '📦 Por encargo'}`).join('\n\n') + '\n\nElige una y te mando su foto 📸',
  catalogLink: (query, n, nStock) => {
    const q = encodeURIComponent(query);
    const base = `${config.appUrl}/catalogo?q=${q}`;
    const stock = nStock > 0
      ? `¿Las quieres de *entrega inmediata*? Tengo ${nStock} de ${query} listas para entregar. Dime tu *talla* y te muestro las que te sirven, o míralas aquí ya filtradas, con las tallas que hay:\n${base}&cat=instock`
      : `De ${query} no tengo nada listo para entrega inmediata; todo es por encargo 📦`;
    return `¡Tengo ${n >= 100 ? 'más de 100' : 'varias'} de *${query}*! 🙌 Para no llenarte el chat de fotos, míralas todas aquí:\n${base}\n\n${stock}\n\nCuando te guste una, ábrela en la página, agrégala al carrito y toca *Solicitar cotización por WhatsApp*: me llega y sigo con tus datos de envío 🙌`;
  },
  listEnd: () =>
    `Dime cuál te gusta (por el número o por el nombre), o escríbeme otro equipo para buscar 🙂\n\n🔗 Mira todo el catálogo: ${config.appUrl}/catalogo`,
  askStockSize: '¡Claro! 👕 Para mostrarte solo lo que te sirve: ¿qué *talla* buscas? (S, M, L, XL, XXL…) o escribe *todas* para verlo todo.',
  noStockSize: (z, avail) => `Ahora mismo no tengo talla *${z}* lista para entregar 😕 Tengo en stock: ${avail.join(', ')}. ¿Cuál prefieres? También puedes escribir un equipo para ver lo que hay por encargo, o mira el catálogo: ${config.appUrl}/catalogo`,
  noStockTeam: (t) => `De *${t}* no tengo nada listo para entregar ahora; todo lo de ese equipo es por encargo 📦 Si quieres ver el stock de otros equipos, escríbeme tu talla (S, M, L, XL…) o *todas*.`,
  sizeChosen: (it, size) => `Elegiste *${itemName(it)}* en talla *${size}*.`,
  cartChosen: (it, size) => `¡Hola! Recibí tu pedido 🙌 Elegiste *${itemName(it)}* en talla *${size}*.`,
  cartHuman: 'Recibí tu pedido 🙌 Una persona del equipo te escribe en un momento para confirmarte disponibilidad y precio.',
  ownerCart: (text, phone) => `🛒 Pedido del carrito web (${phone ?? 'número no visible'}), atiéndelo tú:\n\n${text.slice(0, 900)}`,
  oneEnd: (size) => `¿Te la separo${size ? ` en talla *${size}*` : ''}? Responde *sí* y seguimos con tus datos de envío 🙂`,
  soldOut: `Uy, justo se acaba de vender esa unidad 😕 Escríbeme otro equipo o talla, o mira todo el catálogo: ${config.appUrl}/catalogo`,
  noMore: `Esas son todas las que tengo con esa búsqueda 🙂 Escríbeme otro equipo, o mira todo el catálogo: ${config.appUrl}/catalogo`,
  pickInvalid: 'No te entendí 😅 Dime el *número* de la camiseta (ej: *1*), el equipo que buscas, o escribe *asesor* para hablar con una persona.',
  sizePrompt: (it) => `Elegiste *${itemName(it)}*. ¿Qué talla? Tengo: ${sizesOf(it).join(', ')}`,
  sizeOnly: (it, size) => `Elegiste *${itemName(it)}* en talla *${size}* (es la única que tengo).`,
  sizeUnavailable: (it) => `Esa talla no está disponible. Tengo: ${sizesOf(it).join(', ')}`,
  sizeInvalid: (it) => `No te entendí la talla 😅 Escríbeme solo la talla. Tengo: ${sizesOf(it).join(', ')}`,
  sizeNote: (immediate) => (immediate ? '✅ Esa talla la tenemos lista para entregar.' : '📦 Esa talla va por encargo, te confirmamos el tiempo de llegada.'),
  askName: '¿A nombre de quién va el pedido?',
  askAddress: '¿A qué dirección te lo enviamos? (barrio, calle y detalles)',
  askPhone: '¿Cuál es tu número de celular para coordinar la entrega?',
  addressInvalid: 'Escríbeme la dirección completa, por favor (barrio, calle y detalles).',
  phoneInvalid: 'Ese número no parece válido. Escríbelo con 10 dígitos (ej: 3001234567).',
  confirm: (s) =>
    `Revisa tu pedido:\n\n👕 ${itemName(s.item)}\n📏 Talla ${s.size}${unitPrice(s.item) > 0 ? '\n💰 ' + fmt(unitPrice(s.item)) : ''}\n👤 ${s.name}\n📍 ${s.address}\n📱 ${s.phone}\n\n¿Todo bien? Responde *sí* para confirmar o *no* para empezar de nuevo.`,
  restart: 'Listo, empecemos de nuevo 🙂',
  done: (r) =>
    `✅ ¡Pedido registrado! (ref. ${r.orderId})\n\n` +
    (r.total > 0
      ? (config.paymentText ? `Para pagar:\n${config.paymentText}\n\nCuando pagues, envíanos el comprobante por aquí.` : 'En un momento te enviamos los datos para el pago.')
      : 'Una persona del equipo te escribe en un momento para confirmarte el valor final (depende de la versión y los detalles) y pasarte los datos para pagar.'),
  handoff: 'Listo, ya le avisé a una persona del equipo para que te escriba 🙌',
  error: 'Uy, tuve un problema técnico 😓 Ya le avisé a una persona del equipo para que te ayude.',
  cancelled: 'Listo, cancelé la conversación. Escríbeme *catálogo* cuando quieras volver.',
  owner: (s, r) => `🛒 Pedido nuevo por el bot (${r.orderId})\n${itemName(s.item)} · Talla ${s.size}\n${s.name} · ${s.phone}\n${s.address}\nTotal: ${r.total > 0 ? fmt(r.total) : 'sin precio, confirmar con el cliente'}`,
  ownerHandoff: (phone) => `🙋 Un cliente pidió hablar con una persona: ${phone ?? 'número no visible'}`,
};
