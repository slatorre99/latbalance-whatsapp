// Simula una conversación completa sin conectar a WhatsApp ni a la API real.
process.env.BOT_ENABLED = 'true';
process.env.BOT_TEST_NUMBERS = '3001112233';
process.env.BOT_OWNER_PHONE = '3009998877';
process.env.API_KEY = 'x'.repeat(32);
process.env.BOT_PAYMENT_TEXT = 'Nequi 300 000 0000 a nombre de Prueba';

const calls = [];
const items = [
  { id: 'a1', name: 'Barcelona 25/26 Local', nameEs: null, images: ['https://photo.yupoo.com/x/1.jpg'], sizes: ['S','M','L'], inStock: true, sizesInStock: ['M','L'], basePrice: 95000, salePrice: 0 },
  { id: 'a2', name: 'Barcelona 2006 Retro', images: [], sizes: ['M','L','XL'], inStock: false, sizesInStock: [], basePrice: 110000, salePrice: 99000 },
];
const stock = Array.from({ length: 14 }, (_, i) => ({ id: 's' + i, name: `Equipo${i} Retro`, images: [], sizes: ['M', 'L', 'XL'], inStock: true, sizesInStock: i < 13 ? ['L'] : ['M', 'L'], basePrice: 0 }));
const madrid = Array.from({ length: 12 }, (_, i) => ({ id: 'm' + i, name: `Real Madrid Modelo${i}`, images: ['https://photo.yupoo.com/x/e.jpg'], sizes: ['M'], inStock: false, sizesInStock: [], basePrice: 0 }));
const jacket = { id: 'j1', name: 'Barcelona Softshell Hooded Jacket', images: [], sizes: ['M'], inStock: false, sizesInStock: [], basePrice: 0 };
globalThis.fetch = async (url, opts) => {
  calls.push([String(url), opts?.method ?? 'GET']);
  if (String(url).includes('category=instock') && new URL(url).searchParams.has('q')) {
    const q = (new URL(url).searchParams.get('q') || '').toLowerCase();
    return { ok: true, json: async () => ({ items: /equipo/.test(q) ? stock.slice(0, 3) : [] }) };
  }
  if (String(url).includes('category=instock')) {
    const u = new URL(url); const lim = +u.searchParams.get('limit'), off = +u.searchParams.get('offset');
    return { ok: true, json: async () => ({ items: stock.slice(off, off + lim), hasMore: off + lim < stock.length }) };
  }
  if (/[?&]id=/.test(String(url))) return { ok: true, json: async () => ({ items: [items[0]] }) };
  if (String(url).includes('/api/catalog')) {
    const q = decodeURIComponent(String(url));
    const out = /barcelona/i.test(q) ? [...items, jacket] : /madrid/i.test(q) ? madrid : /solouno/i.test(q) ? [items[0]] : /equipo/i.test(q) ? stock : new URL(String(url)).searchParams.get('q')?.toLowerCase() === 'retro' ? madrid : [];
    return { ok: true, json: async () => ({ items: out }) };
  }
  if (String(url).includes('/api/bot/order')) return { ok: true, json: async () => ({ ok: true, orderId: 'ord123', total: 95000 }) };
  throw new Error('url inesperada ' + url);
};

const { handleIncoming } = await import('../bot/handler.js');
const sent = [];
const sock = {
  signalRepository: { lidMapping: { getLIDForPN: async (pn) => (pn.startsWith('573001112233') ? '99887766:5@lid' : null) } },
  sendPresenceUpdate: async () => {},
  sendMessage: async (jid, c) => { sent.push([jid, c.text ?? `[imagen] ${c.caption}`]); },
};
const from = (jid, text) => ({ key: { remoteJid: jid, fromMe: false }, message: { conversation: text } });
const J = '573001112233@s.whatsapp.net';

const say = async (jid, t) => { sent.length = 0; await handleIncoming(sock, from(jid, t)); return sent.map((s) => s[1]).join(' | '); };
const assert = (c, m) => { if (!c) { console.error('FALLÓ:', m); process.exit(1); } console.log('ok -', m); };

assert((await say('573005550000@s.whatsapp.net', 'quiero un catálogo')) === '', 'ignora números que no son de prueba');
assert((await say('120363@g.us', 'catálogo')) === '', 'ignora grupos');
assert((await say(J, 'hola cómo estás')) === '', 'ignora chats normales sin palabra clave');
assert((await say(J, 'catálogo')).includes('¿Qué camiseta buscas?'), 'saluda con la palabra clave');
let r = await say(J, 'barcelona'); assert(r.includes('1.') && r.includes('2.'), 'lista resultados');
assert(r.includes('[imagen]') && r.includes('Tallas: M, L') && r.includes('/catalogo'), 'lista con foto, tallas y enlace al catálogo');
r = await say(J, '1'); assert(r.includes('M, L'), 'pide talla con las de stock');
assert((await say(J, 'XL')).includes('no está disponible'), 'rechaza talla agotada');
r = await say(J, 'm'); assert(r.includes('lista para entregar') && r.includes('nombre'), 'acepta talla en stock');
await say(J, 'juan perez');
r = await say(J, 'Calle 10 # 20-30, Poblado'); assert(r.includes('Revisa tu pedido') && r.includes('Juan Perez') && r.includes('3001112233'), 'resumen usa el teléfono del chat');
r = await say(J, 'sí'); assert(r.includes('ord123') && r.includes('Nequi'), 'crea pedido y manda cuentas');
assert(sent.length >= 1 && calls.some((c) => c[0].includes('/api/bot/order') && c[1] === 'POST'), 'llamó a la API de pedidos');
r = await say(J, 'asesor'); assert(r.includes('persona del equipo'), 'pasa a humano');
assert((await say(J, 'catálogo')) === '', 'bot callado tras pasar a humano');
// Usuario que llega como LID (sin número visible)
const L = '99887766@lid';
assert((await say(L, 'catálogo')).includes('¿Qué camiseta buscas?'), 'reconoce al número de prueba cuando llega como LID');
assert((await say('55555555@lid', 'catálogo')) === '', 'ignora otros LID');
// Stock: primero pregunta talla, luego muestra solo lo que sirve, con paginación y texto libre
await say(L, 'chao');
await say(L, 'catálogo');
r = await say(L, 'stock'); assert(r.includes('qué *talla*') && !r.includes('[imagen]'), 'stock pregunta la talla antes de las fotos');
r = await say(L, 'xs'); assert(r.includes('no tengo talla *XS*'), 'avisa si no hay esa talla en stock');
r = await say(L, 'busco la L'); assert(r.includes('Equipo0') && r.includes('Equipo9') && !r.includes('Equipo10') && (r.match(/\[imagen\]/g) || []).length === 0 && !r.includes('escribe *más*'), 'stock en esa talla: hasta 10, sin pedir palabra clave');
r = await say(L, 'solo tienes esas?'); assert(r.includes('Equipo10') && r.includes('11.'), 'si pregunta "solo tienes esas?" muestra las siguientes');
r = await say(L, 'la segunda'); assert(r.includes('Equipo11') && r.includes('talla *L*') && r.includes('nombre'), 'entiende "la segunda" de la lista mostrada y usa la talla ya elegida');
// Muchos resultados: sin fotos, manda el catálogo filtrado
await say(L, 'chao');
await say(L, 'catálogo');
r = await say(L, 'que tienes del Real Madrid ?');
assert(!r.includes('[imagen]') && r.includes('/catalogo?q=Real%20Madrid'), 'muchos resultados: manda el catálogo filtrado, sin fotos');
assert(r.includes('no tengo nada listo para entrega inmediata'), 'sin stock de ese equipo: lo dice');
r = await say(L, 'que tienes de Equipo'); assert(r.includes('cat=instock') && r.includes('Tengo 3 de'), 'con stock: manda segundo enlace solo entrega inmediata');
assert(!r.includes('precios'), 'no promete precios');
r = await say(L, 'L'); assert(r.includes('Equipo0') && !r.includes('qué *talla*'), 'responder con la talla muestra el stock de ese equipo');
assert((await say(L, 'dame la Barcelona')).includes('[imagen]'), 'pocos resultados: manda fotos');
// Un solo resultado: pide confirmar con "sí"
await say(L, 'chao');
await say(L, 'catálogo');
r = await say(L, 'solouno'); assert(r.includes('Responde *sí*') && !r.includes('Dime cuál te gusta'), 'un solo resultado: pregunta si se la separa');
r = await say(L, 'sí'); assert(r.includes('Elegiste') && r.includes('talla'), 'con "sí" elige el único resultado');
// Carrito web con un solo producto: el bot sigue con los datos de envío
await say(L, 'chao');
r = await say(L, 'Hola! Quiero pedir estas camisetas 👇\n\n• 1x Barcelona 25/26 Local · Talla M\n  https://latbalance.vercel.app/catalogo?item=2003a253-93ca-44b2-a462-378d7d4be478\n\n¿Me confirmas disponibilidad y precio final?');
assert(r.includes('Recibí tu pedido') && r.includes('talla *M*') && r.includes('nombre'), 'carrito web con un producto: sigue con nombre y dirección');
r = await say(L, 'Maria Lopez'); r = await say(L, 'Calle 5 # 6-7 Laureles'); assert(r.includes('Revisa tu pedido') && r.includes('Barcelona'), 'y llega al resumen del pedido');
await say(L, 'chao');
// "Entrega inmediata" tras ver un equipo sin stock de ese equipo
await say(L, 'chao');
await say(L, 'catálogo');
await say(L, 'barcelona');
r = await say(L, 'pero para entrega inmediata?'); assert(r.includes('qué *talla*'), 'pide talla para entrega inmediata');
r = await say(L, 'L'); assert(r.includes('Barcelona') === false && r.includes('no tengo nada listo'), 'si no hay stock de ese equipo lo dice');
// Saludo + cortesía con "catálogo" no se busca como camiseta
await say(L, 'chao');
r = await say(L, 'Buenos días, envíame el catálogo por favor'); assert(r.includes('¿Qué camiseta buscas?'), 'saludo con cortesía y catálogo muestra la bienvenida');
// Una palabra específica sin resultados no cae en la genérica "retro"
await say(L, 'chao');
await say(L, 'catálogo');
r = await say(L, 'Me gustó la retro de Ronaldinho'); assert(r.includes('No encontré nada') && !r.includes('q=retro'), 'si no encuentra lo específico no muestra toda la categoría genérica');
// Palabras clave dentro de una frase larga
await say(L, 'chao');
await say(L, 'catálogo');
r = await say(L, 'No me gustó ninguna, que tienes del Barcelona ?'); assert(r.includes('1.') && r.includes('Barcelona'), 'encuentra el equipo dentro de una frase larga');
r = await say(L, 'quiero algo del Liverpool'); assert(r.includes('No encontré nada') && r.includes('/catalogo'), 'si no existe, manda el enlace y la opción de asesor');
await say(L, 'chao');
// Si la unidad se agota entre elegir y confirmar, lo dice claro
await say(L, 'chao');
await say(L, 'catálogo'); await say(L, 'solouno'); await say(L, 'sí'); await say(L, 'm'); await say(L, 'Pedro Gomez'); await say(L, 'Carrera 43A # 10-20 Poblado');
const okFetch = globalThis.fetch;
globalThis.fetch = async (url, o) => (String(url).includes('/api/bot/order') ? { ok: false, status: 409, json: async () => ({ error: 'Stock insuficiente' }) } : okFetch(url, o));
r = await say(L, 'sí'); assert(r.includes('se acaba de vender') && !r.includes('problema técnico'), 'si la unidad se agotó lo dice claro, sin error técnico');
globalThis.fetch = okFetch;
// Carrito web con varios productos: lo atiende una persona
await say(L, 'chao');
r = await say(L, 'Hola! Quiero pedir estas camisetas 👇\n\n• 1x Uno · Talla M\n  https://latbalance.vercel.app/catalogo?item=2003a253-93ca-44b2-a462-378d7d4be478\n\n• 1x Dos · Talla L\n  https://latbalance.vercel.app/catalogo?item=2003a253-93ca-44b2-a462-378d7d4be478');
assert(r.includes('Una persona del equipo') && sent.some((x) => String(x[0]).includes('3009998877')), 'carrito con varios: pasa a una persona y avisa al dueño');
assert((await say(L, 'catálogo')) === '', 'y el bot queda callado en ese chat');
console.log('\nTodas las pruebas pasaron');
