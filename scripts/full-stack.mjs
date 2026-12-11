import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
const require = createRequire(new URL('../services/user-services/package.json', import.meta.url));
const { MongoMemoryServer } = require('mongodb-memory-server');
const { MongoClient } = require('mongodb');
const downloadDir = resolve(root, '.tmp', 'mongodb-binaries');
mkdirSync(downloadDir, { recursive: true });
process.env.TEMP = resolve(root, '.tmp');
process.env.TMP = process.env.TEMP;
process.env.TMPDIR = process.env.TEMP;
const children = [];
const databases = [];
const clients = [];
async function freePort() {
  const server = createServer();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const { port } = server.address();
  await new Promise(resolve => server.close(resolve));
  return port;
}
function start(service, env) {
  const child = spawn(process.execPath, ['dist/main.js'], {
    cwd: resolve(root, 'services', service),
    env: { ...process.env, OBSERVE_APP_KEY: '', OBSERVE_APP_SECRET: '', ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let logs = '';
  child.stdout.on('data', chunk => { logs += chunk; });
  child.stderr.on('data', chunk => { logs += chunk; });
  child.on('error', error => { logs += error.message; });
  child.logs = () => logs;
  children.push(child);
  return child;
}
async function ready(url, child) {
  for (let i = 0; i < 120; i++) {
    if (child.exitCode !== null || child.signalCode !== null) throw new Error(child.logs());
    try { if ((await fetch(`${url}/health`, { signal: AbortSignal.timeout(1000) })).ok) return; } catch {}
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  throw new Error(`Not ready: ${url}\n${child.logs()}`);
}
async function call(base, path, method = 'GET', body) {
  const result = await fetch(`${base}${path}`, {
    method, headers: { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(6000),
  });
  return { status: result.status, body: await result.json() };
}
async function stop(child) {
  if (child.exitCode !== null || child.signalCode !== null) return;
  const ended = once(child, 'exit');
  child.kill();
  await ended;
}

// Sin --smoke queda una demo local activa; sus seis MongoDB son temporales.
const smoke = process.argv.includes('--smoke');
const portBase = Number(process.env.DEMO_PORT ?? 3200);
const names = ['user-services','catalog-service','orders-service','payments-service','search-service','recommendations-service'];
const ports = [];
const urls = [];
let closing = false;
async function cleanup() {
  if (closing) return;
  closing = true;
  await Promise.allSettled(children.map(stop));
  await Promise.allSettled(clients.map(client=>client.close()));
  await Promise.allSettled(databases.map(db=>db.stop()));
}
process.on('SIGINT',()=>{void cleanup().then(()=>process.exit(0));});
process.on('SIGTERM',()=>{void cleanup().then(()=>process.exit(0));});
try {
  if (!smoke && (!Number.isInteger(portBase) || portBase < 1024 || portBase > 65528))
    throw new Error('DEMO_PORT debe ser un entero entre 1024 y 65528');
  for (let i=0;i<8;i++) ports.push(smoke ? await freePort() : portBase+i);
  for (let i=0;i<6;i++) {
    databases.push(await MongoMemoryServer.create({binary:{version:'8.0.17',downloadDir}}));
    urls.push(`http://127.0.0.1:${ports[i+1]}`);
  }
  const common = {
    USERS_SERVICE_URL:urls[0],CATALOG_SERVICE_URL:urls[1],ORDERS_SERVICE_URL:urls[2],
    PAYMENTS_SERVICE_URL:urls[3],SEARCH_SERVICE_URL:urls[4],RECOMMENDATIONS_SERVICE_URL:urls[5],
    EVENTS_ENABLED:'false',EVENT_TRANSPORT:'kafka',KAFKA_BROKERS:process.env.KAFKA_BROKERS??'127.0.0.1:1',
    SIMULATED_PAYMENT_OUTCOME:'approved',ALLOWED_EMAIL_DOMAIN:'correounivalle.edu.co',
  };
  const running=names.map((name,i)=>start(name,{...common,PORT:String(ports[i+1]),MONGODB_URI:databases[i].getUri(name.replaceAll('-','_'))}));
  const gatewayUrl=`http://127.0.0.1:${ports[0]}`;
  const gateway=start('api-gateway',{...common,PORT:String(ports[0])});
  await Promise.all([...running.map((child,i)=>ready(urls[i],child)),ready(gatewayUrl,gateway)]);
  const web=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(ports[7]),'--strictPort'],{
    cwd:resolve(root,'frontend'),env:{...process.env,GATEWAY_URL:gatewayUrl},stdio:['ignore','pipe','pipe'],
  });
  let webLogs='';web.stdout.on('data',c=>{webLogs+=c;});web.stderr.on('data',c=>{webLogs+=c;});web.logs=()=>webLogs;children.push(web);
  const webUrl=`http://127.0.0.1:${ports[7]}`;
  await ready(webUrl,web);
  const fromWeb=(path,method='GET',body)=>call(webUrl,path,method,body);
  const userResult=await fromWeb('/api/users','POST',{name:'Comunidad Univalle',email:`demo${Date.now()}@correounivalle.edu.co`,password:crypto.randomUUID()});
  assert.equal(userResult.status,201);const user=userResult.body;
  const samples=[
    ['Cuaderno de cálculo',12500,12,'cuaderno-calculo','Papelería','Cuaderno de espiral para ejercicios y apuntes de cálculo.'],
    ['Café del Valle',18000,8,'cafe-valle','Cafetería','Café tostado para preparar en casa.'],
    ['Libro de programación',42000,4,'libro-programacion','Libros','Libro de referencia para practicar fundamentos de programación.'],
    ['Bolsa para el campus',24000,9,'bolsa-campus','Accesorios','Bolsa de lona para llevar tus materiales al campus.'],
    ['Kit de dibujo',32000,5,'kit-dibujo','Papelería','Estuche con lápices de grafito y accesorios de dibujo.'],
    ['Café agotado',5000,0,'cafe-tinto','Cafetería','Café negro servido en taza.'],
    ['Agenda universitaria',21000,7,'agenda','Papelería','Agenda semanal con marcador de cinta.'],
    ['Cuaderno cuadriculado',9500,15,'cuaderno-cuadriculado','Papelería','Cuaderno cuadriculado para ejercicios y apuntes.'],
  ];
  const products=[];
  for (const [name,price,stock,photo,category,description] of samples) {
    const imageUrl=`/catalogo/${photo}.jpg`;
    const result=await fromWeb('/api/products','POST',{name,price,stock,imageUrl,category,description});
    assert.equal(result.status,201);
    assert.equal(result.body.imageUrl,imageUrl);
    assert.ok((await fetch(`${webUrl}${imageUrl}`)).headers.get('content-type').includes('image/jpeg'));
    products.push(result.body);
  }
  assert.deepEqual((await fromWeb('/api/products')).body,products);
  assert.ok((await fetch(webUrl)).headers.get('content-type').includes('text/html'));
  console.log('PASS frontend proxy + users + catalog: real HTTP and MongoDB');
  const found=await fromWeb('/api/search?q=C%C3%81LCULO&maxPrice=13000');
  assert.equal(found.status,200);assert.equal(found.body.items.length,1);assert.equal(found.body.items[0].id,products[0].id);
  assert.equal(found.body.items[0].imageUrl,products[0].imageUrl);
  assert.equal(found.body.items[0].category,'Papelería');
  assert.match(found.body.items[0].description,/espiral/);
  assert.equal((await fromWeb('/api/search?q=espiral')).body.items[0].id,products[0].id);
  assert.equal((await fromWeb('/api/search?q=.*')).body.count,0);
  assert.equal((await fromWeb('/api/search?maxPrice=invalid')).status,400);
  assert.equal((await fromWeb('/api/search?q=a&q=b')).status,400);
  console.log('PASS search: accents, price, literal regex and invalid query validation');
  assert.equal((await fromWeb(`/api/recommendations/${user.id}/preferences`,'POST',{keywords:[' CÁFÉ ','cafe']})).status,201);
  const suggested=await fromWeb(`/api/recommendations/${user.id}`);
  assert.equal(suggested.status,200);assert.deepEqual(suggested.body.preferences.keywords,['cafe']);
  assert.equal(suggested.body.items[0].id,products[1].id);assert.ok(suggested.body.items.every(p=>p.stock>0));
  assert.equal(suggested.body.items[0].imageUrl,products[1].imageUrl);
  const stale=await fromWeb(`/api/recommendations/${'f'.repeat(24)}/preferences`,'POST',{keywords:['café']});
  assert.equal(stale.status,404);
  assert.match(stale.body.message,/El perfil ya no existe/);
  console.log('PASS recommendations: persisted preferences, ranking, stock and missing user');
  const basket=`/api/users/${user.id}/cart`;
  assert.deepEqual((await fromWeb(basket)).body,[]);
  assert.equal((await fromWeb(basket,'POST',{productId:products[0].id,quantity:2})).body[0].quantity,2);
  assert.equal((await fromWeb(basket)).body[0].product.id,products[0].id);
  assert.equal((await fromWeb(basket,'POST',{productId:products[1].id,quantity:1})).status,201);
  const plans=await Promise.all([1,2].map(()=>fromWeb(`${basket}/purchase`,'POST',{})));
  assert.ok(plans.every(plan=>plan.status===201 && plan.body.length===2),JSON.stringify(plans));
  const purchaseId=plans[0].body[0].purchaseId;
  assert.ok(purchaseId && plans.every(plan=>plan.body.every(line=>line.purchaseId===purchaseId)));
  const checkouts=await Promise.all([1,2].map(()=>fromWeb(`${basket}/checkout`,'POST',{productId:products[0].id})));
  assert.ok(checkouts.every(checkout=>checkout.status===201),JSON.stringify(checkouts));
  const order=checkouts[0].body;
  assert.equal(checkouts[1].body.id,order.id);
  assert.equal(order.purchaseId,purchaseId);
  assert.equal((await fromWeb(`/api/products/${products[0].id}`)).body.stock,10);
  assert.equal((await fromWeb(`${basket}/finish`,'POST',{orderId:order.id})).status,409);
  const paymentBody={orderId:order.id,idempotencyKey:`test_${order.id}`,amount:1};
  const concurrent=await Promise.all([fromWeb('/api/payments','POST',paymentBody),fromWeb('/api/payments','POST',paymentBody)]);
  assert.ok(concurrent.every(r=>r.status===201),JSON.stringify(concurrent));
  assert.equal(concurrent[0].body.id,concurrent[1].body.id);assert.equal(concurrent[0].body.amount,25000);assert.equal(concurrent[0].body.simulated,true);
  assert.equal((await fromWeb(`/api/payments/${concurrent[0].body.id}`)).status,200);
  assert.equal((await fromWeb('/api/payments','POST',{...paymentBody,idempotencyKey:'different_key'})).status,409);
  assert.equal((await fromWeb(`${basket}/finish`,'POST',{orderId:order.id})).body.length,1);
  assert.equal((await fromWeb(`/api/orders/${order.id}/cancel`,'POST',{reason:'Pagado'})).status,409);
  const another=await fromWeb(`${basket}/checkout`,'POST',{productId:products[1].id});
  assert.equal(another.status,201);
  assert.equal(another.body.purchaseId,purchaseId);
  assert.equal((await fromWeb(`/api/orders/${another.body.id}/cancel`,'POST',{reason:'Prueba de cancelación'})).status,202);
  assert.equal((await fromWeb(`/api/products/${products[1].id}`)).body.stock,8);
  assert.deepEqual((await fromWeb(`${basket}/finish`,'POST',{orderId:another.body.id})).body,[]);
  assert.equal((await fromWeb('/api/payments','POST',{orderId:another.body.id,idempotencyKey:'cancelled_order'})).status,409);
  const history=(await fromWeb(`/api/users/${user.id}/orders`)).body;
  assert.equal(history.find(item=>item.id===another.body.id).status,'cancelled');
  assert.equal(history.filter(item=>item.purchaseId===purchaseId).length,2);
  assert.equal((await fromWeb(`/api/users/${user.id}/payments`)).body[0].orderId,order.id);
  if (smoke) {
    const ordersForLastUnits=await Promise.all([1,2].map(()=>fromWeb('/api/orders','POST',{userId:user.id,productId:products[4].id,quantity:5})));
    assert.deepEqual(ordersForLastUnits.map(result=>result.status).sort(),[202,409]);
    assert.equal((await fromWeb(`/api/products/${products[4].id}`)).body.stock,0);
  }
  console.log('PASS persisted cart + order history + concurrent stock reservation and release');
  console.log('PASS payments: server amount, concurrent idempotency, lookup and cancellation guard');
  for(let i=0;i<6;i++){const client=new MongoClient(databases[i].getUri());await client.connect();clients.push(client);}
  assert.equal(await clients[3].db('payments_service').collection('payments').countDocuments({simulated:true}),1);
  assert.equal(await clients[4].db('search_service').collection('product_index').countDocuments(),8);
  assert.equal(await clients[5].db('recommendations_service').collection('preferences').countDocuments(),1);
  assert.equal(await clients[1].db('catalog_service').collection('payments').countDocuments(),0);
  console.log('PASS database-per-service: six independent MongoDB processes');
  if(smoke){await cleanup();console.log('PASS full-stack integration completed; temporary data cleaned');}
  else {
    console.log(`READY React ${webUrl} | Gateway ${gatewayUrl} | demo user ID ${user.id}`);
    console.log('Seis bases temporales. Broker no incluido; outbox pendiente si no se configura KAFKA_BROKERS. Ctrl+C para terminar.');
    await new Promise((resolve,reject)=>{for(const child of children)child.once('exit',()=>{if(!closing)reject(new Error(child.logs()));});});
  }
}catch(error){console.error(error);await cleanup();process.exitCode=1;}
