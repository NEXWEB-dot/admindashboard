import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {exportJWK, generateKeyPair, SignJWT} from 'jose';
import {Webhook} from 'svix';
import worker from '../server/index.js';
import {onRequest as pagesAdminHandler} from '../functions/api/admin/[[path]].js';
import {onRequest as pagesWebhookHandler} from '../functions/api/webhooks/resend.js';
import {parseOrderEmail,saveOrder} from '../server/orders.js';
import {analytics} from '../server/analytics.js';

const id='aabbccdd-1234-4234-9234-123456789abc';
const emailId='11223344-1234-4234-9234-123456789abc';
const email={id:emailId,to:['owner@example.com'],subject:'[COD] ANRAF Order #AABBCCDD — PKR 2,500',created_at:'2026-10-09 12:00:00.000000+00',html:`
<h2>ANRAF Studio — New Order Received</h2>
<p>Order Reference: <strong>#AABBCCDD</strong> (${id})</p>
<div><p><strong>Customer:</strong> Buyer &amp; Family</p><p><strong>Email:</strong> <a href="mailto:buyer@example.com">buyer@example.com</a></p>
<p><strong>WhatsApp / Mobile:</strong> <a>+923001234567</a></p>
<p><strong>Delivery Address:</strong> 1 Test Road</p><p><strong>Notes:</strong> &lt;img src=x onerror=alert(1)&gt;</p></div>
<table><thead><tr><th>Product</th><th>Size</th><th>Qty</th><th>Amount</th></tr></thead><tbody>
<tr><td><strong>Lawn &amp; cotton</strong></td><td>Medium</td><td>2</td><td>PKR 2,500</td></tr></tbody></table>
<div><span>Total Payable</span><span>PKR 2,500</span></div>`};

function database() {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(new URL('../migrations/0001_orders.sql',import.meta.url),'utf8'));
  db.exec(readFileSync(new URL('../migrations/0002_integrations.sql',import.meta.url),'utf8'));
  db.exec(readFileSync(new URL('../migrations/0003_delivery_fee.sql',import.meta.url),'utf8'));
  return {
    raw:db,
    prepare(sql) {
      const statement=db.prepare(sql);let args=[];
      return {bind(...values){args=values;return this;},async first(){return statement.get(...args) || null;},async run(){const r=statement.run(...args);return {meta:{changes:Number(r.changes)}};},async all(){return {results:statement.all(...args)};}};
    },
    async batch(statements){return Promise.all(statements.map(s=>s.all()));},
  };
}
function env(extra = {}) {
  return {
    DB:database(),
    ADMIN_ORIGIN:'https://nexweb-dot.github.io',
    RESEND_API_KEY:'test-only',
    ADMIN_NOTIFY_EMAIL:'owner@example.com',
    RESEND_WEBHOOK_SECRET:'whsec_'+Buffer.from('test-webhook-secret-32-characters').toString('base64'),
    ...extra,
  };
}
async function request(e,path,{method='GET',body,headers={},base='http://127.0.0.1:8787'}={}) {
  return worker.fetch(new Request(base+path,{method,headers:{Origin:e.ADMIN_ORIGIN,...(body?{'Content-Type':'application/json'}:{}),...headers},...(body ? {body:JSON.stringify(body)} : {})}),e);
}

test('parses current email template with sizes, entities, amount and full order reference',()=>{
  const order=parseOrderEmail(email,'owner@example.com');
  assert.equal(order.id,id);assert.equal(order.total_cents,250000);assert.equal(order.customer_name,'Buyer & Family');
  assert.equal(order.created_at,'2026-10-09T12:00:00.000Z');
  assert.equal(JSON.parse(order.items_json)[0].price_at_purchase,1250);
  assert.equal(JSON.parse(order.items_json)[0].size,'Medium');
  assert.equal(order.notes,'<img src=x onerror=alert(1)>');
  assert.equal(parseOrderEmail({...email,subject:'Your ANRAF Studio Order Confirmation #AABBCCDD'},'owner@example.com'),null);
  assert.equal(parseOrderEmail(email,'other@example.com'),null);
});
test('rejects incomplete emails and mismatched totals',()=>{
  assert.throws(()=>parseOrderEmail({...email,html:email.html.replace('<span>PKR 2,500','<span>PKR 2,600')},'owner@example.com'));
  assert.throws(()=>parseOrderEmail({...email,html:email.html.replace('+923001234567','bad')},'owner@example.com'));
  assert.throws(()=>parseOrderEmail({...email,html:''},'owner@example.com'));
});
test('imports the delivery-fee email format while retaining item prices',()=>{
  const revised={...email,subject:'[COD] ANRAF Order #AABBCCDD — PKR 2,760',html:email.html.replace('</tbody>', '<tr><td colspan="3">Subtotal</td><td>PKR 2,500</td></tr><tr><td colspan="3">Delivery Fee</td><td>PKR 260</td></tr></tbody>').replace('<span>PKR 2,500</span>', '<span>PKR 2,760</span>')};
  const order=parseOrderEmail(revised,'owner@example.com');
  assert.equal(order.delivery_cents,26000);assert.equal(order.total_cents,276000);
  assert.equal(JSON.parse(order.items_json)[0].price_at_purchase,1250);
  assert.throws(()=>parseOrderEmail({...revised,html:revised.html.replace('PKR 260</td>','PKR 270</td>')},'owner@example.com'));
  const intl=parseOrderEmail({...email,html:email.html.replace('+923001234567','+447911123456')},'owner@example.com');
  assert.equal(intl.customer_phone,'+447911123456');
});
test('remote routes require Cloudflare Access and untrusted origins are rejected',async()=>{
  const e=env();
  assert.equal((await request(e,'/api/admin/orders',{base:'https://api.example.com'})).status,503);
  assert.equal((await request(e,'/api/admin/orders',{headers:{Origin:'https://attacker.example'}})).status,403);
  const preflight=await request(e,'/api/admin/orders',{method:'OPTIONS',headers:{Origin:'http://localhost:8080'}});
  assert.equal(preflight.status,204);
  assert.equal(preflight.headers.get('Access-Control-Allow-Origin'),'http://localhost:8080');
  assert.equal(preflight.headers.get('Access-Control-Allow-Credentials'),'true');
  const local=await request(e,'/api/admin/orders');
  assert.equal(local.status,200);
  assert.equal(local.headers.get('Cache-Control'),'no-store');
  e.DB.raw.close();
});
test('Cloudflare Access JWT protects remote API without passwords',async()=>{
  const teamDomain='anraaf-test.cloudflareaccess.com', audience='test-aud-tag';
  const {publicKey, privateKey}=await generateKeyPair('RS256');
  const jwk=await exportJWK(publicKey);
  jwk.kid='test-key-1';jwk.alg='RS256';jwk.use='sig';
  const e=env({CF_ACCESS_TEAM_DOMAIN:teamDomain, CF_ACCESS_AUD:audience});
  const original=globalThis.fetch;
  globalThis.fetch=async(url)=>{
    if(String(url)===`https://${teamDomain}/cdn-cgi/access/certs`) return Response.json({keys:[jwk]});
    throw new Error('Unexpected fetch: '+url);
  };
  try {
    assert.equal((await request(e,'/api/admin/orders',{base:'https://api.example.com'})).status,401);
    assert.equal((await request(e,'/api/admin/orders',{base:'https://api.example.com',headers:{'Cf-Access-Jwt-Assertion':'invalid'}})).status,401);
    const jwt=await new SignJWT({email:'owner@example.com'})
      .setProtectedHeader({alg:'RS256',kid:'test-key-1'})
      .setIssuer(`https://${teamDomain}`)
      .setAudience(audience)
      .setIssuedAt()
      .setExpirationTime('10m')
      .sign(privateKey);
    assert.equal((await request(e,'/api/admin/orders',{base:'https://api.example.com',headers:{'Cf-Access-Jwt-Assertion':jwt}})).status,200);
    assert.equal((await request(e,'/api/admin/orders',{base:'https://api.example.com',headers:{Cookie:`CF_Authorization=${jwt}`}})).status,200);
    const sameOrigin=await request(e,'/api/admin/orders',{base:'https://api.example.com',headers:{Origin:'https://api.example.com','Cf-Access-Jwt-Assertion':jwt}});
    assert.equal(sameOrigin.status,200);
    assert.equal(sameOrigin.headers.get('Access-Control-Allow-Origin'),'https://api.example.com');
  } finally {
    globalThis.fetch=original;e.DB.raw.close();
  }
});
test('real database supports deduplication, search, details, counts and optimistic status updates',async()=>{
  const e=env(),parsed=parseOrderEmail(email,e.ADMIN_NOTIFY_EMAIL);
  assert.equal(await saveOrder(e.DB,parsed),true);assert.equal(await saveOrder(e.DB,parsed),false);
  let r=await (await request(e,'/api/admin/orders?q=family')).json();
  assert.equal(r.total,1);assert.equal(r.orders[0].total,2500);assert.equal(r.counts.pending,1);assert.equal(r.counts.all,1);
  r=await (await request(e,`/api/admin/orders/${id}`)).json();assert.equal(r.order.customer_phone,'+923001234567');
  const update=body=>request(e,`/api/admin/orders/${id}`,{method:'PATCH',body});
  assert.equal((await update({from:'pending',status:'confirmed'})).status,200);
  assert.equal((await update({from:'pending',status:'cancelled'})).status,409);
  assert.equal((await update({from:'confirmed',status:'delivered'})).status,400);
  await saveOrder(e.DB,parsed);
  r=await (await request(e,'/api/admin/orders?status=pending')).json();assert.equal(r.total,0);assert.equal(r.counts.confirmed,1);assert.equal(r.counts.all,1);
  r=await (await request(e,'/api/admin/summary')).json();assert.equal(r.customers,1);assert.equal(r.orderValue,2500);assert.equal(r.pending,0);
  assert.equal((await update({from:'confirmed',status:'cancelled'})).status,200);
  r=await (await request(e,'/api/admin/summary')).json();assert.equal(r.orderValue,0);
  assert.equal(e.DB.raw.prepare('SELECT count(*) AS n FROM order_history').get().n,2);
  assert.equal((await request(e,'/api/admin/orders?page=bad')).status,400);
  e.DB.raw.close();
});
test('signed webhook creates one order, retries preserve status, forged and stale events fail',async()=>{
  const e=env(),original=globalThis.fetch;globalThis.fetch=async()=>Response.json(email);
  try {
    const payload=JSON.stringify({type:'email.sent',data:{email_id:emailId}}), timestamp=new Date();
    const send=async(time,signature)=>worker.fetch(new Request('https://api.example.com/api/webhooks/resend',{method:'POST',headers:{'svix-id':'msg_test','svix-timestamp':String(Math.floor(time.getTime()/1000)),'svix-signature':signature},body:payload}),e);
    const signer=new Webhook(e.RESEND_WEBHOOK_SECRET), signature=signer.sign('msg_test',timestamp,payload);
    assert.equal((await send(timestamp,signature)).status,200);
    assert.equal((await (await send(timestamp,signature)).json()).inserted,false);
    assert.equal((await send(timestamp,'v1,invalid')).status,401);
    const stale=new Date(Date.now()-600000);assert.equal((await send(stale,signer.sign('msg_test',stale,payload))).status,401);
    assert.equal(e.DB.raw.prepare('SELECT count(*) AS n FROM orders').get().n,1);
  }finally{globalThis.fetch=original;e.DB.raw.close();}
});
test('provider failures do not acknowledge webhook success',async()=>{
  const e=env(),original=globalThis.fetch;globalThis.fetch=async()=>new Response('',{status:429});
  try {
    const payload=JSON.stringify({type:'email.sent',data:{email_id:emailId}}),timestamp=new Date();
    const signature=new Webhook(e.RESEND_WEBHOOK_SECRET).sign('msg_test',timestamp,payload);
    const response=await worker.fetch(new Request('https://api.example.com/api/webhooks/resend',{method:'POST',headers:{'svix-id':'msg_test','svix-timestamp':String(Math.floor(timestamp.getTime()/1000)),'svix-signature':signature},body:payload}),e);
    assert.equal(response.status,502);
  }finally{globalThis.fetch=original;e.DB.raw.close();}
});
test('analytics distinguishes unconfigured data and returns daily estimates without summing users',async()=>{
  assert.equal((await analytics({})).available,false);
  const original=globalThis.fetch;
  globalThis.fetch=async()=>Response.json({data:{viewer:{zones:[{httpRequests1dGroups:[{dimensions:{date:'2026-10-08'},uniq:{uniques:12},sum:{pageViews:20,requests:100}}]}]}}});
  try{const result=await analytics({CLOUDFLARE_ZONE_ID:'zone',CLOUDFLARE_ANALYTICS_TOKEN:'token'});assert.equal(result.days[0].visitors,12);assert.equal(result.totalVisitors,undefined);}
  finally{globalThis.fetch=original;}
});

test('admin-specific Resend key sets up webhook without exposing its secret or replacing checkout key',async()=>{
  const e=env(),original=globalThis.fetch;
  delete e.RESEND_WEBHOOK_SECRET;e.RESEND_ADMIN_API_KEY='admin-only-key';
  const requests=[];
  globalThis.fetch=async(url,options)=>{
    requests.push(String(url));assert.equal(options.headers.Authorization,'Bearer admin-only-key');
    if(options.method==='POST')return Response.json({id:emailId,signing_secret:'whsec_private'});
    return Response.json({data:[]});
  };
  try{
    const r=await request(e,'/api/admin/setup-resend',{method:'POST',body:{}});
    assert.equal(r.status,200);assert.deepEqual(await r.json(),{ok:true});
    assert.equal(e.DB.raw.prepare("SELECT value FROM integrations WHERE name='resend_webhook_secret'").get().value,'whsec_private');
    const again=await request(e,'/api/admin/setup-resend',{method:'POST',body:{}});
    assert.equal((await again.json()).alreadyConfigured,true);assert.equal(requests.length,2);
    assert.equal(e.RESEND_API_KEY,'test-only');
  }finally{globalThis.fetch=original;e.DB.raw.close();}
});

test('Pages Functions adapters delegate /api/admin/* and /api/webhooks/resend to server',async()=>{
  const e=env();
  try{
    const adminRes=await pagesAdminHandler({request:new Request('http://127.0.0.1:8788/api/admin/orders'),env:e});
    assert.equal(adminRes.status,200);
    const webhookRes=await pagesWebhookHandler({request:new Request('https://orders.example.com/api/webhooks/resend',{method:'POST',body:'{}'}),env:e});
    assert.equal(webhookRes.status,401);
  }finally{e.DB.raw.close();}
});
