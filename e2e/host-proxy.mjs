// IPv4 -> IPv6 loopback bridge for the web dev server.
//
// `next dev` binds to `localhost`, which on this Windows machine is [::1]
// only. `adb reverse` (and the emulator's 10.0.2.2) connect to 127.0.0.1, so
// the emulator cannot reach the dev server directly. This forwards
// 127.0.0.1:13000 to [::1]:3000; `flows.mjs prepare` then maps the device's
// localhost:3000 to host port 13000.
//
//   node e2e/host-proxy.mjs            (stays in the foreground)
//
// `prepare` starts it in the background when it is needed and not running.

import net from 'node:net';

const PROXY_PORT = Number(process.env.STAFF_E2E_PROXY_PORT || 13000);
const TARGET_PORT = 3000;

const server = net.createServer((client) => {
  const upstream = net.connect({ host: '::1', port: TARGET_PORT });
  const close = () => {
    client.destroy();
    upstream.destroy();
  };
  client.on('error', close);
  upstream.on('error', close);
  client.pipe(upstream);
  upstream.pipe(client);
});

server.on('error', (err) => {
  // EADDRINUSE: another copy is already running, which is fine.
  console.error(`host-proxy: ${err.message}`);
  process.exit(err.code === 'EADDRINUSE' ? 0 : 1);
});

server.listen(PROXY_PORT, '127.0.0.1', () => {
  console.log(`host-proxy: 127.0.0.1:${PROXY_PORT} -> [::1]:${TARGET_PORT}`);
});
