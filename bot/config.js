const digits = (v) => String(v ?? '').replace(/\D/g, '');
const list = (v) => String(v ?? '').split(',').map(digits).filter(Boolean).map(withCountry);

export function withCountry(n) {
  return n.length === 10 ? `57${n}` : n;
}

// El bot arranca APAGADO. Se enciende con BOT_ENABLED=true.
// Si BOT_TEST_NUMBERS tiene números, el bot SOLO responde a esos (modo piloto).
export const config = {
  enabled: process.env.BOT_ENABLED === 'true',
  testNumbers: list(process.env.BOT_TEST_NUMBERS),
  ownerPhone: withCountry(digits(process.env.BOT_OWNER_PHONE)),
  appUrl: (process.env.APP_URL ?? 'https://latbalance.vercel.app').replace(/\/$/, ''),
  apiKey: process.env.API_KEY,
  paymentText: process.env.BOT_PAYMENT_TEXT ?? '',
  sessionMs: 30 * 60 * 1000,
  handoffMs: 12 * 60 * 60 * 1000,
};
