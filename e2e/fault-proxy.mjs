// Fault-injecting HTTP proxy for testing how the app copes with a server
// that is down, slow or broken, without touching the server.
//
//   node e2e/fault-proxy.mjs            (stays in the foreground)
//
// It listens on 127.0.0.1:<STAFF_E2E_FAULT_PORT, default 13302> and forwards
// to localhost:<STAFF_E2E_TARGET_PORT, default 3000>. Point a device at it with
//
//   adb -s <serial> reverse tcp:3000 tcp:13302
//
// and switch faults at run time (from the host):
//
//   curl "http://127.0.0.1:13302/__fault?mode=ok"                 pass everything through
//   curl "http://127.0.0.1:13302/__fault?mode=down"               drop every connection
//   curl "http://127.0.0.1:13302/__fault?mode=hang"               accept, never answer
//   curl "http://127.0.0.1:13302/__fault?mode=slow&ms=20000"      the server gets the request at once, the answer is held back 20 s
//   curl "http://127.0.0.1:13302/__fault?mode=delay&ms=20000"     the request is held back 20 s and dropped if the app gave up
//   curl "http://127.0.0.1:13302/__fault?mode=error&status=500"   answer 500 {"error":"Internal Server Error"}
//   curl "http://127.0.0.1:13302/__fault?mode=slow&ms=15000&match=/exchange"
//                                                                 only for paths containing "/exchange"
//   curl "http://127.0.0.1:13302/__fault"                         show the current fault and a request log
//
// The event stream (`GET /api/admin/stream`) stays open for minutes, so it
// has two commands of its own. They act on the streams that are open now
// and leave the fault mode alone:
//
//   curl "http://127.0.0.1:13302/__fault?streams=cut"             close every open stream, as a restarted server would
//   curl "http://127.0.0.1:13302/__fault?streams=freeze"          keep them open and pass nothing on, as a dead line would
//
// `flows.mjs fault <mode> [...]` does the same from the flow runner.

import http from 'node:http';

const PORT = Number(process.env.STAFF_E2E_FAULT_PORT || 13302);
const TARGET_PORT = Number(process.env.STAFF_E2E_TARGET_PORT || 3000);

let fault = { mode: 'ok', ms: 0, status: 500, match: '' };
const log = [];
// Answers that are still being passed on (event streams).
const openStreams = new Set();

function record(req, outcome) {
  log.push({ at: new Date().toISOString(), method: req.method, path: req.url, outcome });
  if (log.length > 200) log.shift();
}

function forward(req, res, body, holdMs = 0) {
  const upstream = http.request(
    { host: 'localhost', port: TARGET_PORT, method: req.method, path: req.url, headers: req.headers },
    (up) => {
      const answer = () => {
        if (res.destroyed) return record(req, `server answered ${up.statusCode}, app had given up`);
        res.writeHead(up.statusCode || 502, up.headers);
        up.pipe(res);
        record(req, `forwarded ${up.statusCode}${holdMs ? ` after holding ${holdMs} ms` : ''}`);
        if (String(up.headers['content-type'] || '').includes('text/event-stream')) {
          const stream = { up, res, path: req.url };
          openStreams.add(stream);
          // The app went away: the server must hear of it, or the stream
          // keeps counting against the device's limit.
          res.on('close', () => {
            openStreams.delete(stream);
            upstream.destroy();
          });
          up.on('close', () => openStreams.delete(stream));
        }
      };
      if (holdMs) {
        // Read the answer now so the server is done, hand it over later.
        const parts = [];
        up.on('data', (c) => parts.push(c));
        up.on('end', () => {
          setTimeout(() => {
            if (res.destroyed) return record(req, `server answered ${up.statusCode}, app had given up`);
            const headers = { ...up.headers };
            delete headers['transfer-encoding'];
            headers['content-length'] = String(Buffer.concat(parts).length);
            res.writeHead(up.statusCode || 502, headers);
            res.end(Buffer.concat(parts));
            record(req, `forwarded ${up.statusCode} after holding ${holdMs} ms`);
          }, holdMs);
        });
      } else {
        answer();
      }
    },
  );
  upstream.on('error', (err) => {
    record(req, `upstream error ${err.code || err.message}`);
    res.destroy();
  });
  upstream.end(body);
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');

  if (url.pathname === '/__fault') {
    if (url.searchParams.has('mode')) {
      fault = {
        mode: url.searchParams.get('mode'),
        ms: Number(url.searchParams.get('ms') || 0),
        status: Number(url.searchParams.get('status') || 500),
        match: url.searchParams.get('match') || '',
      };
      log.length = 0;
    }
    const streams = url.searchParams.get('streams');
    const affected = openStreams.size;
    if (streams === 'cut') {
      for (const s of openStreams) s.res.destroy();
    } else if (streams === 'freeze') {
      for (const s of openStreams) {
        s.up.unpipe(s.res);
        s.up.resume();
      }
    }
    if (streams) {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ streams, affected }));
      return;
    }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ fault, target: TARGET_PORT, openStreams: openStreams.size, log: log.slice(-40) }, null, 2));
    return;
  }

  const chunks = [];
  req.on('data', (c) => chunks.push(c));
  req.on('end', () => {
    const body = Buffer.concat(chunks);
    const applies = fault.mode !== 'ok' && (!fault.match || req.url.includes(fault.match));
    if (!applies) return forward(req, res, body);

    if (fault.mode === 'down') {
      record(req, 'dropped');
      req.socket.destroy();
    } else if (fault.mode === 'hang') {
      record(req, 'hanging');
      // Keep the socket open and say nothing.
    } else if (fault.mode === 'slow') {
      forward(req, res, body, fault.ms);
    } else if (fault.mode === 'delay') {
      record(req, `delayed ${fault.ms} ms`);
      setTimeout(() => {
        if (!res.destroyed) forward(req, res, body);
      }, fault.ms);
    } else if (fault.mode === 'error') {
      record(req, `answered ${fault.status}`);
      res.writeHead(fault.status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: fault.status >= 500 ? 'Internal Server Error' : 'Bad Request' }));
    } else {
      forward(req, res, body);
    }
  });
});

server.on('error', (err) => {
  console.error(`fault-proxy: ${err.message}`);
  process.exit(err.code === 'EADDRINUSE' ? 0 : 1);
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`fault-proxy: 127.0.0.1:${PORT} -> [::1]:${TARGET_PORT}, fault "${fault.mode}"`);
});
