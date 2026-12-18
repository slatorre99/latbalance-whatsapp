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
const many = Array.from({ length: 6 }, (_, i) => ({ id: 'm' + i, name: `Barcelona Extra${i}`, images: ['https://photo.yupoo.com/x/e.jpg'], sizes: ['M'], inStock: false, sizesInStock: [], basePrice: 0 }));
globalThis.fetch = async (url, opts) => {
  calls.push([String(url), opts?.method ?? 'GET']);
  if (String(url).includes('category=instock')) {
    const u = new URL(url); const lim = +u.searchParams.get('limit'), off = +u.searchParams.get('offset');
    return { ok: true, json: async () => ({ items: stock.slice(off, off + lim), hasMore: off + lim < stock.length }) };
  }
  if (String(url).includes('/api/catalog')) return { ok: true, json: async () => ({ items: /barcelona/i.test(decodeURIComponent(String(url))) ? (new URL(url).searchParams.get('limit') === '10' ? [...items, ...many] : items) : [] }) };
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
// Más de 5 resultados: 5 con foto + resto en texto; la foto llega al elegir
await say(L, 'chao');
await say(L, 'catálogo');
r = await say(L, 'barcelona');
assert((r.match(/\[imagen\]/g) || []).length === 4 && !r.includes('Extra1 —') && r.includes('Extra3') && r.includes('Si eliges una, te mando su foto'), '5 con foto y el resto en lista de texto');
r = await say(L, '8'); assert(r.includes('[imagen]') && r.includes('Extra5'), 'al elegir una de la lista de texto manda su foto');
// Palabras clave dentro de una frase larga
await say(L, 'chao');
await say(L, 'catálogo');
r = await say(L, 'No me gustó ninguna, que tienes del Barcelona ?'); assert(r.includes('1.') && r.includes('Barcelona'), 'encuentra el equipo dentro de una frase larga');
r = await say(L, 'quiero algo del Liverpool'); assert(r.includes('No encontré nada') && r.includes('/catalogo'), 'si no existe, manda el enlace y la opción de asesor');
await say(L, 'chao');
console.log('\nTodas las pruebas pasaron');
