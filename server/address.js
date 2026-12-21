// Works out the address a phone should use, and draws it as a QR code.
import dns from 'node:dns/promises';
import os from 'node:os';
import QRCode from 'qrcode';

function networkAddresses() {
  return Object.entries(os.networkInterfaces())
    // Skip virtual networks such as VPNs and Docker.
    .filter(([name]) => /^(en|eth|wl)/.test(name))
    .flatMap(([, list]) => list.filter((entry) => entry.family === 'IPv4' && !entry.internal && !entry.address.startsWith('169.254.')))
    .map((entry) => entry.address);
}

/** Returns null while there is no network. Checking the name can take seconds, so it is optional. */
export async function findRemote(port, code, { checkName }) {
  const addresses = networkAddresses();
  if (!addresses.length) return null;

  // Prefer a name like kitchen.local: it keeps working when the router hands out a new number.
  const name = `${os.hostname().split('.')[0].toLowerCase()}.local`;
  let host = addresses[0];
  if (checkName) {
    // If the name doesn't work on this network, stay with the number.
    const found = await dns.lookup(name, { all: true, family: 4 }).catch(() => []);
    if (found.some((entry) => addresses.includes(entry.address))) host = name;
  }

  const url = `http://${host}:${port}/remote?code=${code}`;
  return {
    address: `${addresses[0]}:${port}`,
    qr: await QRCode.toString(url, { type: 'svg', margin: 2, errorCorrectionLevel: 'M' }),
  };
}
