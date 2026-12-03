import { createServer } from 'node:http';

// El túnel de prueba publica únicamente el receptor de notificaciones.
const ruta = '/api/pagos/flow/mercadopago/notificacion';
createServer(async (req, res) => {
  res.once('finish', () => {
    if (req.method === 'POST') console.info('Webhook de prueba', res.statusCode, {
      idEnUrl: new URL(req.url, 'http://localhost').searchParams.has('data.id'),
      firma: Boolean(req.headers['x-signature']),
      identificador: Boolean(req.headers['x-request-id']),
    });
  });
  try {
    const url = new URL(req.url, 'http://localhost');
    if (req.method !== 'POST' || url.pathname !== ruta) return res.writeHead(404).end();
    if (!req.headers['x-signature'] || !req.headers['x-request-id']) return res.writeHead(401).end();
    const partes = [];
    let bytes = 0;
    for await (const parte of req) {
      bytes += parte.length;
      if (bytes > 32768) return res.writeHead(413).end();
      partes.push(parte);
    }
    const destino = await fetch('http://127.0.0.1:55692' + ruta + url.search, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-signature': req.headers['x-signature'],
        'x-request-id': req.headers['x-request-id'],
      },
      body: Buffer.concat(partes),
      signal: AbortSignal.timeout(15000),
    });
    await destino.body?.cancel();
    res.writeHead(destino.status).end();
  } catch {
    res.writeHead(502).end();
  }
}).listen(55693, '127.0.0.1');
