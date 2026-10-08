// IPv4 -> IPv6 loopback bridge for the web server.
//
// `next dev` and `next start` bind to `localhost`, which on this Windows
// machine is [::1] only. `adb reverse` (and the emulator's 10.0.2.2) connect
// to 127.0.0.1, so the emulator cannot reach the server directly. This
// forwards 127.0.0.1:<proxy port> to [::1]:<target port>; `flows.mjs prepare`
// then maps the device's localhost:3000 to the proxy port.
//
//   node e2e/host-proxy.mjs            (stays in the foreground)
//
// Environment:
//   STAFF_E2E_PROXY_PORT    port to listen on, default 13000
//   STAFF_E2E_TARGET_PORT   port of the web server on [::1], default 3000
//
// `prepare` starts it in the background when it is needed and not running.

import net from 'node:net';

const PROXY_PORT = Number(process.env.STAFF_E2E_PROXY_PORT || 13000);
const TARGET_PORT = Number(process.env.STAFF_E2E_TARGET_PORT || 3000);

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
