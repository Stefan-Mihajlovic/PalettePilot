const {chromium}=require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const fs=require('node:fs');const path=require('node:path');const {webcrypto}=require('node:crypto');const assert=require('node:assert/strict');
(async()=>{
const root=path.resolve(__dirname,'..'),dir=fs.mkdtempSync('/tmp/palette-trial-ui-');
for(const file of ['manifest.json','licensing.js','background.js','index.js','index.html','style.css','picker.js','picker.html','picker.css'])fs.copyFileSync(path.join(root,file),path.join(dir,file));
for(const folder of ['icons','assets'])fs.cpSync(path.join(root,folder),path.join(dir,folder),{recursive:true});
const keys=await webcrypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);
const publicKey=await webcrypto.subtle.exportKey('jwk',keys.publicKey);
fs.writeFileSync(path.join(dir,'licensing.js'),fs.readFileSync(path.join(dir,'licensing.js'),'utf8').replace(/const PUBLIC_JWK = .*?;/,`const PUBLIC_JWK = ${JSON.stringify(publicKey)};`));
const browser=await chromium.launchPersistentContext('',{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,channel:'chromium',headless:true,args:[`--disable-extensions-except=${dir}`,`--load-extension=${dir}`],viewport:{width:420,height:670}});
try{
const worker=browser.serviceWorkers()[0]||await browser.waitForEvent('serviceworker');
const id=worker.url().split('/')[2];const errors=[],requests=[];let status='eligible',expiration=null,offline=false;
async function token(installation,plan='trial'){
const now=Math.floor(Date.now()/1000),exp=plan==='trial'?expiration:now+86400;
const payload={product:'palette_pilot_pro',plan,installation:Buffer.from(await webcrypto.subtle.digest('SHA-256',new TextEncoder().encode(installation))).toString('hex'),startedAt:now-100,exp};
const a=Buffer.from(JSON.stringify({alg:'ES256',typ:plan==='trial'?'EXT-TRIAL':'PPL-ENT'})).toString('base64url'),b=Buffer.from(JSON.stringify(payload)).toString('base64url');
const sig=Buffer.from(await webcrypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},keys.privateKey,Buffer.from(a+'.'+b))).toString('base64url');return{token:`${a}.${b}.${sig}`,expiresAt:exp};}
await browser.route('https://tvm-licensing-api-prod.optiflowzoffice.workers.dev/**',async route=>{
const url=new URL(route.request().url()),body=route.request().postDataJSON();requests.push(url.pathname);
if(offline){await route.abort();return}
let result;
if(url.pathname==='/v1/license/activate'||url.pathname==='/v1/license/validate')result={entitlement:await token(body.installationId,'lifetime'),license:{lastFour:'ABCDE',plan:'lifetime'}};
else{
if(url.pathname.endsWith('/start')&&status==='eligible'){status='active';expiration=Math.floor(Date.now()/1000)+14*86400}
if(url.pathname.endsWith('/cancel'))status='cancelled';
if(status==='active'&&expiration<=Date.now()/1000)status='expired';
result={trial:{product:'palette_pilot_pro',days:14,status,startedAt:Math.floor(Date.now()/1000)-100,expiresAt:expiration},entitlement:status==='active'?await token(body.installationId):null};}
await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(result)});
});
const page=await browser.newPage();page.on('pageerror',e=>errors.push(e.message));
await page.goto(`chrome-extension://${id}/index.html`);await page.waitForFunction(()=>trialState?.status==='eligible');
assert.deepEqual(requests,['/v1/trial/status']);
await require('./random-browser.cjs')(page);
assert.equal(await page.locator('#export-formats button:disabled').count(),8);
await page.click('[data-view-target=extract]');
assert.equal(await page.locator('#extraction-results-card').isVisible(),false);
await page.click('[data-view-target=home]');
await page.locator('#settings-button').click();await page.locator('#start-trial').scrollIntoViewIfNeeded();
await page.screenshot({path:'/tmp/palette-trial-eligible.png'});
await page.locator('#start-trial').click();await page.waitForFunction(()=>proPlan==='trial');assert.equal(await page.locator('#pro-badge').textContent(),'Trial');
assert.equal(await worker.evaluate(()=>hasProAccess()),true);
const side=await browser.newPage();side.on('pageerror',e=>errors.push(e.message));await side.goto(`chrome-extension://${id}/index.html?surface=sidepanel`);await side.waitForFunction(()=>proPlan==='trial');
await page.screenshot({path:'/tmp/palette-trial-active.png'});
offline=true;await side.reload();await side.waitForFunction(()=>proPlan==='trial');offline=false;
await page.locator('#cancel-trial').click();await page.waitForFunction(()=>trialState.status==='cancelled');await side.waitForFunction(()=>!isProActive);
assert.equal(await worker.evaluate(()=>hasProAccess()),false);await page.screenshot({path:'/tmp/palette-trial-ended.png'});
// A signed short deadline must relock both surfaces and keyboard access while open.
status='active';expiration=Math.floor(Date.now()/1000)+3;await page.evaluate(()=>restoreTrial());await page.waitForFunction(()=>proPlan==='trial');
await page.evaluate(()=>{state.palettes=[{id:'saved',name:'Keep me',colors:['#FF006A'],folderId:'default'}];saveState()});
await page.waitForFunction(()=>!isProActive,{},{timeout:6000});assert.equal(await page.evaluate(()=>state.palettes[0].name),'Keep me');assert.equal(await worker.evaluate(()=>hasProAccess()),false);
// Upgrade while a trial is active, including propagation to the other surface.
status='active';expiration=Math.floor(Date.now()/1000)+86400;await page.evaluate(()=>restoreTrial());await page.waitForFunction(()=>proPlan==='trial');
await page.locator('.pro-license-entry summary').click();
await page.locator('#license-key-input').fill('PPL-ABCDE-ABCDE-ABCDE-ABCDE-ABCDE');await page.locator('#activate-pro').click();await page.waitForFunction(()=>proPlan==='lifetime');await side.waitForFunction(()=>proPlan==='lifetime');
assert.equal(await page.locator('#trial-card').isVisible(),false);assert.equal(await worker.evaluate(()=>hasProAccess()),true);
await page.locator('#dismiss-pro-welcome').click();await page.locator('#theme-input').check();await page.screenshot({path:'/tmp/palette-pro-light.png'});
await require('./workspace-browser.cjs')(page, side);
assert.deepEqual(errors,[]);console.log('PASS: real unpacked extension opt-in, start, offline reopen, side-panel sync, cancellation, expiry, data retention, paid upgrade and worker access; no browser errors.');
}finally{await browser.close();fs.rmSync(dir,{recursive:true,force:true})}
})().catch(error=>{console.error(error);process.exitCode=1});
