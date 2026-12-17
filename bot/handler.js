import { config, withCountry } from './config.js';
import { msg } from './messages.js';
import { newState, step } from './steps.js';
import { searchCatalog, createOrder } from './api.js';

const TRIGGER = /cat[aá]logo|comprar|camiseta|stock|precio/i;
const HUMAN = /\b(asesor|humano|persona|ayuda)\b/i;
const CANCEL = /^(cancelar|salir|chao)\b/i;

const sessions = new Map(); // jid -> { state, ts }
const muted = new Map();    // jid -> hasta cuándo no se responde
const queues = new Map();   // jid -> promesa, para procesar en orden

function phoneOf(key) {
  for (const jid of [key.remoteJid, key.remoteJidAlt]) {
    if (jid?.endsWith('@s.whatsapp.net')) return withCountry(jid.split('@')[0].replace(/\D/g, ''));
  }
  return null;
}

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
  const phone = phoneOf(key);
  if (!text) return;
  if (config.testNumbers.length && !config.testNumbers.includes(phone)) return;
  if ((muted.get(jid) ?? 0) > Date.now()) return;

  const io = buildIo(sock, jid);
  let session = sessions.get(jid);
  if (session && Date.now() - session.ts > config.sessionMs) { sessions.delete(jid); session = null; }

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
    if (!TRIGGER.test(text)) return; // no se mete en chats normales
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
  if (!config.enabled || !jid || key.fromMe) return Promise.resolve();
  if (jid.endsWith('@g.us') || jid.endsWith('@broadcast') || jid.endsWith('@newsletter')) return Promise.resolve();
  const prev = queues.get(jid) ?? Promise.resolve();
  const next = prev.then(() => processMessage(sock, m)).catch((e) => console.error('bot queue error:', e.message));
  queues.set(jid, next);
  return next;
}
