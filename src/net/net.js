// Salles en ligne : PeerJS (WebRTC) ou BroadcastChannel entre onglets (?net=tabs).
// Online play without a game server.
// - PeerJS (WebRTC, free public signalling server) between devices on the internet.
// - BroadcastChannel between tabs of the same browser (handy for testing: add ?net=tabs to the URL).
// The host relays every message, so each client only keeps one connection.

const PREFIX = 'tana-rush-';
export const makeCode = () => Array.from({ length: 5 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 32)]).join('');
const useTabs = () => new URLSearchParams(location.search).get('net') === 'tabs';

/* ---------- BroadcastChannel transport ---------- */
function tabsHost(code, handlers) {
  const ch = new BroadcastChannel(PREFIX + code), peers = new Set();
  ch.onmessage = (e) => {
    const m = e.data;
    if (m.to && m.to !== 'host') return;
    if (m.kind === 'open') { peers.add(m.from); ch.postMessage({ kind: 'welcome', to: m.from }); handlers.join(m.from); }
    else if (m.kind === 'close') { peers.delete(m.from); handlers.leave(m.from); }
    else if (m.kind === 'data') handlers.msg(m.from, m.data);
  };
  return Promise.resolve({
    id: 'host',
    send: (to, data) => ch.postMessage({ kind: 'data', from: 'host', to, data }),
    broadcast: (data) => { for (const p of peers) ch.postMessage({ kind: 'data', from: 'host', to: p, data }); },
    close: () => { ch.close(); },
  });
}
function tabsJoin(code, handlers) {
  const ch = new BroadcastChannel(PREFIX + code), id = 'p' + Math.random().toString(36).slice(2, 8);
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('Salle introuvable')), 4000);
    ch.onmessage = (e) => {
      const m = e.data;
      if (m.to !== id) return;
      if (m.kind === 'welcome') { clearTimeout(t); resolve({ id, send: (data) => ch.postMessage({ kind: 'data', from: id, to: 'host', data }), close: () => { ch.postMessage({ kind: 'close', from: id, to: 'host' }); ch.close(); } }); }
      else if (m.kind === 'data') handlers.msg(m.data);
    };
    addEventListener('beforeunload', () => ch.postMessage({ kind: 'close', from: id, to: 'host' }));
    ch.postMessage({ kind: 'open', from: id, to: 'host' });
  });
}

/* ---------- PeerJS transport ---------- */
async function needPeer() {
  try { return (await import('peerjs')).Peer; } catch (e) { throw new Error('PeerJS ne s’est pas chargé (connexion internet requise).'); }
}
async function peerHost(code, handlers) {
  const Peer = await needPeer();
  return new Promise((resolve, reject) => {
    const peer = new Peer(PREFIX + code, { debug: 1 });
    const conns = new Map();
    peer.on('open', () => resolve({
      id: 'host',
      send: (to, data) => { const c = conns.get(to); if (c && c.open) c.send(data); },
      broadcast: (data) => { for (const c of conns.values()) if (c.open) c.send(data); },
      close: () => peer.destroy(),
    }));
    peer.on('connection', (c) => {
      c.on('open', () => { conns.set(c.peer, c); handlers.join(c.peer); });
      c.on('data', (d) => handlers.msg(c.peer, d));
      c.on('close', () => { conns.delete(c.peer); handlers.leave(c.peer); });
    });
    peer.on('error', (e) => reject(new Error(e.type === 'unavailable-id' ? 'Ce code de salle est déjà pris, réessayez.' : 'Connexion impossible (' + e.type + ').')));
  });
}
async function peerJoin(code, handlers) {
  const Peer = await needPeer();
  return new Promise((resolve, reject) => {
    const peer = new Peer({ debug: 1 });
    const t = setTimeout(() => { peer.destroy(); reject(new Error('Salle introuvable ou réseau bloqué.')); }, 12000);
    peer.on('open', (myId) => {
      const c = peer.connect(PREFIX + code, { reliable: true, serialization: 'json' });
      c.on('open', () => { clearTimeout(t); resolve({ id: myId, send: (data) => c.open && c.send(data), close: () => peer.destroy() }); });
      c.on('data', (d) => handlers.msg(d));
      c.on('close', () => handlers.closed && handlers.closed());
    });
    peer.on('error', (e) => { clearTimeout(t); reject(new Error(e.type === 'peer-unavailable' ? 'Aucune salle avec ce code.' : 'Connexion impossible (' + e.type + ').')); });
  });
}

export const hostRoom = (code, handlers) => (useTabs() ? tabsHost : peerHost)(code, handlers);
export const joinRoom = (code, handlers) => (useTabs() ? tabsJoin : peerJoin)(code, handlers);
