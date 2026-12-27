importScripts('licensing.js');
const INSTALLATION_ID_KEY = 'palettePilotProInstallationId';
const ENTITLEMENT_KEY = 'palettePilotProEntitlement';
const PENDING_COMMAND_KEY = 'palettePilotPendingCommand';
const SHORTCUT_COLOR_KEY = 'palettePilotShortcutColor';
const QUICK_PICK_KEY = 'palettePilotQuickPick';
const PICKER_SCREENSHOT_KEY = 'palettePilotPickerScreenshot';

const verifyEntitlement = PalettePilotLicensing.verifyEntitlement;
const TRIAL_KEY = 'palettePilotTrial';
let installationTask;
async function ensureInstallationId(){
    // All surfaces ask the service worker, so concurrent first opens share one ID.
    if(!installationTask)installationTask=(async()=>{
        const stored=await chrome.storage.local.get(INSTALLATION_ID_KEY);
        if(typeof stored[INSTALLATION_ID_KEY]==='string')return stored[INSTALLATION_ID_KEY];
        const id=crypto.randomUUID();
        await chrome.storage.local.set({[INSTALLATION_ID_KEY]:id});
        return id;
    })().finally(()=>{installationTask=null});
    return installationTask;
}
async function hasProAccess(){
    const stored=await chrome.storage.local.get([INSTALLATION_ID_KEY,ENTITLEMENT_KEY,TRIAL_KEY]);
    const id=stored[INSTALLATION_ID_KEY];
    if(await verifyEntitlement(stored[ENTITLEMENT_KEY],id))return true;
    return stored[TRIAL_KEY]?.trial?.status==='active'&&!!await verifyEntitlement(stored[TRIAL_KEY]?.entitlement,id,true);
}
async function openWorkspace(windowId){
    try{await chrome.sidePanel.open({windowId});return}
    catch{}
    if(typeof chrome.action.openPopup==='function')await chrome.action.openPopup({windowId});
}

function installScreenshotPicker(screenshotUrl,quickPick){
    document.getElementById('palette-pilot-screen-picker')?.remove();
    const host=document.createElement('div');
    host.id='palette-pilot-screen-picker';
    host.style.cssText='all:initial;position:fixed;inset:0;z-index:2147483647;display:block;cursor:crosshair;user-select:none;-webkit-user-select:none;';
    const shadow=host.attachShadow({mode:'closed'}),style=document.createElement('style');
    style.textContent='*{box-sizing:border-box}.shot{position:absolute;inset:0;width:100%;height:100%;object-fit:fill;pointer-events:none}.banner{position:fixed;top:18px;left:50%;transform:translateX(-50%);padding:9px 14px;border:1px solid rgba(255,255,255,.2);border-radius:999px;background:rgba(24,24,30,.94);box-shadow:0 8px 28px rgba(0,0,0,.3);color:#fff;font:700 12px/1.2 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;letter-spacing:.01em;backdrop-filter:blur(10px);pointer-events:none}.loupe{position:fixed;width:108px;height:108px;overflow:hidden;border:3px solid #fff;border-radius:14px;background:#18181e;box-shadow:0 10px 35px rgba(0,0,0,.42);pointer-events:none}.zoom{display:block;width:102px;height:76px;image-rendering:pixelated}.readout{height:27px;display:flex;align-items:center;justify-content:center;gap:7px;background:#18181e;color:#fff;font:700 11px/1 ui-monospace,SFMono-Regular,Menlo,monospace}.swatch{width:13px;height:13px;border:1px solid rgba(255,255,255,.5);border-radius:3px}.done{position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);padding:12px 17px;border-radius:12px;background:#18181e;color:#fff;font:700 13px/1.2 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;box-shadow:0 12px 40px rgba(0,0,0,.4);pointer-events:none}';
    const image=document.createElement('img'),banner=document.createElement('div'),loupe=document.createElement('div'),zoom=document.createElement('canvas'),readout=document.createElement('div'),swatch=document.createElement('i'),code=document.createElement('span');
    image.className='shot';image.alt='';image.draggable=false;banner.className='banner';banner.textContent='Click anywhere to pick a color  •  Esc to cancel';loupe.className='loupe';zoom.className='zoom';zoom.width=17;zoom.height=13;readout.className='readout';swatch.className='swatch';code.textContent='#000000';readout.append(swatch,code);loupe.append(zoom,readout);shadow.append(style,image,banner,loupe);document.documentElement.append(host);
    const canvas=document.createElement('canvas'),context=canvas.getContext('2d',{willReadFrequently:true}),zoomContext=zoom.getContext('2d'),clean=()=>{window.removeEventListener('keydown',onKey,true);host.remove()},hexAt=(clientX,clientY)=>{const x=Math.max(0,Math.min(canvas.width-1,Math.floor(clientX*canvas.width/innerWidth))),y=Math.max(0,Math.min(canvas.height-1,Math.floor(clientY*canvas.height/innerHeight))),pixel=context.getImageData(x,y,1,1).data;return{hex:`#${[pixel[0],pixel[1],pixel[2]].map(value=>value.toString(16).padStart(2,'0')).join('').toUpperCase()}`,x,y}},move=event=>{if(!canvas.width)return;const picked=hexAt(event.clientX,event.clientY),sourceX=Math.max(0,Math.min(canvas.width-17,picked.x-8)),sourceY=Math.max(0,Math.min(canvas.height-13,picked.y-6));zoomContext.imageSmoothingEnabled=false;zoomContext.clearRect(0,0,17,13);zoomContext.drawImage(canvas,sourceX,sourceY,17,13,0,0,17,13);code.textContent=picked.hex;swatch.style.background=picked.hex;const left=event.clientX+126>innerWidth?event.clientX-118:event.clientX+16,top=event.clientY+126>innerHeight?event.clientY-118:event.clientY+16;loupe.style.left=`${Math.max(8,left)}px`;loupe.style.top=`${Math.max(8,top)}px`},pick=event=>{event.preventDefault();event.stopPropagation();const {hex}=hexAt(event.clientX,event.clientY);if(quickPick)navigator.clipboard?.writeText(hex).catch(()=>{});chrome.runtime.sendMessage({type:'palettePilotShortcutColorPicked',color:hex}).catch(()=>{});loupe.remove();banner.remove();const done=document.createElement('div');done.className='done';done.textContent=`Saved ${hex}${quickPick?' · Copied':''}`;shadow.append(done);setTimeout(clean,650)},onKey=event=>{if(event.key==='Escape'){event.preventDefault();event.stopPropagation();clean()}};
    image.onload=()=>{canvas.width=image.naturalWidth;canvas.height=image.naturalHeight;context.drawImage(image,0,0);host.addEventListener('pointermove',move,{passive:true});host.addEventListener('pointerdown',pick,true);window.addEventListener('keydown',onKey,true)};
    image.onerror=clean;
    image.src=screenshotUrl;
}
async function startShortcutPicker(tab){
    if(!tab?.id||typeof tab.windowId!=='number')throw new Error('No active tab is available for the screen picker.');
    const [{[QUICK_PICK_KEY]:quickPick},screenshotUrl]=await Promise.all([chrome.storage.local.get(QUICK_PICK_KEY),chrome.tabs.captureVisibleTab(tab.windowId,{format:'png'})]);
    try{
        await chrome.scripting.executeScript({target:{tabId:tab.id},func:()=>document.getElementById('palette-pilot-screen-picker')?.remove()});
        await chrome.scripting.executeScript({target:{tabId:tab.id},func:installScreenshotPicker,args:[screenshotUrl,!!quickPick]});
    }catch{
        await chrome.storage.session.set({[PICKER_SCREENSHOT_KEY]:{screenshotUrl,quickPick:!!quickPick,createdAt:Date.now()}});
        await chrome.windows.create({url:chrome.runtime.getURL('picker.html'),type:'popup',width:1000,height:760,focused:true});
    }
}
async function queueCommandAndOpen(command,windowId){
    await chrome.storage.session.set({[PENDING_COMMAND_KEY]:{command,createdAt:Date.now()}});
    await openWorkspace(windowId);
    chrome.runtime.sendMessage({type:'palettePilotCommandReady'}).catch(()=>{});
}

// The browser can capture a visible tab even where it disallows content scripts.
// Keep the capture local and discard it as soon as the viewer takes ownership.
async function openCapturedTab(tab) {
    if (!tab?.id || typeof tab.windowId !== 'number') return false;
    const [current] = await chrome.tabs.query({active:true,windowId:tab.windowId});
    if (current?.id !== tab.id) return false;
    const [settings,screenshotUrl]=await Promise.all([
        chrome.storage.local.get(QUICK_PICK_KEY),
        chrome.tabs.captureVisibleTab(tab.windowId,{format:'png'})
    ]);
    const key=PICKER_SCREENSHOT_KEY+'-'+crypto.randomUUID();
    await chrome.storage.session.set({[key]:{screenshotUrl,quickPick:!!settings[QUICK_PICK_KEY],createdAt:Date.now()}});
    try {
        await chrome.tabs.create({windowId:tab.windowId,openerTabId:tab.id,active:true,
            url:chrome.runtime.getURL('picker.html?capture='+key)});
        return true;
    } catch (error) {
        await chrome.storage.session.remove(key);
        throw error;
    }
}

async function returnToPicker(sender) {
    if(sender.url?.startsWith(chrome.runtime.getURL('picker.html?capture=')) && sender.tab?.id){
        await chrome.tabs.remove(sender.tab.id).catch(()=>{});
    }
    if(chrome.action.openPopup && sender.tab?.windowId!=null){
        await chrome.action.openPopup({windowId:sender.tab.windowId}).catch(()=>{});
    }
}

chrome.runtime.onMessage.addListener((message,sender,sendResponse)=>{
    if(message?.type==='palettePilotInstallationId'){ensureInstallationId().then(sendResponse);return true}
    if(message?.type==='palettePilotPickFallback'){
        openCapturedTab(sender.tab||{id:message.tabId,windowId:message.windowId})
            .then(started=>sendResponse({started}),()=>sendResponse({started:false}));
        return true;
    }
    if(message?.type==='palettePilotPickCancelled'){
        returnToPicker(sender).then(()=>sendResponse({cancelled:true}));
        return true;
    }
    const popup=message?.type==='palettePilotPopupPicked';
    if((!popup && message?.type!=='palettePilotShortcutColorPicked')||!/^#[0-9A-F]{6}$/i.test(message.color||''))return;
    const color=message.color.toUpperCase();
    // A shortcut can run several times before any popup or side panel opens.
    const key=SHORTCUT_COLOR_KEY+':'+crypto.randomUUID();
    chrome.storage.local.set({[key]:{color,createdAt:performance.timeOrigin+performance.now()}})
        .then(()=>popup?returnToPicker(sender):undefined)
        .then(()=>sendResponse({saved:true}),()=>sendResponse({saved:false}));
    return true;
});

chrome.commands.onCommand.addListener(async(command,tab)=>{
    const allowed=await hasProAccess();
    let windowId=tab?.windowId;
    if(typeof windowId!=='number')windowId=(await chrome.windows.getLastFocused()).id;
    if(!allowed){await queueCommandAndOpen('pro-required',windowId);return}
    if(command==='pick-color'){
        try{await startShortcutPicker(tab)}
        catch(error){await chrome.storage.session.set({[PENDING_COMMAND_KEY]:{command:'picker-unavailable',message:error.message,createdAt:Date.now()}});await openWorkspace(windowId);chrome.runtime.sendMessage({type:'palettePilotCommandReady'}).catch(()=>{})}
        return;
    }
    await queueCommandAndOpen(command,windowId);
});
