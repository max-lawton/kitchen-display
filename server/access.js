// Decides who may connect. The display page only opens on this computer. Phones may only use the
// remote, and only with the access code inside the QR code on the display.
import { createHash, randomInt, timingSafeEqual } from 'node:crypto';
import fs from 'node:fs';

const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no 0/O or 1/I/L, which look alike
const LENGTH = 8;
const TRIES_PER_MINUTE = 10;

const clean = (code) => String(code ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const hash = (text) => createHash('sha256').update(text).digest();

export function openAccess(file) {
  let code = '';
  try {
    code = clean(fs.readFileSync(file, 'utf8'));
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
  }
  if (code.length < LENGTH) {
    code = Array.from({ length: LENGTH }, () => LETTERS[randomInt(LETTERS.length)]).join('');
    fs.writeFileSync(file, `${code}\n`, { mode: 0o600 });
  }
  const expected = hash(code);

  const misses = new Map(); // address -> { count, until }
  setInterval(() => misses.clear(), 60 * 60_000).unref();

  function requireCode(req, res, next) {
    const from = req.socket.remoteAddress;
    const missed = misses.get(from);
    if (missed && missed.count >= TRIES_PER_MINUTE && missed.until > Date.now()) {
      return res.status(429).json({ error: 'Too many wrong codes. Wait a minute and try again.' });
    }
    // Buttons send the code as a header. The live connection can't, so it uses the address.
    const given = clean(req.get('x-remote-code') ?? req.query.code);
    if (timingSafeEqual(hash(given), expected)) {
      misses.delete(from);
      return next();
    }
    if (given) {
      const count = missed && missed.until > Date.now() ? missed.count + 1 : 1;
      misses.set(from, { count, until: Date.now() + 60_000 });
    }
    return res.status(401).json({ error: "That code doesn't work. Scan the QR code on the display again." });
  }

  return { code, requireCode };
}

/** Lets a request through only if it comes from this computer's own browser. */
export function onlyThisComputer(req, res, next) {
  const address = req.socket.remoteAddress ?? '';
  const isLoopback = address === '::1' || /^(::ffff:)?127\./.test(address);
  // The name check stops a web page elsewhere from posing as this computer.
  const isLocalName = ['localhost', '127.0.0.1', '[::1]'].includes(req.hostname);
  if (isLoopback && isLocalName) return next();
  return res.status(403).type('text').send('The display only opens on the computer it runs on. To control it, scan its QR code.');
}
