// Local-only secret entry. Nothing is logged, committed or sent to a provider here.
import {createServer} from 'node:http';
import {randomBytes} from 'node:crypto';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
const backend=resolve(process.argv[2] || '../admin-backend-work');
const token=randomBytes(24).toString('hex');
const html=`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Connect ANRAF Admin</title><style>body{font:16px/1.6 system-ui;background:#f5f2ea;color:#222;max-width:680px;margin:50px auto;padding:20px}main{background:white;padding:32px;border-radius:12px}label{display:block;margin:24px 0 8px;font-weight:600}input{box-sizing:border-box;width:100%;padding:12px;border:1px solid #ccc;border-radius:6px}button{margin-top:24px;background:#222;color:white;padding:12px 24px;border:0;border-radius:6px;cursor:pointer}small{color:#555}a{color:#805e26}</style><main><h1>Connect your admin dashboard</h1><p>This page runs only on your computer. Keys are saved privately for the existing Cloudflare backend. They will not appear in chat or GitHub.</p><form method="post" action="/${token}"><label for="resend">Resend admin API key</label><p>In <a href="https://resend.com/api-keys" target="_blank" rel="noopener noreferrer">Resend API Keys</a>, create a separate key named <b>ANRAF Admin</b> with <b>Full access</b>. It needs permission to read sent emails and manage the order webhook. Do not delete or replace your checkout key.</p><input id="resend" name="RESEND_ADMIN_API_KEY" type="password" autocomplete="off" placeholder="re_…" required><label for="analytics">Cloudflare analytics API token (optional)</label><p>In <a href="https://dash.cloudflare.com/profile/api-tokens" target="_blank" rel="noopener noreferrer">Cloudflare API Tokens</a>, create a custom token with <b>Zone → Analytics → Read</b>, restricted to the <b>anraaf.com</b> zone. Paste the resulting token here for visitor numbers.</p><input id="analytics" name="CLOUDFLARE_ANALYTICS_TOKEN" type="password" autocomplete="off"><p><small>Leave analytics blank to connect orders first. Cloudflare sign-in alone does not provide a permanent analytics token.</small></p><button type="submit">Save privately</button></form></main></html>`;
const server=createServer(async(req,res)=>{
  const headers={'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'"};
  if(req.url!==`/${token}`){res.writeHead(404,headers).end('Not found');return;}
  if(req.method==='GET'){res.writeHead(200,headers).end(html);return;}
  if(req.method!=='POST' || req.headers.origin!==`http://127.0.0.1:${server.address().port}`){res.writeHead(403,headers).end('Request rejected');return;}
  let raw='';for await(const chunk of req){raw+=chunk;if(raw.length>4096){res.writeHead(413,headers).end('Too large');return;}}
  const fields=new URLSearchParams(raw);const resend=(fields.get('RESEND_ADMIN_API_KEY')||'').trim();const analytics=(fields.get('CLOUDFLARE_ANALYTICS_TOKEN')||'').trim();
  if(!/^re_[A-Za-z0-9_-]+$/.test(resend) || resend.length<15){res.writeHead(400,headers).end('That does not look like a Resend key. Go back and check the value.');return;}
  const secrets={RESEND_ADMIN_API_KEY:resend,...(analytics?{CLOUDFLARE_ANALYTICS_TOKEN:analytics}:{})};
  await mkdir(`${backend}/.wrangler`,{recursive:true});
  await writeFile(`${backend}/.wrangler/provider-secrets.json`,JSON.stringify(secrets));
  console.log(JSON.stringify({saved:true,resend:true,analytics:!!analytics}));
  res.writeHead(200,headers).end('<!doctype html><html><meta charset="utf-8"><title>Saved</title><h1>Saved privately</h1><p>Return to the chat and say “saved”. The connection can now be completed.</p></html>');
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
console.log(`http://127.0.0.1:${server.address().port}/${token}`);
