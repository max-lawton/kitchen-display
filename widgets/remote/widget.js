import { el } from '/js/dom.js';

/** The QR code with its address. The display also uses this for the full-screen version. */
export function remoteCard(remote) {
  if (!remote) return el('p', 'message', 'Connect this display to Wi-Fi to control it from your phone.');
  const qr = el('div', 'remote-qr');
  qr.innerHTML = remote.qr; // drawn by our own server
  return el('div', 'remote',
    qr,
    el('div', 'remote-words',
      el('p', 'remote-title', 'Scan to control'),
      el('p', '', remote.address),
    ),
  );
}

export default {
  render(body, { remote }) {
    body.replaceChildren(remoteCard(remote));
  },
};
