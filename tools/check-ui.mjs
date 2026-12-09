import {createServer} from 'node:http';
import {readFile,mkdir} from 'node:fs/promises';
import {resolve,extname} from 'node:path';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  const file=resolve('dist','.'+(path==='/' ? '/index.html' : path));
  if(!file.startsWith(resolve('dist')+'/') && !file.startsWith(resolve('dist')+'\\')){res.writeHead(404).end();return;}
  try{res.setHeader('Content-Type',({'.html':'text/html','.js':'text/javascript','.css':'text/css'})[extname(file)] || 'text/plain');res.end(await readFile(file));}catch{res.writeHead(404).end();}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const base=`http://127.0.0.1:${server.address().port}`;
const browser=await chromium.launch({headless:true, ...(process.env.PLAYWRIGHT_CHANNEL ? {channel:process.env.PLAYWRIGHT_CHANNEL} : {})});
const page=await browser.newPage({viewport:{width:1440,height:1000}});
const errors=[];page.on('pageerror',e=>errors.push(e.message));
const fixture={id:'aabbccdd-1234-4234-9234-123456789abc',order_number:'AABBCCDD',customer_name:'Buyer <img src=x onerror=alert(1)>',customer_phone:'+923001234567',customer_email:'buyer@example.com',customer_address:'1 Test Road',notes:'Test order',total:2500,delivery_fee:0,status:'pending',payment_method:'cod',created_at:'2026-10-09T12:00:00Z',order_items:[{product_name:'Lawn & cotton',size:'Medium',quantity:2,price_at_purchase:1250}]};
try{
  await page.route('**/js/config.js',route=>route.fulfill({contentType:'text/javascript',body:`export const API_ORIGIN = '${base}';`}));
  await page.route('**/api/admin/**',async route=>{
    const req=route.request(),path=new URL(req.url()).pathname;
    let body;
    if(path.endsWith('/status'))body={connected:true,orderCaptureConfigured:true,latestImport:fixture.created_at};
    else if(path.endsWith('/orders')){
      const counts={all:1,pending:0,confirmed:0,shipped:0,delivered:0,cancelled:0};
      counts[fixture.status]=1;
      body={total:1,page:1,pageSize:25,counts,orders:[fixture]};
    }
    else if(req.method()==='PATCH'){fixture.status=req.postDataJSON().status;body={ok:true};}
    else body={order:fixture};
    await route.fulfill({json:body});
  });
  await page.goto(base);
  await page.getByRole('heading',{name:'Orders History'}).waitFor();
  await page.getByText(fixture.customer_name,{exact:true}).waitFor();
  if(await page.locator('#ordersTable img').count())throw new Error('Customer markup was rendered');
  if(await page.locator('#loginModal, .kpi-grid, #trafficSection, #recentActivityList').count())throw new Error('Removed UI sections still present');
  await mkdir('test-results',{recursive:true});
  await page.screenshot({path:'test-results/orders-desktop.png',fullPage:true});
  await page.getByRole('button',{name:'Details →'}).click();
  await page.getByRole('button',{name:'Mark as Confirmed'}).click();
  await page.getByRole('button',{name:'Mark as Shipped'}).waitFor();
  await page.getByText('Medium',{exact:true}).waitFor();
  await page.screenshot({path:'test-results/order-modal-desktop.png',fullPage:true});
  await page.locator('#modalCloseBtn').click();
  await page.setViewportSize({width:390,height:844});
  await page.getByRole('button',{name:'Toggle Navigation'}).click();
  await page.screenshot({path:'test-results/orders-mobile.png',fullPage:true});
  if(errors.length)throw new Error(errors.join('\n'));
  console.log('UI checks passed: passwordless orders history, escaped customer text, order details/status, mobile navigation. Provider data was mocked.');
}finally{await browser.close();server.close();}
