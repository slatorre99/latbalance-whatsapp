import { config, withCountry } from './config.js';
import { msg } from './messages.js';
import { newState, step } from './steps.js';
import { searchCatalog, createOrder, getItem } from './api.js';
import { WEB_CART, handleWebCart } from './cart.js';

const TRIGGER = /cat[aá]logo|comprar|camiseta|stock|precio/i;
const HUMAN = /\b(asesor|humano|persona|ayuda)\b/i;
const CANCEL = /^(cancelar|salir|chao)\b/i;

const sessions = new Map(); // jid -> { state, ts }
const muted = new Map();    // jid -> hasta cuándo no se responde
const queues = new Map();   // jid -> promesa, para procesar en orden

async function phoneOf(sock, key) {
  for (const jid of [key.remoteJid, key.remoteJidAlt]) {
    if (jid?.endsWith('@s.whatsapp.net')) return withCountry(jid.split('@')[0].split(':')[0].replace(/\D/g, ''));
  }
  // WhatsApp ahora identifica a muchos usuarios con un LID; lo traducimos a número.
  try {
    const pn = await sock.signalRepository?.lidMapping?.getPNForLID?.(key.remoteJid);
    if (pn?.endsWith('@s.whatsapp.net')) return withCountry(pn.split('@')[0].split(':')[0].replace(/\D/g, ''));
  } catch { /* sin mapeo */ }
  return null;
}

const userOf = (jid) => String(jid).split('@')[0].split(':')[0];
const lidToPn = new Map(); // usuario LID -> número de prueba

// WhatsApp identifica a muchos usuarios por LID. Averiguamos el LID de cada número de prueba.
async function loadTestLids(sock) {
  if (!config.testNumbers.length || lidToPn.size >= config.testNumbers.length) return;
  for (const n of config.testNumbers) {
    try {
      const lid = await sock.signalRepository?.lidMapping?.getLIDForPN?.(`${n}@s.whatsapp.net`);
      if (lid) lidToPn.set(userOf(lid), n);
    } catch (e) { console.log(`bot: no pude resolver LID de ...${n.slice(-4)}: ${e.message}`); }
  }
}

const kind = (jid) => String(jid).split('@')[1] ?? '?';

function textOf(m) {
  return m.message?.conversation ?? m.message?.extendedTextMessage?.text ?? '';
}

function buildIo(sock, jid) {
  const send = async (content) => {
    await sock.sendPresenceUpdate('composing', jid).catch(() => {});
    await new Promise((r) => setTimeout(r, 500));
    await sock.sendMessage(jid, content);
  };
  return {
    reply: (text) => send({ text }),
    image: (url, caption) => send({ image: { url }, caption }),
    searchCatalog,
    createOrder,
    notifyOwner: async (text) => {
      if (config.ownerPhone) await sock.sendMessage(`${config.ownerPhone}@s.whatsapp.net`, { text });
    },
  };
}

async function processMessage(sock, m) {
  const key = m.key;
  const jid = key.remoteJid;
  const text = textOf(m).trim();
  if (!text) { console.log(`bot: ignorado (sin texto, tipo ${kind(jid)})`); return; }
  if (config.testNumbers.length) await loadTestLids(sock);
  const phone = (await phoneOf(sock, key)) ?? lidToPn.get(userOf(jid)) ?? null;
  if (config.testNumbers.length && !config.testNumbers.includes(phone)) {
    console.log(`bot: ignorado (no es de BOT_TEST_NUMBERS; tipo ${kind(jid)}, llega ${phone ? '...' + phone.slice(-4) : 'NO resuelto'}, esperados ${config.testNumbers.map((n) => '...' + n.slice(-4)).join(',')})`);
    return;
  }
  if ((muted.get(jid) ?? 0) > Date.now()) { console.log('bot: ignorado (chat en modo asesor)'); return; }

  const io = buildIo(sock, jid);
  console.log(`bot: atendiendo ...${(phone ?? '????').slice(-4)} (${sessions.get(jid)?.state.step ?? 'nuevo'})`);
  let session = sessions.get(jid);
  if (session && Date.now() - session.ts > config.sessionMs) { sessions.delete(jid); session = null; }

  if (WEB_CART.test(text)) {
    sessions.delete(jid);
    const state = await handleWebCart(text, phone, io, { getItem }).catch((e) => { console.error('bot cart error:', e.message); return null; });
    if (state) sessions.set(jid, { state, ts: Date.now() });
    else muted.set(jid, Date.now() + config.handoffMs);
    return;
  }
  if (HUMAN.test(text)) {
    muted.set(jid, Date.now() + config.handoffMs);
    sessions.delete(jid);
    await io.reply(msg.handoff);
    return io.notifyOwner(msg.ownerHandoff(phone));
  }
  if (CANCEL.test(text) && session) {
    sessions.delete(jid);
    return io.reply(msg.cancelled);
  }
  if (!session) {
    if (!TRIGGER.test(text)) { console.log('bot: ignorado (sin palabra clave)'); return; } // no se mete en chats normales
    session = { state: newState(phone ? phone.slice(-10) : null), ts: Date.now() };
    sessions.set(jid, session);
    if (!/stock/i.test(text) && text.replace(/cat[aá]logo|comprar|camisetas?|precio/gi, '').trim().length < 3) {
      return io.reply(msg.welcome);
    }
  }
  session.ts = Date.now();

  try {
    await step(session.state, text, io);
    if (session.state.step === 'done') sessions.delete(jid);
  } catch (e) {
    console.error('bot error:', e.message);
    sessions.delete(jid);
    muted.set(jid, Date.now() + config.handoffMs);
    await io.reply(msg.error).catch(() => {});
    await io.notifyOwner(msg.ownerHandoff(phone)).catch(() => {});
  }
}

export function handleIncoming(sock, m) {
  const key = m.key;
  const jid = key?.remoteJid;
  if (!config.enabled && jid && !key.fromMe) console.log('bot: apagado (BOT_ENABLED no es true)');
  if (!config.enabled || !jid || key.fromMe) return Promise.resolve();
  if (jid.endsWith('@g.us') || jid.endsWith('@broadcast') || jid.endsWith('@newsletter')) return Promise.resolve();
  const prev = queues.get(jid) ?? Promise.resolve();
  const next = prev.then(() => processMessage(sock, m)).catch((e) => console.error('bot queue error:', e.message));
  queues.set(jid, next);
  return next;
}
