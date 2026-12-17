// Local stand-in for the deployed Apps Script web app: serves the built bundle over HTTP so the site can be
// developed offline against the Firebase emulators.   npm run emulators   +   npm run dev:api   +   npm run dev
import http from 'node:http';
import { createGasContext } from './runtime.mjs';

const port = Number(process.env.PORT || 8787);
const { ctx } = createGasContext();
http
  .createServer((req, res) => {
    const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'POST, GET, OPTIONS' };
    if (req.method === 'OPTIONS') return res.writeHead(204, cors).end();
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      try {
        const out = req.method === 'POST' ? ctx.doPost({ postData: { contents: body } }) : ctx.doGet({});
        res.writeHead(200, { ...cors, 'Content-Type': 'application/json' }).end(out.getContent());
      } catch (e) {
        res.writeHead(500, cors).end(JSON.stringify({ success: false, error: 'server', message: String(e) }));
      }
    });
  })
  .listen(port, '127.0.0.1', () => console.log(`slid dev API (Apps Script bundle) on http://127.0.0.1:${port}`));
