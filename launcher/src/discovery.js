// Trouve le serveur de la LAN en envoyant un broadcast UDP sur le réseau local
const dgram = require('dgram');
const os = require('os');

function broadcastAddresses() {
  const out = new Set(['255.255.255.255', '127.0.0.1']);
  for (const list of Object.values(os.networkInterfaces())) {
    for (const i of list || []) {
      if (i.family !== 'IPv4' || i.internal) continue;
      const ip = i.address.split('.').map(Number);
      const mask = i.netmask.split('.').map(Number);
      out.add(ip.map((b, k) => (b & mask[k]) | (~mask[k] & 255)).join('.'));
    }
  }
  return [...out];
}

function discoverServer(port = 41234, timeout = 2000) {
  return new Promise((resolve) => {
    const sock = dgram.createSocket('udp4');
    const found = [];
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      try { sock.close(); } catch {}
      // On préfère une adresse LAN à 127.0.0.1 (cas où le serveur tourne sur ce PC)
      found.sort((a, b) => a.url.includes('127.0.0.1') - b.url.includes('127.0.0.1'));
      resolve(found[0] || null);
    };
    sock.on('message', (msg, rinfo) => {
      try {
        const d = JSON.parse(msg.toString());
        if (d.type === 'LANLAUNCHER_HERE') found.push({ name: d.name, url: `http://${rinfo.address}:${d.port}` });
      } catch {}
    });
    sock.on('error', finish);
    sock.bind(() => {
      sock.setBroadcast(true);
      const msg = Buffer.from('LANLAUNCHER_DISCOVER');
      for (const addr of broadcastAddresses()) sock.send(msg, port, addr, () => {});
    });
    setTimeout(finish, timeout);
  });
}

module.exports = { discoverServer };
