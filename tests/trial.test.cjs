const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const { webcrypto } = require('node:crypto');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = name => fs.readFileSync(path.join(root, name), 'utf8');

async function harness(background = false) {
    const keys = await webcrypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'}, true, ['sign','verify']);
    const jwk = await webcrypto.subtle.exportKey('jwk',keys.publicKey);
    const installation = webcrypto.randomUUID();
    const store = {palettePilotProInstallationId:installation};
    const nodes = new Map();
    function element(id) {
        if (!nodes.has(id)) {
            const classes = new Set();
            nodes.set(id,{textContent:'',value:'',disabled:false,firstElementChild:{style:{}},style:{},
                classList:{toggle(name,on){if(on)classes.add(name);else classes.delete(name)},contains:n=>classes.has(n),add(...ns){ns.forEach(n=>classes.add(n))},remove(...ns){ns.forEach(n=>classes.delete(n))}},setAttribute(){},focus(){},closest(){return null}});
        }
        return nodes.get(id);
    }
    const noop={addListener(){}};
    let now=Date.now(), calls=[], handler=async()=>{throw new Error('offline')};
    class Clock extends Date {static now(){return now}}
    const context=vm.createContext({crypto:webcrypto,TextEncoder,TextDecoder,Uint8Array,atob,console,Date:Clock,URLSearchParams,AbortSignal,
        setTimeout(){return 0},clearTimeout(){},setInterval(){},
        document:{querySelector:element,querySelectorAll(){return []}},location:{search:'',hostname:'extension'},navigator:{platform:'MacIntel'},localStorage:{getItem(){return null},setItem(){}},
        chrome:{storage:{local:{
            get(ks,cb){const result=Object.fromEntries([].concat(ks).map(k=>[k,store[k]]));cb?.(result);return Promise.resolve(result)},
            set(v,cb){Object.assign(store,v);cb?.();return Promise.resolve()},remove(ks,cb){[].concat(ks).forEach(k=>delete store[k]);cb?.();return Promise.resolve()}
        }},runtime:{onMessage:noop,getManifest(){return {version:'test'}},sendMessage:async()=>installation},commands:{onCommand:noop}},
        fetch:async(url,options)=>{calls.push({url,body:JSON.parse(options.body)});return handler(url,options)}
    });
    const licensing=read('licensing.js').replace(/const PUBLIC_JWK = .*?;/,`const PUBLIC_JWK = ${JSON.stringify(jwk)};`);
    context.importScripts=()=>vm.runInContext(licensing,context);
    vm.runInContext(background?read('background.js'):licensing+'\n'+read('assets/color-controls.js')+'\n'+read('index.js').split('\napplyTheme();')[0],context);
    if(!background)vm.runInContext('renderAll=()=>{};syncQuickExport=()=>{};consumePendingCommand=async()=>{};showToast=()=>{};showProWelcome=()=>{}',context);
    async function sign(overrides={},headerOverrides={}) {
        const payload={product:'palette_pilot_pro',plan:'trial',installation:Buffer.from(await webcrypto.subtle.digest('SHA-256',new TextEncoder().encode(installation))).toString('hex'),startedAt:Math.floor(now/1000)-10,exp:Math.floor(now/1000)+1209600,...overrides};
        const header={alg:'ES256',typ:payload.plan==='trial'?'EXT-TRIAL':'PPL-ENT',...headerOverrides};
        const a=Buffer.from(JSON.stringify(header)).toString('base64url'),b=Buffer.from(JSON.stringify(payload)).toString('base64url');
        const sig=await webcrypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},keys.privateKey,Buffer.from(`${a}.${b}`));
        return {token:`${a}.${b}.${Buffer.from(sig).toString('base64url')}`,expiresAt:payload.exp};
    }
    async function trial(overrides={}) {const entitlement=await sign(overrides);return {trial:{product:'palette_pilot_pro',days:14,status:'active',startedAt:Math.floor(now/1000)-10,expiresAt:entitlement.expiresAt},entitlement}}
    const run=code=>vm.runInContext(code,context);
    return {store,context,installation,sign,trial,run,element,calls,advance(ms){now+=ms},reply(fn){handler=async(url,opts)=>({ok:true,status:200,json:async()=>fn(url,opts)})}};
}

test('popup and background verify signed trial and paid access with separate token types',async()=>{
    for(const background of [false,true]){
        const h=await harness(background);
        h.context.entitlement=await h.sign();h.context.id=h.installation;
        assert.equal((await h.run('verifyEntitlement(entitlement,id,true)')).plan,'trial');
        assert.equal(await h.run('verifyEntitlement(entitlement,id)'),null);
        for(const [overrides,header] of [[{product:'tab_volume_manager_pro'},{}],[{installation:'another-device'},{}],[{exp:1},{}],[{exp:null},{}],[{startedAt:null},{}],[{}, {typ:'PPL-ENT'}],[{}, {alg:'none'}]]){
            h.context.entitlement=await h.sign(overrides,header);
            assert.equal(await h.run('verifyEntitlement(entitlement,id,true)'),null);
        }
        const good=await h.sign();
        for(const entitlement of [{...good,expiresAt:1},{...good,expiresAt:Infinity},{...good,token:good.token+'A'},{...good,token:good.token+'.extra'}]){
            h.context.entitlement=entitlement;assert.equal(await h.run('verifyEntitlement(entitlement,id,true)'),null);
        }
        h.context.entitlement=await h.sign({plan:'lifetime'});
        assert.equal((await h.run('verifyEntitlement(entitlement,id)')).plan,'lifetime');
        assert.equal(await h.run('verifyEntitlement(entitlement,id,true)'),null);
    }
});

test('status is opt-in; start unlocks all Pro gates, cancel preserves saved work and cannot restart',async()=>{
    const h=await harness();let result={trial:{product:'palette_pilot_pro',days:14,status:'eligible'},entitlement:null};
    h.reply(()=>result);
    await h.run('validateLicense()');
    assert.deepEqual(h.calls.map(c=>new URL(c.url).pathname),['/v1/trial/status']);
    assert.equal(h.run('isProActive'),false);
    assert.equal(h.element('#start-trial').classList.contains('hide'),false);
    result=await h.trial();await h.run('startTrial()');
    assert.equal(h.run('isProActive'),true);assert.equal(h.run('proPlan'),'trial');
    assert.equal(h.element('#pro-inactive').classList.contains('hide'),false);
    assert.equal(h.element('#pro-active').classList.contains('hide'),true);
    h.run("state.palettes=[{id:'keep',colors:['#FFFFFF']}]");
    result={trial:{...result.trial,status:'cancelled'},entitlement:null};
    await h.run('cancelTrial()');
    assert.equal(h.run('isProActive'),false);assert.equal(h.store.palettePilotTrial.entitlement,null);
    assert.equal(h.run('state.palettes.length'),1);
    assert.equal(h.element('#start-trial').classList.contains('hide'),true);
    await h.run('restoreTrial()');assert.equal(h.run('isProActive'),false);
    assert(h.calls.every(c=>c.body.product==='palette_pilot_pro'));
});

test('offline cached trial restores and expires in an open side panel without losing work',async()=>{
    const h=await harness();h.store.palettePilotTrial=await h.trial({exp:Math.floor(Date.now()/1000)+2});
    await h.run('validateLicense()');assert.equal(h.run('proPlan'),'trial');
    h.run("state.palettes=[{id:'keep'}];state.folders.push({id:'folder'})");
    h.advance(3000);h.run('checkAccessExpiry()');
    assert.equal(h.run('isProActive'),false);assert.equal(h.run('trialState.status'),'expired');
    assert.equal(h.run('state.palettes.length'),1);assert.equal(h.run('state.folders.length'),2);
    await h.run('restoreTrial()');assert.equal(h.run('isProActive'),false);
});

test('paid access wins over late trial responses and trial expiry',async()=>{
    const h=await harness();h.store.palettePilotTrial=await h.trial();
    await h.run('syncStoredAccess()');
    h.store.palettePilotProEntitlement=await h.sign({plan:'lifetime'});
    await h.run('syncStoredAccess()');assert.equal(h.run('proPlan'),'lifetime');
    h.context.result={trial:{status:'cancelled'},entitlement:null};h.run('applyTrial(result,null)');
    assert.equal(h.run('proPlan'),'lifetime');assert.equal(h.element('#trial-card').classList.contains('hide'),true);
});

test('background grants trial shortcuts only while signed access is valid',async()=>{
    const h=await harness(true);assert.equal(!!await h.run('hasProAccess()'),false);
    h.store.palettePilotTrial=await h.trial({exp:Math.floor(Date.now()/1000)+2});
    assert.equal(await h.run('hasProAccess()'),true);
    h.advance(3000);assert.equal(await h.run('hasProAccess()'),false);
    h.store.palettePilotProEntitlement=await h.sign({plan:'lifetime'});
    assert.equal(await h.run('hasProAccess()'),true);
    delete h.store.palettePilotProEntitlement;
    h.store.palettePilotTrial=await h.trial();h.store.palettePilotTrial.trial.status='cancelled';
    assert.equal(await h.run('hasProAccess()'),false);
});

test('concurrent first-open installation requests share one ID',async()=>{
    const h=await harness(true);delete h.store.palettePilotProInstallationId;
    const ids=await Promise.all([h.run('ensureInstallationId()'),h.run('ensureInstallationId()')]);
    assert.equal(ids[0],ids[1]);assert.equal(ids[0],h.store.palettePilotProInstallationId);
});

test('failed start or cancellation preserves current access and exposes retry',async()=>{
    const h=await harness();await h.run('startTrial()');
    assert.equal(h.run('isProActive'),false);assert.equal(h.element('#start-trial').disabled,false);
    h.store.palettePilotTrial=await h.trial();await h.run('syncStoredAccess()');
    await h.run('cancelTrial()');assert.equal(h.run('proPlan'),'trial');
    assert.equal(h.element('#cancel-trial').disabled,false);assert.match(h.element('#trial-message').textContent,/offline/);
});

test('storage synchronization applies cancellation and ignores stale async reads',async()=>{
    const h=await harness();h.store.palettePilotTrial=await h.trial();
    const old=h.run('syncStoredAccess()');
    h.store.palettePilotTrial={trial:{...h.store.palettePilotTrial.trial,status:'cancelled'},entitlement:null};
    const latest=h.run('syncStoredAccess()');await Promise.all([old,latest]);
    assert.equal(h.run('isProActive'),false);assert.equal(h.run('trialState.status'),'cancelled');
});

test('late status response cannot undo cancellation',async()=>{
    const h=await harness();const result=await h.trial();h.store.palettePilotTrial=result;
    let release;h.reply(()=>new Promise(resolve=>release=()=>resolve(result)));
    const restore=h.run('restoreTrial()');while(!release)await new Promise(r=>setImmediate(r));
    h.run('trialRevision++');h.store.palettePilotTrial={trial:{...result.trial,status:'cancelled'},entitlement:null};
    await h.run('syncStoredAccess()');release();await restore;
    assert.equal(h.run('isProActive'),false);assert.equal(h.store.palettePilotTrial.trial.status,'cancelled');
});
