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
const fixture={id:'aabbccdd-1234-4234-9234-123456789abc',order_number:'AABBCCDD',customer_name:'Buyer <img src=x onerror=alert(1)>',customer_phone:'+923001234567',customer_email:'buyer@example.com',customer_address:'1 Test Road',notes:'Test order',total:2500,status:'pending',payment_method:'cod',created_at:'2026-10-09T12:00:00Z',order_items:[{product_name:'Lawn & cotton',size:'Medium',quantity:2,price_at_purchase:1250}]};
try{
  await page.route('**/js/config.js',route=>route.fulfill({contentType:'text/javascript',body:"export const API_ORIGIN = '';"}));
  await page.goto(base);
  await page.getByRole('heading',{name:'Connect the private dashboard service'}).waitFor();
  await page.unroute('**/js/config.js');
  await page.route('**/js/config.js',route=>route.fulfill({contentType:'text/javascript',body:`export const API_ORIGIN = '${base}';`}));
  await page.route('**/api/admin/**',async route=>{
    const req=route.request(),path=new URL(req.url()).pathname;
    let body;
    if(path.endsWith('/login'))body={token:'test-only-session'};
    else if(path.endsWith('/summary'))body={orders:1,customers:1,pending:1,orderValue:2500,deliveredValue:0};
    else if(path.endsWith('/status'))body={orderCaptureConfigured:true,latestImport:fixture.created_at};
    else if(path.endsWith('/analytics'))body={available:true,message:'Test traffic fixture',days:[{date:'2026-10-08',visitors:12,pageViews:20,requests:100}]};
    else if(path.endsWith('/products'))body={products:[{id:'product1',name:'Lawn & cotton',slug:'lawn',category:'Lawn',price:1250,in_stock:true,sizes:['Medium']}]};
    else if(path.endsWith('/orders'))body={total:1,page:1,pageSize:25,orders:[fixture]};
    else if(req.method()==='PATCH'){fixture.status=req.postDataJSON().status;body={ok:true};}
    else body={order:fixture};
    await route.fulfill({json:body});
  });
  await page.reload();
  await page.getByLabel('Admin password').fill('test-only-password');
  await page.getByRole('button',{name:'Sign in',exact:true}).click();
  await page.getByText('Total orders',{exact:true}).waitFor();
  await mkdir('test-results',{recursive:true});
  await page.screenshot({path:'test-results/overview-desktop.png',fullPage:true});
  await page.getByRole('link',{name:'View all orders',exact:true}).click();
  await page.getByText(fixture.customer_name,{exact:true}).waitFor();
  if(await page.locator('#order-table img').count())throw new Error('Customer markup was rendered');
  await page.getByRole('link',{name:'#AABBCCDD'}).click();
  await page.getByRole('button',{name:'Mark confirmed'}).click();
  await page.getByRole('button',{name:'Mark shipped'}).waitFor();
  await page.getByText('Medium',{exact:true}).waitFor();
  await page.screenshot({path:'test-results/order-desktop.png',fullPage:true});
  await page.setViewportSize({width:390,height:844});
  await page.goto(base);
  await page.getByText('Total orders',{exact:true}).waitFor();
  await page.screenshot({path:'test-results/overview-mobile.png',fullPage:true});
  await page.getByRole('button',{name:'Open Navigation'}).click();
  await page.locator('#admin-sidebar').getByRole('link',{name:'Products',exact:true}).click();
  await page.getByText('Lawn & cotton',{exact:true}).waitFor();
  await page.getByRole('button',{name:'Sign out'}).click();
  await page.getByRole('heading',{name:'Admin sign in'}).waitFor();
  if(errors.length)throw new Error(errors.join('\n'));
  console.log('UI checks passed: setup, login, overview, escaped customer text, order details/status, mobile navigation, catalog and logout. Provider data was mocked.');
}finally{await browser.close();server.close();}
