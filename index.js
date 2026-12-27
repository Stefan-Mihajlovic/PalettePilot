const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const PALETTE_PRODUCT = 'palette_pilot_pro';
const API_URL = 'https://tvm-licensing-api-prod.optiflowzoffice.workers.dev';
const PRO_URL = 'https://stefanmihajlovic.netlify.app/palette-pilot/#pro';
const FREE_HISTORY_LIMIT = 12;
const STATE_KEY = 'palettePilotWorkspaceV2';
const THEME_KEY = 'palettePilotTheme';
const LICENSE_KEY = 'palettePilotProLicenseKey';
const INSTALLATION_ID_KEY = 'palettePilotProInstallationId';
const ENTITLEMENT_KEY = 'palettePilotProEntitlement';
const LICENSE_META_KEY = 'palettePilotProLicenseMeta';
const TRIAL_KEY = 'palettePilotTrial';
const PENDING_COMMAND_KEY = 'palettePilotPendingCommand';
const SHORTCUT_COLOR_KEY = 'palettePilotShortcutColor';
const QUICK_PICK_KEY = 'palettePilotQuickPick';
const PRO_FORMATS = new Set(['csv','scss','tailwind','json','svg','png','ase','pdf']);
const TOKEN_NAMES = ['background','surface','text','primary','secondary','accent','success','warning','error'];
const IS_SIDE_PANEL = new URLSearchParams(location.search).get('surface') === 'sidepanel';
const IS_LOCAL_PREVIEW = ['localhost','127.0.0.1'].includes(location.hostname);

const defaultState = () => ({
    folders:[{id:'default',name:'My Palettes'}], palettes:[], activePaletteId:null,
    semanticTokens:{background:'#120008',surface:'#2A0012',text:'#FFFFFF',primary:'#FF006A',secondary:'#8A174B',accent:'#FF8DBD',success:'#38C88A',warning:'#FFB020',error:'#F0445E'}
});
let state = defaultState();
try {
    const saved = JSON.parse(localStorage.getItem(STATE_KEY));
    if (saved && Array.isArray(saved.folders) && Array.isArray(saved.palettes)) state = {...defaultState(),...saved};
} catch {}
const HISTORY_KEY = 'colors-list';
let pickedColors = readHistory();
let quickPick = localStorage.getItem('quickPick') === 'true';
let quickExportFormat = localStorage.getItem('palettePilotExportFormat') || 'txt';
let theme = localStorage.getItem(THEME_KEY) === 'light' ? 'light' : 'dark';
let isProActive = false;
let proPlan = null;
let proValidUntil = 0;
let trialState = null;
let trialBusy = false;
let licenseBusy = false;
let trialRevision = 0;
let accessRefreshId = 0;
let generatedColors = [];
let gradientStops = [
    {id:'gradient-stop-1',color:'#FF006A',position:0},
    {id:'gradient-stop-2',color:'#8B5CF6',position:50},
    {id:'gradient-stop-3',color:'#21D4FD',position:100}
];
let selectedGradientStopId = 'gradient-stop-2';
let gradientStopSerial = 3;
let draggedGradientStopId = null;
let gradientType = 'linear';
let gradientAngle = 120;
let gradientEditActive = false;
let picker, sampler;
let extractedColors = [];
let extractedTokens = [];
let generatorMode = 'shades';
let toastTimer;
let proWelcomeTimer;
let licenseReadyPromise = Promise.resolve();
let draggedPaletteId = null;
let draggedColorIndex = null;
const paletteUndoStack = [];
const paletteRedoStack = [];
const gradientUndoStack = [];
const gradientRedoStack = [];
const IS_MAC = /Mac|iPhone|iPad|iPod/i.test(navigator.userAgentData?.platform||navigator.platform||'');

function validHex(value){return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)}
function normalizeHex(value){return value.toUpperCase()}
function saveState(){localStorage.setItem(STATE_KEY,JSON.stringify(state))}
function readHistory(){
    try {
        return (JSON.parse(localStorage.getItem(HISTORY_KEY))||[]).filter(validHex).map(normalizeHex);
    } catch {return []}
}
function saveHistory(){localStorage.setItem(HISTORY_KEY,JSON.stringify(pickedColors))}
function rememberColors(colors){
    // Another surface may have written to Recent since this window opened.
    const history=new Set(readHistory());
    for(const color of colors){
        const hex=normalizeHex(color);
        history.delete(hex);
        history.add(hex);
    }
    pickedColors=[...history];
    saveHistory();
}
function acceptScreenColors(colors){
    rememberColors(colors);
    const latest=pickedColors.at(-1);
    picker.select(latest);
    renderAll();
    showToast(`${latest} saved from screen.`,true);
}
function isScreenPickKey(key){
    // Also consume the single pending pick left by earlier versions.
    return key===SHORTCUT_COLOR_KEY||key.startsWith(SHORTCUT_COLOR_KEY+':');
}
async function consumeScreenPicks(stored){
    const pending=Object.entries(stored)
        .filter(([key,pick])=>isScreenPickKey(key)&&validHex(pick?.color))
        .sort(([,a],[,b])=>a.createdAt-b.createdAt);
    if(!pending.length)return;
    acceptScreenColors(pending.map(([,pick])=>pick.color));
    // Acknowledge only the picks already written to history.
    await storageRemove(pending.map(([key])=>key));
}
function applyTheme(nextTheme=theme){theme=nextTheme==='light'?'light':'dark';document.documentElement.dataset.theme=theme;document.documentElement.style.colorScheme=theme;const input=$('#theme-input');if(input)input.checked=theme==='light';
    const toggle=$('#theme-button');
    toggle.title=theme==='light'?'Switch to dark mode':'Switch to light mode';
    toggle.setAttribute('aria-label',toggle.title);
}
function uid(prefix){return `${prefix}-${crypto.randomUUID()}`}
function hexToOklch(hex){let [r,g,b]=hexRgb(hex).map(v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4});let l=Math.cbrt(.4122214708*r+.5363325363*g+.0514459929*b),m=Math.cbrt(.2119034982*r+.6806995451*g+.1073969566*b),s=Math.cbrt(.0883024619*r+.2817188376*g+.6299787005*b);const L=.2104542553*l+.793617785*m-.0040720468*s,a=1.9779984951*l-2.428592205*m+.4505937099*s,bb=.0259040371*l+.7827717662*m-.808675766*s,C=Math.hypot(a,bb),h=(Math.atan2(bb,a)*180/Math.PI+360)%360;return `oklch(${(L*100).toFixed(1)}% ${C.toFixed(3)} ${h.toFixed(1)})`}
function mix(a,b,amount){const A=hexRgb(a),B=hexRgb(b);return rgbHex(...A.map((v,i)=>v+(B[i]-v)*amount))}
function recentColors(){return isProActive?pickedColors:pickedColors.slice(-FREE_HISTORY_LIMIT)}
function currentColors(){const palette=paletteById(state.activePaletteId);return palette?.colors?.length?palette.colors:recentColors()}
function paletteById(id){return state.palettes.find(p=>p.id===id)}
function uniqueColors(colors){return [...new Set(colors.filter(validHex).map(normalizeHex))]}
function paletteSnapshot(){return JSON.stringify({folders:state.folders,palettes:state.palettes,activePaletteId:state.activePaletteId})}
function rememberPaletteState(){paletteUndoStack.push(paletteSnapshot());if(paletteUndoStack.length>30)paletteUndoStack.shift();paletteRedoStack.length=0}
function restorePaletteState(from,to,label){if(!from.length)return;to.push(paletteSnapshot());const snapshot=JSON.parse(from.pop());state={...state,...snapshot};saveState();renderAll();showToast(label,true)}
function undoPaletteChange(){restorePaletteState(paletteUndoStack,paletteRedoStack,'Palette change undone.')}
function redoPaletteChange(){restorePaletteState(paletteRedoStack,paletteUndoStack,'Palette change restored.')}
function updatePaletteHistoryControls(){const undo=$('#undo-palette'),redo=$('#redo-palette');if(!undo||!redo)return;undo.disabled=!paletteUndoStack.length;redo.disabled=!paletteRedoStack.length;undo.title=`Undo (${IS_MAC?'⌘ Z':'Ctrl + Z'})`;redo.title=`Redo (${IS_MAC?'⌘ ⇧ Z':'Ctrl + Y'})`}
function showToast(message,success=false){const toast=$('#toast');toast.textContent=message;toast.classList.remove('hide','success');toast.classList.toggle('success',success);clearTimeout(toastTimer);toastTimer=setTimeout(()=>toast.classList.add('hide'),2600)}
async function copy(text){try{await navigator.clipboard.writeText(text);showToast('Copied to clipboard.',true)}catch{showToast('Could not copy to clipboard.') }}

function storageGet(keys){if(!globalThis.chrome?.storage?.local)return Promise.resolve({});return new Promise(resolve=>chrome.storage.local.get(keys,resolve))}
function storageSet(values){if(!globalThis.chrome?.storage?.local)return Promise.resolve();return new Promise(resolve=>chrome.storage.local.set(values,resolve))}
function storageRemove(keys){if(!globalThis.chrome?.storage?.local)return Promise.resolve();return new Promise(resolve=>chrome.storage.local.remove(keys,resolve))}
const verifyEntitlement = PalettePilotLicensing.verifyEntitlement;
async function api(path,body){const response=await fetch(`${API_URL}${path}`,{method:'POST',signal:AbortSignal.timeout(8000),headers:{'Content-Type':'application/json'},body:JSON.stringify({product:PALETTE_PRODUCT,...body})}),data=await response.json().catch(()=>({}));if(!response.ok){const error=new Error(data.error?.message||'Could not contact the license server.');error.code=data.error?.code;error.status=response.status;throw error}return data}
async function installationId(){return chrome.runtime.sendMessage({type:'palettePilotInstallationId'})}
function licenseMessage(message='',success=false){$('#license-message').textContent=message;$('#license-message').classList.toggle('success',success)}
function licenseButtons(disabled){licenseBusy=disabled;$('#start-trial').disabled=disabled||trialBusy;$('#cancel-trial').disabled=disabled||trialBusy;['#activate-pro','#get-pro','#purchase-details','#transfer-pro'].forEach(id=>$(id).disabled=disabled)}
function applyProState(active,license=null,offline=false,plan='lifetime',expiresAt=0){isProActive=!!active;proPlan=active?plan:null;proValidUntil=active?expiresAt:0;$('#pro-badge').classList.toggle('hide',!active);$('#pro-badge').textContent=proPlan==='trial'?'Trial':'Pro';$('#pro-inactive').classList.toggle('hide',active&&proPlan!=='trial');$('#pro-active').classList.toggle('hide',!active||proPlan==='trial');$('#pro-status').textContent=active?(proPlan==='trial'?'Trial':'Active'):'Free';$('#pro-status').classList.toggle('active',active);$('#history-limit').classList.toggle('hide',active);$$('.pro-feature').forEach(el=>{
    el.classList.toggle('locked',!active);
    for(const child of el.children)child.inert=!active;
    el.tabIndex=active?-1:0;
});sampler?.display();$$('[data-pro-format]').forEach(el=>{el.disabled=!active;el.classList.toggle('disabled',!active)});$$('.pro-only').forEach(el=>el.classList.toggle('disabled',!active));if(active&&proPlan!=='trial'){$('#pro-summary').textContent=`Lifetime Pro${license?.lastFour?` •••• ${license.lastFour}`:''} is active on this installation.`;licenseMessage(offline?'Offline verification active. We will sync again when online.':'License verified.',true)}syncQuickExport();renderAll();renderTrial()}
function hideProWelcome(){const welcome=$('#pro-welcome');if(welcome.classList.contains('hide')||welcome.classList.contains('is-leaving'))return;clearTimeout(proWelcomeTimer);welcome.classList.remove('is-visible');welcome.classList.add('is-leaving');setTimeout(()=>{welcome.classList.add('hide');welcome.classList.remove('is-leaving');const focusTarget=isProActive?$('#transfer-pro'):$('#activate-pro');if(focusTarget&&!focusTarget.closest('.hide'))focusTarget.focus()},320)}
function showProWelcome(){const welcome=$('#pro-welcome');closeLicenseTransfer();clearTimeout(proWelcomeTimer);welcome.classList.remove('hide','is-leaving');void welcome.offsetWidth;welcome.classList.add('is-visible');proWelcomeTimer=setTimeout(hideProWelcome,7000);setTimeout(()=>{if(welcome.classList.contains('is-visible'))$('#dismiss-pro-welcome').focus()},620)}
async function activateLicense(){if(licenseBusy||trialBusy)return;const key=$('#license-key-input').value.trim().toUpperCase();if(!/^PPL(?:-[A-Z0-9]{5}){5}$/.test(key)){licenseMessage('Enter a valid PPL license key.');return}licenseButtons(true);licenseMessage('Activating this installation…');try{const id=await installationId(),result=await api('/v1/license/activate',{licenseKey:key,installationId:id,extensionVersion:chrome.runtime.getManifest().version});if(!await verifyEntitlement(result.entitlement,id))throw new Error('Invalid entitlement.');await storageSet({[LICENSE_KEY]:key,[ENTITLEMENT_KEY]:result.entitlement,[LICENSE_META_KEY]:result.license});applyProState(true,result.license,false,'lifetime',result.entitlement.expiresAt);showProWelcome()}catch(error){licenseMessage(({license_not_found:'That license key could not be found.',activation_limit_reached:'This key is already active on three installations.'})[error.code]||error.message)}finally{licenseButtons(false)}}
async function validateLicense(){const stored=await storageGet([LICENSE_KEY,INSTALLATION_ID_KEY,ENTITLEMENT_KEY,LICENSE_META_KEY]),key=stored[LICENSE_KEY];if(typeof key!=='string'){applyProState(false);await restoreTrial();return}$('#license-key-input').value=key;const id=await installationId(),cached=await verifyEntitlement(stored[ENTITLEMENT_KEY],id);if(cached)applyProState(true,stored[LICENSE_META_KEY],true,'lifetime',Math.min(cached.exp,stored[ENTITLEMENT_KEY].expiresAt));await consumePendingCommand();try{const result=await api('/v1/license/validate',{licenseKey:key,installationId:id,extensionVersion:chrome.runtime.getManifest().version});if(!await verifyEntitlement(result.entitlement,id))throw new Error('Invalid entitlement.');await storageSet({[ENTITLEMENT_KEY]:result.entitlement,[LICENSE_META_KEY]:result.license});applyProState(true,result.license,false,'lifetime',result.entitlement.expiresAt)}catch(error){if(cached&&(!error.status||error.status>=500))return;await storageRemove([LICENSE_KEY,ENTITLEMENT_KEY,LICENSE_META_KEY]);applyProState(false);licenseMessage('This installation needs to be activated again.');await restoreTrial()}}
function closeLicenseTransfer(){$('#transfer-license-modal').classList.add('hide')}
async function openLicenseTransfer(){const stored=await storageGet(LICENSE_KEY),key=stored[LICENSE_KEY];if(!key){licenseMessage('The saved license key could not be found.');return}$('#transfer-license-key').textContent=key;$('#transfer-license-message').textContent='';$('#transfer-license-message').classList.add('hide');$('#copy-transfer-license').textContent='Copy';$('#confirm-transfer').textContent='Confirm transfer';$('#confirm-transfer').disabled=false;$('#transfer-license-modal').classList.remove('hide');$('#copy-transfer-license').focus()}
async function copyTransferLicense(){const key=$('#transfer-license-key').textContent;try{await navigator.clipboard.writeText(key);$('#copy-transfer-license').textContent='Copied'}catch{const selection=window.getSelection(),range=document.createRange();range.selectNodeContents($('#transfer-license-key'));selection.removeAllRanges();selection.addRange(range);$('#copy-transfer-license').textContent='Selected'}}
async function confirmLicenseTransfer(){const confirm=$('#confirm-transfer'),message=$('#transfer-license-message');licenseButtons(true);confirm.disabled=true;confirm.textContent='Transferring…';message.classList.add('hide');try{const stored=await storageGet([LICENSE_KEY,INSTALLATION_ID_KEY]);await api('/v1/license/deactivate',{licenseKey:stored[LICENSE_KEY],installationId:stored[INSTALLATION_ID_KEY]});await storageRemove([LICENSE_KEY,ENTITLEMENT_KEY,LICENSE_META_KEY]);$('#license-key-input').value='';closeLicenseTransfer();applyProState(false);await restoreTrial();licenseMessage('Transfer ready. Activate the copied key on your other device.',true)}catch(error){message.textContent=error.message;message.classList.remove('hide')}finally{licenseButtons(false);confirm.disabled=false;confirm.textContent='Confirm transfer'}}

function renderTrial(){
    const paid=isProActive&&proPlan!=='trial';
    $('#trial-card').classList.toggle('hide',!trialState||paid);
    if(!trialState||paid)return;
    const active=isProActive&&proPlan==='trial',cancelled=trialState.status==='cancelled';
    const ended=cancelled||trialState.status==='expired';
    const remaining=Math.max(0,(trialState.expiresAt||0)*1000-Date.now());
    const days=Math.ceil(remaining/86400000);
    $('#trial-title').textContent=active?'All yours. Try it out.':cancelled?'Your trial is cancelled.':ended?'Your trial has ended.':'Try every Pro tool.';
    $('#trial-badge').textContent=active?(days>1?`${days} days left`:'Less than a day left'):ended?'Free plan':'14 days free';
    $('#trial-description').textContent=active
        ?`Every Pro tool is unlocked until ${new Date(trialState.expiresAt*1000).toLocaleString(undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})}.`
        :ended?'Your palettes and folders are safe. Get lifetime Pro to use every tool again.':'Unlimited palettes, color tools and advanced exports. All yours to explore for 14 days.';
    $('#trial-note').classList.toggle('hide',ended);
    const progress=$('#trial-progress');
    progress.classList.toggle('hide',!active);
    const percent=Math.max(0,Math.min(100,remaining/((trialState.expiresAt-trialState.startedAt)*1000)*100))||0;
    progress.setAttribute('aria-valuenow',String(Math.round(percent)));
    progress.firstElementChild.style.width=`${percent}%`;
    $('#start-trial').classList.toggle('hide',active||ended);
    $('#cancel-trial').classList.toggle('hide',!active);
}
function applyTrial(result,payload){
    // Network responses arriving after a purchase must never replace lifetime access.
    if(isProActive&&proPlan==='lifetime')return;
    trialState=payload?{...result.trial,status:'active',expiresAt:payload.exp,startedAt:payload.startedAt}:result.trial;
    applyProState(!!payload,null,false,'trial',payload?.exp||0);
    licenseMessage();
}
function checkAccessExpiry(){
    if(!isProActive||!proValidUntil||proValidUntil>Date.now()/1000)return;
    const wasTrial=proPlan==='trial';
    if(wasTrial&&trialState)trialState={...trialState,status:'expired'};
    applyProState(false);
    if(wasTrial)$('#trial-message').textContent='Your trial has ended. Your saved work is still here.';
}
async function syncStoredAccess(){
    const refreshId=++accessRefreshId;
    const stored=await storageGet([INSTALLATION_ID_KEY,ENTITLEMENT_KEY,LICENSE_META_KEY,TRIAL_KEY]);
    const id=stored[INSTALLATION_ID_KEY];
    const paid=await verifyEntitlement(stored[ENTITLEMENT_KEY],id);
    const result=stored[TRIAL_KEY];
    const trial=result?.trial?.status==='active'?await verifyEntitlement(result.entitlement,id,true):null;
    if(refreshId!==accessRefreshId)return;
    if(paid){applyProState(true,stored[LICENSE_META_KEY],false,'lifetime',paid.exp);return}
    if(result?.trial){
        // An invalid/expired cached token never grants access, even if metadata says active.
        proPlan=null;
        applyTrial({trial:{...result.trial,status:!trial&&result.trial.status==='active'?'expired':result.trial.status}},trial);
    }else applyProState(false);
}
async function verifyTrialResult(result,id){
    if(result?.trial?.product!==PALETTE_PRODUCT||!['eligible','active','expired','cancelled'].includes(result.trial.status))throw new Error('Could not verify your trial. Please try again.');
    const payload=result.trial.status==='active'?await verifyEntitlement(result.entitlement,id,true):null;
    if(result.trial.status==='active'&&!payload||result.trial.status!=='active'&&result.entitlement)throw new Error('Could not verify your trial. Please try again.');
    return payload;
}
async function restoreTrial(){
    const id=await installationId();
    await syncStoredAccess();
    if(isProActive&&proPlan==='lifetime')return;
    const revision=trialRevision;
    try{
        const result=await api('/v1/trial/status',{installationId:id});
        const payload=await verifyTrialResult(result,id);
        if(revision!==trialRevision)return;
        await storageSet({[TRIAL_KEY]:result});
        applyTrial(result,payload);
    }catch(error){
        // Offline access lasts only until the signed deadline. Status never starts a trial.
        checkAccessExpiry();
        if(!isProActive&&trialState)$('#trial-message').textContent=error.code==='trial_unavailable'?'Trials are temporarily unavailable. Please try again later.':'Connect to the internet to check your trial.';
    }
}
async function startTrial(){
    if(trialBusy||licenseBusy||isProActive)return;
    trialBusy=true;
    const revision=++trialRevision;
    $('#start-trial').disabled=true;
    $('#start-trial').textContent='Starting your trial…';
    $('#trial-message').textContent='';
    try{
        const id=await installationId(),result=await api('/v1/trial/start',{installationId:id});
        const payload=await verifyTrialResult(result,id);
        if(revision!==trialRevision)return;
        await storageSet({[TRIAL_KEY]:result});
        applyTrial(result,payload);
        if(payload){showToast('Your 14-day Pro trial is ready.',true);$('#get-pro').focus()}
    }catch(error){$('#trial-message').textContent=error.message||'Could not start your trial. Please try again.'}
    finally{trialBusy=false;$('#start-trial').disabled=licenseBusy;$('#start-trial').textContent='Start my 14-day trial'}
}
async function cancelTrial(){
    if(trialBusy||licenseBusy||proPlan!=='trial')return;
    trialBusy=true;
    ++trialRevision;
    $('#cancel-trial').disabled=true;
    $('#trial-message').textContent='Ending your trial…';
    try{
        const id=await installationId(),result=await api('/v1/trial/cancel',{installationId:id});
        await verifyTrialResult(result,id);
        if(result.trial.status!=='cancelled')throw new Error('Could not end your trial. Please try again.');
        await storageSet({[TRIAL_KEY]:result});
        applyTrial(result,null);
        $('#trial-message').textContent='Trial ended. This installation cannot start another trial.';
        $('#get-pro').focus();
    }catch(error){$('#trial-message').textContent=error.message||'Could not end your trial. Please try again.'}
    finally{trialBusy=false;$('#cancel-trial').disabled=licenseBusy}
}


function switchView(name){
    dropdowns.close();
    const views=$$('.workspace-view');
    const previous=$('.workspace-view.active');
    const next=views.find(view=>view.dataset.view===name);
    if(!next)return;
    if(previous!==next){
        const settings=name==='settings'||previous?.dataset.view==='settings';
        next.dataset.enter=settings?'vertical':views.indexOf(previous)<views.indexOf(next)?'right':'left';
        previous?.classList.remove('active');
        next.classList.add('active');
    }
    const nav=$('.workspace-nav');
    $$('.nav-item').forEach((button,index)=>{
        const active=button.dataset.viewTarget===name;
        button.classList.toggle('active',active);
        if(active){
            button.setAttribute('aria-current','page');
            nav.style.setProperty('--tab',index);
        }else button.removeAttribute('aria-current');
    });
    const settingsActive=name==='settings',settingsButton=$('#settings-button');
    settingsButton.classList.toggle('active',settingsActive);
    settingsButton.setAttribute('aria-pressed',String(settingsActive));
    if(name==='extract')sampler.display();
    if(name==='accessibility')renderAccessibility();
    if(name==='export')renderExport();
    if(name==='create')renderGenerator();
    if(settingsActive){
        void renderKeyboardShortcuts();
        if(!isProActive&&!trialState&&!IS_LOCAL_PREVIEW)void restoreTrial();
    }
}
function requirePro(feature){checkAccessExpiry();if(isProActive)return true;switchView('settings');licenseMessage(`${feature} is included with Palette Pilot Pro.`);showToast(`${feature} is a Pro feature.`);return false}
function renderStrip(container,colors){
    container.replaceChildren();
    container.classList.toggle('empty',!colors.length);
    container.style.setProperty('--swatch-count',colors.length);
    if(!colors.length){
        container.innerHTML='<span>No colors saved yet.</span>';
        return;
    }
    colors.forEach(color=>{
        const el=document.createElement('button');
        el.type='button';
        el.className='strip-color';
        el.style.backgroundColor=color;
        el.style.color=bestText(color);
        el.dataset.color=color;
        el.setAttribute('aria-label','Copy '+color);
        el.addEventListener('click',()=>copy(color));
        container.append(el);
    });
}
function colorPopup(color,source,onEdit){
    if($('.color-popup-backdrop'))return;
    let popupColor=color;
    const colorValues=()=>[['HEX',popupColor],['RGB',hexToRgb(popupColor)],['HSL',hexToHsl(popupColor)],['OKLCH',hexToOklch(popupColor)]],backdrop=document.createElement('div');
    const values=colorValues();
    backdrop.className='color-popup-backdrop';
    backdrop.innerHTML=`<section class="color-popup" role="dialog" aria-modal="true" aria-labelledby="color-popup-title"><div class="popup-heading"><div><small>Color details</small><h2 id="color-popup-title"><button type="button" class="popup-name" title="Copy color name"><span></span><svg aria-hidden="true"><use href="#Copy"></use></svg></button></h2></div><button class="popup-close" type="button" aria-label="Close color details"><svg><use href="#icon-close"></use></svg></button></div><button type="button" class="popup-swatch" aria-haspopup="dialog" data-color-editor="Edit color" style="background:${color}" title="Edit ${color}" value="${color}" aria-label="Edit selected color"><span class="popup-color-code" style="color:${bestText(color)}">${color}</span><span class="popup-edit-label" style="color:${bestText(color)}">Edit color</span></button><div class="popup-values">${values.map(([label,value])=>`<button type="button" title="Copy ${label}"><small>${label}</small><strong>${value}</strong><span>Copy</span></button>`).join('')}</div><p class="popup-hint">Click the preview to edit, or choose any value to copy.</p></section>`;
    const name=$('.popup-name',backdrop);
    const updateName=()=>{
        const label=smartColorName(popupColor);
        $('span',name).textContent=label;
        name.setAttribute('aria-label','Copy name '+label);
    };
    updateName();
    name.onclick=()=>copy(smartColorName(popupColor));
    const shell=$('.app-shell');
    const closePopup=async()=>{
        if(backdrop.inert)return;
        backdrop.inert=true;
        document.removeEventListener('keydown',closeOnEscape);
        try {
            await animateColorPopup(backdrop,source,true);
        } finally {
            backdrop.remove();
            shell.inert=false;
            source?.focus({preventScroll:true});
        }
    };
    backdrop.querySelector('.popup-close').onclick=closePopup;
    backdrop.onclick=event=>{if(event.target===backdrop)closePopup()};
    const valueButtons=$$('.popup-values button',backdrop);
    valueButtons.forEach((button,index)=>button.onclick=()=>copy(colorValues()[index][1]));
    $('.popup-swatch',backdrop).oninput=event=>{
        popupColor=normalizeHex(event.target.value);
        updateName();
        if(onEdit)onEdit(popupColor);
        else picker.select(popupColor);
        const swatch=$('.popup-swatch',backdrop),code=$('.popup-color-code',backdrop),edit=$('.popup-edit-label',backdrop),textColor=bestText(popupColor),nextValues=colorValues();
        swatch.style.background=popupColor;
        code.textContent=popupColor;
        code.style.color=textColor;
        edit.style.color=textColor;
        swatch.title=`Edit ${popupColor}`;
        valueButtons.forEach((button,index)=>$('strong',button).textContent=nextValues[index][1]);
    };
    const closeOnEscape=event=>{if(event.key==='Escape')closePopup()};
    document.addEventListener('keydown',closeOnEscape);
    document.body.append(backdrop);
    shell.inert=true;
    backdrop.querySelector('.popup-close').focus({preventScroll:true});
    void animateColorPopup(backdrop,source);
}
function renderHistory(){
    const colors=recentColors(),list=$('#recent-colors');
    $('#empty-history').classList.toggle('hide',colors.length>0);
    list.classList.toggle('hide',!colors.length);
    list.innerHTML=colors.slice().reverse().map(c=>
        `<button class="swatch" style="--color:${c}" data-color="${c}" title="${smartColorName(c)} · ${c}" aria-label="Color details for ${c}"></button>`
    ).join('');
}
function renderFolderOptions(){const current=$('#folder-filter').value||'all',options=state.folders.map(f=>`<option value="${f.id}">${escapeHtml(f.name)}</option>`).join('');$('#folder-filter').innerHTML=`<option value="all">All folders</option><option value="favorites">★ Favorites</option>${options}`;if([...$('#folder-filter').options].some(o=>o.value===current))$('#folder-filter').value=current;$('#palette-folder').innerHTML=options}
function escapeHtml(s){return String(s).replace(/[&<>'"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]))}
function renderLibrary(){
    renderFolderOptions();
    const filter=$('#folder-filter').value||'all',
        palettes=state.palettes.filter(p=>filter==='all'||filter==='favorites'&&p.favorite||p.folderId===filter),
        root=$('#palette-library');
    updatePaletteHistoryControls();
    if(!palettes.length){root.innerHTML=`<div class="library-empty">${filter==='favorites'?'No favorite palettes yet. Star one to keep it close.':'No palettes here yet. Save recent colors or create a new palette.'}</div>`;return}
    root.innerHTML=palettes.map(p=>`<article class="palette-card${p.favorite?' favorite':''}" data-id="${p.id}" draggable="${isProActive}"><div class="palette-card-head"><div class="palette-card-title"><button class="favorite-button" data-action="favorite" type="button" aria-label="${p.favorite?'Remove from':'Add to'} favorites" aria-pressed="${!!p.favorite}" title="${p.favorite?'Remove from':'Add to'} favorites">${p.favorite?'★':'☆'}</button><div><h3>${escapeHtml(p.name)}</h3><small>${escapeHtml(state.folders.find(f=>f.id===p.folderId)?.name||'My Palettes')} · ${p.colors.length} colors</small></div></div><div class="palette-card-actions"><button data-action="load" type="button">Use</button><button data-action="edit" type="button">Edit</button><button data-action="delete" type="button">Delete</button><span class="drag-handle" aria-hidden="true" title="Drag to reorder">⋮⋮</span></div></div><div class="palette-mini-strip"></div></article>`).join('');
    $$('.palette-mini-strip',root).forEach((strip,index)=>renderStrip(strip,palettes[index].colors));
}
function paletteEditorColors(){return uniqueColors($('#palette-colors').value.split(/[\s,]+/))}
function renderPaletteEditorColors(colors=paletteEditorColors()){$('#palette-colors').value=colors.join(', ');$('#palette-color-chips').innerHTML=colors.length?colors.map((color,index)=>`<button class="palette-color-chip" data-color-index="${index}" draggable="true" type="button" style="--chip-color:${color}" title="Drag to reorder · Click to remove ${color}" aria-label="Remove ${color}"><span>×</span></button>`).join(''):'<small class="palette-colors-empty">Add your first color</small>'}
function reorderPalette(draggedId,targetId){if(!isProActive||!draggedId||draggedId===targetId)return;const from=state.palettes.findIndex(p=>p.id===draggedId),to=state.palettes.findIndex(p=>p.id===targetId);if(from<0||to<0)return;rememberPaletteState();const [palette]=state.palettes.splice(from,1);state.palettes.splice(to,0,palette);saveState();renderAll();showToast('Palette order updated.',true)}
function reorderEditorColor(from,to){const colors=paletteEditorColors();if(from===null||from===to||!colors[from]||!colors[to])return;const [color]=colors.splice(from,1);colors.splice(to,0,color);renderPaletteEditorColors(colors)}
function openPaletteEditor(palette=null,draft=null){
    if(!palette&&state.palettes.length&&!isProActive){
        requirePro('Unlimited named palettes');
        return;
    }
    if(draft){
        switchView('library');
        $('#folder-filter').value='all';
        renderLibrary();
    }
    $('#palette-editor').classList.remove('hide');
    $('#palette-id').value=palette?.id||'';
    $('#palette-name').value=palette?.name||draft?.name||'';
    renderPaletteEditorColors(palette?.colors||draft?.colors||currentColors());
    $('#palette-folder').value=palette?.folderId||state.folders[0].id;
    dropdowns.sync($('#palette-folder'));
    $('#palette-name').focus();
    if(draft)$('#palette-name').select();
}
function savePaletteFromEditor(event){event.preventDefault();const id=$('#palette-id').value,name=$('#palette-name').value.trim(),colors=uniqueColors($('#palette-colors').value.split(/[\s,]+/));if(!name||!colors.length){showToast('Add a palette name and at least one HEX color.');return}rememberPaletteState();if(id){const p=paletteById(id);Object.assign(p,{name,colors,folderId:$('#palette-folder').value})}else{const p={id:uid('palette'),name,colors,folderId:$('#palette-folder').value,favorite:false};state.palettes.push(p);state.activePaletteId=p.id}saveState();$('#palette-editor').classList.add('hide');renderAll();showToast('Palette saved.',true)}
function saveRecentAsPalette(){const colors=recentColors();if(!colors.length){showToast('Pick some colors first.');return}rememberPaletteState();let palette=paletteById(state.activePaletteId)||state.palettes[0];if(!palette){palette={id:uid('palette'),name:'My Palette',folderId:state.folders[0].id,colors:[...colors],favorite:false};state.palettes.push(palette);state.activePaletteId=palette.id}else palette.colors=uniqueColors([...palette.colors,...colors]);saveState();renderAll();showToast('Recent colors saved.',true)}
function startFolderEditor(){if(!requirePro('Unlimited folders'))return;if($('.folder-editor'))return;const form=document.createElement('form');form.className='folder-editor compact-form content-card';form.innerHTML='<label>Folder name<input type="text" maxlength="40" placeholder="Brand projects" required></label><div class="form-actions"><button class="small-button" type="submit">Save folder</button><button class="outline-button" type="button">Cancel</button></div>';form.onsubmit=e=>{e.preventDefault();const name=$('input',form).value.trim();if(name){rememberPaletteState();state.folders.push({id:uid('folder'),name});saveState();form.remove();renderLibrary()}};$('.outline-button',form).onclick=()=>form.remove();$('.folder-toolbar').after(form);$('input',form).focus()}

function shades(base){const list=[];for(let i=5;i>=1;i--)list.push(mix(base,'#FFFFFF',i/6));list.push(base);for(let i=1;i<=5;i++)list.push(mix(base,'#000000',i/6));return uniqueColors(list)}
function harmonies(base,type){const [h,s,l]=rgbToHslValues(...hexRgb(base));const map={complementary:[0,180],analogous:[-30,0,30],triadic:[0,120,240],split:[0,150,210],tetradic:[0,90,180,270]};return map[type].map(d=>hslToHex((h+d+360)%360,s,l))}
function themeColors(base,dark=false){const [h,s]=rgbToHslValues(...hexRgb(base));return dark?[hslToHex(h,Math.min(s,35),6),hslToHex(h,Math.min(s,30),12),'#FFFFFF',base,mix(base,'#FFFFFF',.28),hslToHex((h+45)%360,80,62)]:['#FFFFFF',hslToHex(h,Math.min(s,22),96),'#17000A',base,mix(base,'#000000',.18),hslToHex((h+45)%360,80,48)]}
function orderedGradientStops(){return [...gradientStops].sort((a,b)=>a.position-b.position)}
function selectedGradientStop(){return gradientStops.find(stop=>stop.id===selectedGradientStopId)||gradientStops[0]}
function gradientStopList(){return orderedGradientStops().map(stop=>`${stop.color} ${stop.position}%`).join(', ')}
function gradientSnapshot(){return JSON.stringify({stops:gradientStops,selectedGradientStopId,gradientType,gradientAngle})}
function rememberGradientState(){const snapshot=gradientSnapshot();if(gradientUndoStack.at(-1)!==snapshot)gradientUndoStack.push(snapshot);if(gradientUndoStack.length>50)gradientUndoStack.shift();gradientRedoStack.length=0}
function beginGradientEdit(){if(gradientEditActive)return;rememberGradientState();gradientEditActive=true}
function endGradientEdit(){gradientEditActive=false}
function restoreGradientState(from,to,label){if(!from.length)return;to.push(gradientSnapshot());const snapshot=JSON.parse(from.pop());gradientStops=snapshot.stops;selectedGradientStopId=snapshot.selectedGradientStopId;gradientType=snapshot.gradientType;gradientAngle=snapshot.gradientAngle;gradientEditActive=false;renderGenerator();showToast(label,true)}
function undoGradientChange(){restoreGradientState(gradientUndoStack,gradientRedoStack,'Gradient change undone.')}
function redoGradientChange(){restoreGradientState(gradientRedoStack,gradientUndoStack,'Gradient change restored.')}
function focusSelectedGradientStop(){requestAnimationFrame(()=>document.querySelector(`.gradient-stop-handle[data-stop-id="${selectedGradientStopId}"]`)?.focus())}
function removeGradientStop(id=selectedGradientStopId,remember=true){if(gradientStops.length<=2)return false;const ordered=orderedGradientStops(),index=ordered.findIndex(stop=>stop.id===id),next=ordered[index-1]||ordered[index+1];if(remember)rememberGradientState();gradientStops=gradientStops.filter(stop=>stop.id!==id);selectedGradientStopId=next?.id||gradientStops[0].id;renderGenerator();focusSelectedGradientStop();return true}
function gradientCss(){const stops=gradientStopList();if(gradientType==='radial')return`radial-gradient(circle at center, ${stops})`;if(gradientType==='conic')return`conic-gradient(from ${gradientAngle}deg at center, ${stops})`;return`linear-gradient(${gradientAngle}deg, ${stops})`}
function gradientColorAt(position){const stops=orderedGradientStops();if(position<=stops[0].position)return stops[0].color;if(position>=stops.at(-1).position)return stops.at(-1).color;const after=stops.find(stop=>stop.position>=position),before=stops[stops.indexOf(after)-1],range=after.position-before.position||1;return mix(before.color,after.color,(position-before.position)/range)}
function renderGradientControls(){
    const stops=orderedGradientStops(),selected=selectedGradientStop();
    $('#gradient-type').value=gradientType;
    dropdowns.sync($('#gradient-type'));
    $('#gradient-angle').value=gradientAngle;
    $('#gradient-angle-number').value=gradientAngle;
    $('#gradient-angle-control').classList.toggle('is-muted',gradientType==='radial');
    $('#gradient-track').style.background=`linear-gradient(90deg, ${gradientStopList()})`;
    $('#gradient-stop-handles').innerHTML=stops.map(stop=>`<button class="gradient-stop-handle${stop.id===selected.id?' selected':''}" data-stop-id="${stop.id}" type="button" style="left:${stop.position}%;--stop-color:${stop.color}" aria-label="${stop.color} at ${stop.position}%" title="${stop.color} · ${stop.position}%"></button>`).join('');
    setColorWell($('#gradient-stop-color'),selected.color);
    $('#gradient-stop-value').textContent=selected.color;
    $('#gradient-stop-position').value=selected.position;
    $('#remove-gradient-stop').disabled=gradientStops.length<=2;
}
function renderGenerator(){
    $$('#generator-tabs button').forEach(button=>{
        const active=button.dataset.generator===generatorMode;
        button.classList.toggle('active',active);
        button.setAttribute('aria-pressed',String(active));
    });
    showRandomPalette(generatorMode==='random');
    if(generatorMode==='random')return;
    const base=normalizeHex($('#lab-color').value);$('#lab-color-value').textContent=base;$('#harmony-options').classList.toggle('hide',generatorMode!=='harmony');$('#gradient-options').classList.toggle('hide',generatorMode!=='gradient');const root=$('#generator-preview');if(generatorMode==='shades'){generatedColors=shades(base);$('#generator-title').textContent='Shades & Tints';root.innerHTML=`<div class="shade-grid">${generatedColors.map(c=>`<button class="shade" style="background:${c};color:${bestText(c)}"><span>${c}</span></button>`).join('')}</div>`}else if(generatorMode==='harmony'){generatedColors=harmonies(base,$('#harmony-type').value);$('#generator-title').textContent='Color Harmony';root.innerHTML=`<div class="large-swatches">${generatedColors.map(c=>`<button class="large-swatch" style="background:${c};color:${bestText(c)}"><span>${c}</span></button>`).join('')}</div>`}else if(generatorMode==='gradient'){renderGradientControls();generatedColors=uniqueColors(orderedGradientStops().map(stop=>stop.color));$('#generator-title').textContent='Gradient Builder';const css=gradientCss();root.innerHTML=`<div class="gradient-preview" style="background:${css}"><div class="gradient-code"><code>${escapeHtml(css)}</code><button data-copy-gradient type="button" aria-label="Copy gradient CSS"><svg><use href="#icon-copy"></use></svg><span>Copy</span></button></div></div>`}else{const light=themeColors(base),dark=themeColors(base,true);generatedColors=uniqueColors([...light,...dark]);$('#generator-title').textContent='Light & Dark Themes';root.innerHTML=`<div class="theme-pair">${[['Light',light],['Dark',dark]].map(([name,colors])=>`<div class="theme-card" style="background:${colors[0]};color:${colors[2]}"><h3>${name}</h3>${['Background','Surface','Text','Primary','Secondary','Accent'].map((n,i)=>`<div class="theme-token"><span>${n}</span><i style="background:${colors[i]}"></i></div>`).join('')}</div>`).join('')}</div>`}}
function addGenerated(){if(!requirePro('Color generation'))return;rememberPaletteState();let p=paletteById(state.activePaletteId)||state.palettes[0];if(!p){p={id:uid('palette'),name:'Generated Palette',folderId:state.folders[0].id,colors:[],favorite:false};state.palettes.push(p);state.activePaletteId=p.id}p.colors=uniqueColors([...p.colors,...generatedColors]);saveState();renderAll();showToast('Generated colors added.',true)}

function pageColorExtractor(){const toHex=value=>{if(!value||value==='transparent'||/^rgba\([^)]*,\s*0(?:\.0+)?\s*\)$/i.test(value))return null;const m=value.match(/rgba?\((\d+)[, ]+(\d+)[, ]+(\d+)/);return m?`#${[m[1],m[2],m[3]].map(n=>(+n).toString(16).padStart(2,'0')).join('')}`.toUpperCase():/^#[0-9a-f]{6}$/i.test(value)?value.toUpperCase():null},counts=new Map(),add=value=>{const hex=toHex(value);if(hex)counts.set(hex,(counts.get(hex)||0)+1)},elements=[...document.querySelectorAll('*')].slice(0,2500);for(const element of elements){const s=getComputedStyle(element);['color','backgroundColor','borderTopColor','borderRightColor','borderBottomColor','borderLeftColor','outlineColor'].forEach(p=>add(s[p]))}const root=getComputedStyle(document.documentElement),tokens=[];for(let i=0;i<root.length;i++){const name=root[i];if(name.startsWith('--')){const value=root.getPropertyValue(name).trim(),hex=toHex(value);if(hex){tokens.push({name,value:hex});add(hex)}}}return{colors:[...counts].sort((a,b)=>b[1]-a[1]).slice(0,12).map(([color])=>color),tokens:tokens.slice(0,30),title:document.title}}
async function extractPage(){if(!requirePro('Page palette extraction'))return;const request=sampler.beginRequest();try{showToast('Analyzing the current page…');const [tab]=await chrome.tabs.query({active:true,currentWindow:true});if(!tab?.id||!/^https?:/.test(tab.url||''))throw new Error('Open Palette Pilot from the toolbar on the page you want to extract.');const [{result}]=await chrome.scripting.executeScript({target:{tabId:tab.id},func:pageColorExtractor});if(!isProActive||!sampler.isCurrent(request))return;extractedColors=uniqueColors(result.colors);extractedTokens=result.tokens||[];sampler.showPage(`Page · ${result.title}`)}catch(error){showToast(error.message||'Could not extract this page.')}}
function imageFromTransfer(transfer){const item=[...(transfer?.items||[])].find(entry=>entry.kind==='file'&&entry.type.startsWith('image/'));return item?.getAsFile()||[...(transfer?.files||[])].find(file=>file.type.startsWith('image/'))||null}
function saveExtraction(){if(!extractedColors.length||!requirePro('Palette extraction'))return;const p={id:uid('palette'),name:'Extracted Palette',folderId:state.folders[0].id,colors:uniqueColors(extractedColors),favorite:false};rememberPaletteState();state.palettes.push(p);state.activePaletteId=p.id;saveState();renderAll();showToast('Extracted palette saved.',true)}

function renderBasicContrast(){let fg=normalizeHex($('#foreground-hex').value),bg=normalizeHex($('#background-hex').value);if(!validHex(fg))fg='#FFFFFF';if(!validHex(bg))bg='#5A042B';setColorWell($('#foreground-color'),fg);setColorWell($('#background-color'),bg);const ratio=contrast(fg,bg);$('#contrast-sample').style.cssText=`color:${fg};background:${bg}`;const checks=[['AA text',ratio>=4.5],['AA large',ratio>=3],['AAA text',ratio>=7],['AAA large',ratio>=4.5]];$('#contrast-score').innerHTML=`<div class="score-ratio"><strong>${ratio.toFixed(2)}:1</strong><small>contrast</small></div>${checks.map(([n,p])=>`<div class="score-badge ${p?'pass':'fail'}"><strong>${p?'Pass':'Fail'}</strong><small>${n}</small></div>`).join('')}`}
function simulate(hex,mode){const [r,g,b]=hexRgb(hex),mat={protanopia:[[.567,.433,0],[.558,.442,0],[0,.242,.758]],deuteranopia:[[.625,.375,0],[.7,.3,0],[0,.3,.7]],tritanopia:[[.95,.05,0],[0,.433,.567],[0,.475,.525]],achromatopsia:[[.299,.587,.114],[.299,.587,.114],[.299,.587,.114]]}[mode];return rgbHex(...mat.map(row=>row[0]*r+row[1]*g+row[2]*b))}
function renderAccessibility(){renderBasicContrast();const colors=currentColors().slice(0,8),matrix=$('#contrast-matrix');if(!colors.length){matrix.innerHTML='<div class="empty-state">Save or pick colors to build a contrast matrix.</div>'}else matrix.innerHTML=colors.map(bg=>`<div class="matrix-row">${colors.map(fg=>{const ratio=contrast(fg,bg);return`<div class="matrix-cell" style="background:${bg};color:${fg}" title="${fg} on ${bg}: ${ratio.toFixed(2)}">${ratio.toFixed(1)}</div>`}).join('')}</div>`).join('');const mode=$('#vision-mode').value,source=colors.length?colors:['#FF006A','#5A042B','#FFFFFF'];$('#vision-preview').innerHTML=`<div class="vision-row"><small>Original</small><div class="vision-strip">${source.map(c=>`<span style="background:${c}"></span>`).join('')}</div></div><div class="vision-row"><small>${mode[0].toUpperCase()+mode.slice(1)}</small><div class="vision-strip">${source.map(c=>`<span style="background:${simulate(c,mode)}"></span>`).join('')}</div></div>`}

function colorDetails(colors){return colors.map((hex,i)=>({name:`color-${i+1}`,hex,rgb:hexToRgb(hex),hsl:hexToHsl(hex),oklch:hexToOklch(hex)}))}
function textExport(name,colors,format){const d=colorDetails(colors),slug=name.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')||'palette';if(format==='txt')return{blob:new Blob([`${name}\n\n${d.map(c=>`${c.hex} · ${c.rgb} · ${c.hsl} · ${c.oklch}`).join('\n')}\n`],{type:'text/plain'}),ext:'txt'};if(format==='css')return{blob:new Blob([`:root {\n${d.map(c=>`  --${slug}-${c.name}: ${c.hex};`).join('\n')}\n}\n`],{type:'text/css'}),ext:'css'};if(format==='csv')return{blob:new Blob([`name,hex,rgb,hsl,oklch\n${d.map(c=>`${c.name},${c.hex},"${c.rgb}","${c.hsl}","${c.oklch}"`).join('\n')}`],{type:'text/csv'}),ext:'csv'};if(format==='scss')return{blob:new Blob([d.map(c=>`$${slug}-${c.name}: ${c.hex};`).join('\n')+'\n'],{type:'text/x-scss'}),ext:'scss'};if(format==='tailwind')return{blob:new Blob([`export default {\n  theme: {\n    extend: {\n      colors: {\n        '${slug}': {\n${d.map((c,i)=>`          ${i+1}00: '${c.hex}',`).join('\n')}\n        }\n      }\n    }\n  }\n};\n`],{type:'text/javascript'}),ext:'js'};return{blob:new Blob([JSON.stringify({name,colors:d,semanticTokens:state.semanticTokens},null,2)],{type:'application/json'}),ext:'json'}}
function svgExport(name,colors){const width=800,height=360,sw=width/colors.length,rects=colors.map((c,i)=>`<rect x="${i*sw}" y="90" width="${sw+1}" height="190" fill="${c}"/><text x="${i*sw+sw/2}" y="315" text-anchor="middle" font-family="Arial" font-size="16" fill="#222">${c}</text>`).join('');return new Blob([`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect width="100%" height="100%" fill="white"/><text x="40" y="52" font-family="Arial" font-weight="700" font-size="28">${escapeHtml(name)}</text>${rects}</svg>`],{type:'image/svg+xml'})}
async function pngExport(name,colors){const canvas=document.createElement('canvas');canvas.width=1200;canvas.height=600;const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,1200,600);ctx.fillStyle='#17000A';ctx.font='bold 42px Arial';ctx.fillText(name,60,72);const w=1080/colors.length;colors.forEach((c,i)=>{ctx.fillStyle=c;ctx.fillRect(60+i*w,120,w+1,330);ctx.fillStyle='#17000A';ctx.font='20px Arial';ctx.textAlign='center';ctx.fillText(c,60+i*w+w/2,500)});return new Promise(resolve=>canvas.toBlob(resolve,'image/png'))}
function aseExport(colors){const blocks=colors.map((hex,i)=>{const name=`Color ${i+1}`,nameLen=name.length+1,len=2+nameLen*2+4+12+2,buf=new ArrayBuffer(6+len),v=new DataView(buf);v.setUint16(0,1);v.setUint32(2,len);v.setUint16(6,nameLen);[...name].forEach((c,j)=>v.setUint16(8+j*2,c.charCodeAt(0)));let o=8+(nameLen-1)*2;v.setUint16(o,0);o+=2;['R','G','B',' '].forEach((c,j)=>v.setUint8(o+j,c.charCodeAt(0)));o+=4;hexRgb(hex).forEach(n=>{v.setFloat32(o,n/255);o+=4});v.setUint16(o,2);return new Uint8Array(buf)}),total=12+blocks.reduce((s,b)=>s+b.length,0),out=new Uint8Array(total),v=new DataView(out.buffer);'ASEF'.split('').forEach((c,i)=>v.setUint8(i,c.charCodeAt(0)));v.setUint16(4,1);v.setUint16(6,0);v.setUint32(8,blocks.length);let o=12;blocks.forEach(b=>{out.set(b,o);o+=b.length});return new Blob([out],{type:'application/octet-stream'})}
function pdfExport(name,colors){const safe=name.normalize('NFKD').replace(/[^\x20-\x7E]/g,'').replace(/[()\\]/g,' '),parts=['q','1 1 1 rg','0 0 612 792 re f','Q','BT /F1 24 Tf 40 742 Td ('+safe+') Tj ET'];const w=532/colors.length;colors.forEach((c,i)=>{const [r,g,b]=hexRgb(c).map(v=>(v/255).toFixed(3));parts.push(`${r} ${g} ${b} rg ${(40+i*w).toFixed(2)} 400 ${w.toFixed(2)} 280 re f`);parts.push(`0 0 0 rg BT /F1 10 Tf ${(45+i*w).toFixed(2)} 370 Td (${c}) Tj ET`)});const stream=parts.join('\n'),objects=[`1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj`,`2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj`,`3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >> endobj`,`4 0 obj << /Length ${stream.length} >> stream\n${stream}\nendstream endobj`,`5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj`];let pdf='%PDF-1.4\n',offsets=[0];objects.forEach(o=>{offsets.push(pdf.length);pdf+=o+'\n'});const xref=pdf.length;pdf+=`xref\n0 ${objects.length+1}\n0000000000 65535 f \n${offsets.slice(1).map(o=>String(o).padStart(10,'0')+' 00000 n ').join('\n')}\ntrailer << /Size ${objects.length+1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;return new Blob([pdf],{type:'application/pdf'})}
function download(blob,filename){const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
async function exportPalette(format,sourceId=null){if(PRO_FORMATS.has(format)&&!requirePro(`${format.toUpperCase()} export`))return;const palette=sourceId?paletteById(sourceId):null,name=palette?.name||'Palette Pilot Colors',colors=palette?.colors||recentColors();if(!colors.length){showToast('Pick or save some colors first.');return}const slug=name.replace(/[^a-z0-9]+/gi,'-').replace(/^-|-$/g,'')||'PalettePilot';let blob,ext;if(['txt','css','csv','scss','tailwind','json'].includes(format)){({blob,ext}=textExport(name,colors,format))}else if(format==='svg'){blob=svgExport(name,colors);ext='svg'}else if(format==='png'){blob=await pngExport(name,colors);ext='png'}else if(format==='ase'){blob=aseExport(colors);ext='ase'}else{blob=pdfExport(name,colors);ext='pdf'}download(blob,`${slug}.${ext}`);showToast(`${format.toUpperCase()} export ready.`,true)}
function renderTokens(){
    const root=$('#semantic-tokens');
    root.innerHTML=TOKEN_NAMES.map(name=>`<label class="semantic-field"><button type="button" class="color-well" aria-haspopup="dialog" data-color-editor="Edit ${name}" data-token="${name}" aria-label="Edit ${name} token"></button><span>${name}</span></label>`).join('');
    $$('[data-token]',root).forEach(button=>{
        const name=button.dataset.token;
        const color=state.semanticTokens[name];
        setColorWell(button,validHex(color)?color:defaultState().semanticTokens[name]);
        button.oninput=()=>{
            state.semanticTokens[name]=button.value;
            saveState();
        };
    });
}
function renderExport(){
    const select=$('#export-palette'),active=state.activePaletteId||'';
    const selected=select.dataset.active===active?select.value:active;
    select.dataset.active=active;
    select.replaceChildren(new Option('Recent colors',''),...state.palettes.map(p=>new Option(p.name,p.id)));
    if(paletteById(selected))select.value=selected;
    const colors=paletteById(select.value)?.colors||recentColors();
    renderStrip($('#export-preview'),colors);
    $('#export-color-count').textContent=`${colors.length} color${colors.length===1?'':'s'}`;
    renderTokens();
}
function autoTokens(){if(!requirePro('Semantic color tokens'))return;const colors=paletteById($('#export-palette').value)?.colors||recentColors();if(!colors.length){showToast('Pick or save colors first.');return}const primary=colors[0],secondary=colors[1]||mix(primary,'#000',.25),accent=colors[2]||mix(primary,'#fff',.35);state.semanticTokens={...state.semanticTokens,primary,secondary,accent,background:mix(primary,'#000',.88),surface:mix(primary,'#000',.72),text:'#FFFFFF'};saveState();renderTokens();showToast('Semantic tokens mapped.',true)}
function renderAll(){renderHistory();renderLibrary();renderExport();renderAccessibility()}

function configureSidePanelButton(){
    const button=$('#open-side-panel');
    if(IS_SIDE_PANEL){
        button.classList.remove('pro-only','disabled');
        button.classList.add('side-panel-open');
        button.title='Close side-panel workspace';
        button.setAttribute('aria-label',button.title);
    }
}
async function toggleSidePanel(){try{const win=await chrome.windows.getCurrent();if(IS_SIDE_PANEL){if(typeof chrome.sidePanel.close==='function')await chrome.sidePanel.close({windowId:win.id});else window.close();return}if(!requirePro('Side-panel workspace'))return;await chrome.sidePanel.open({windowId:win.id})}catch{showToast(IS_SIDE_PANEL?'Could not close the side panel.':'Pin Palette Pilot and try opening the side panel again.')}}

const COMMAND_LABELS={'pick-color':'Pick a color','open-library':'Open Library','save-recent':'Save recent colors','open-export':'Open Export'};
function shortcutKeycaps(shortcut){if(!shortcut)return[];const value=String(shortcut).trim(),macLabels={Command:'⌘',Cmd:'⌘',MacCtrl:'⌃',Ctrl:'⌃',Option:'⌥',Alt:'⌥',Shift:'⇧'};if(IS_MAC&&/[⌘⇧⌥⌃]/.test(value))return(value.match(/[⌘⇧⌥⌃]|[^⌘⇧⌥⌃+]+/g)||[]).map(key=>key.trim()).filter(Boolean);return value.split('+').map(key=>IS_MAC?(macLabels[key]||key):key)}
async function renderKeyboardShortcuts(){
    const keys={
        'pick-color':IS_MAC?'Command+Shift+P':'Alt+Shift+P',
        'open-library':IS_MAC?'Command+Shift+L':'Alt+Shift+L',
        'save-recent':IS_MAC?'Command+Shift+S':'Alt+Shift+S',
        'open-export':IS_MAC?'Command+Shift+X':'Alt+Shift+E'
    };
    const defaults=Object.keys(COMMAND_LABELS).map(name=>({name,shortcut:keys[name]}));
    let commands=defaults;
    try{if(globalThis.chrome?.commands?.getAll){const assigned=await chrome.commands.getAll();commands=defaults.map(fallback=>assigned.find(command=>command.name===fallback.name)||fallback)}}catch{}
    $('#shortcut-platform').textContent=IS_MAC?'macOS':'Windows / Linux';
    $('#paste-shortcut').textContent=IS_MAC?'⌘ V':'Ctrl + V';
    $('#keyboard-shortcuts').innerHTML=commands.map(command=>{const keys=shortcutKeycaps(command.shortcut);return`<div class="shortcut-row"><span>${COMMAND_LABELS[command.name]}</span>${keys.length?`<span class="key-combo">${keys.map(key=>`<kbd>${escapeHtml(key)}</kbd>`).join('')}</span>`:'<span class="shortcut-unassigned">Unassigned</span>'}</div>`}).join('');
}
async function openShortcutSettings(){if(!requirePro('Global keyboard shortcuts'))return;const url=/Edg\//i.test(navigator.userAgent)?'edge://extensions/shortcuts':'chrome://extensions/shortcuts';try{await chrome.tabs.create({url})}catch{showToast(`Open ${url} to remap shortcuts.`)}}
async function performExtensionCommand(command){
    if(command==='pro-required'){requirePro('Global keyboard shortcuts');return}
    if(command==='picker-unavailable'){switchView('home');showToast('The screen picker could not start on this tab.');return}
    if(!requirePro('Global keyboard shortcuts'))return;
    const actions={'open-library':()=>switchView('library'),'save-recent':saveRecentAsPalette,'open-export':()=>switchView('export')};
    actions[command]?.();
}
async function consumePendingCommand(){
    if(!globalThis.chrome?.storage?.session)return;
    const stored=await chrome.storage.session.get(PENDING_COMMAND_KEY),pending=stored[PENDING_COMMAND_KEY];
    if(!pending)return;
    await chrome.storage.session.remove(PENDING_COMMAND_KEY);
    if(typeof pending.createdAt!=='number'||Date.now()-pending.createdAt>30000)return;
    await performExtensionCommand(pending.command);
}
function handleKeyboardShortcut(event){if(event.repeat||event.target.closest?.('input,select,textarea,[contenteditable="true"]')||!$('#pro-welcome').classList.contains('hide')||!$('#transfer-license-modal').classList.contains('hide')||$('.color-popup-backdrop'))return;const primary=IS_MAC?event.metaKey:event.ctrlKey,redo=primary&&(event.shiftKey&&event.code==='KeyZ'||!IS_MAC&&!event.shiftKey&&event.code==='KeyY'),undo=primary&&!event.shiftKey&&event.code==='KeyZ';if(!undo&&!redo)return;event.preventDefault();if(!requirePro('Keyboard shortcut access'))return;const gradientActive=generatorMode==='gradient'&&$('.workspace-view[data-view="create"]').classList.contains('active');if(redo)(gradientActive?redoGradientChange:redoPaletteChange)();else(gradientActive?undoGradientChange:undoPaletteChange)()}

function bindEvents(){
    $$('.nav-item').forEach(b=>b.onclick=()=>switchView(b.dataset.viewTarget));$$('[data-view-link]').forEach(b=>b.onclick=()=>switchView(b.dataset.viewLink));let previousView='home';
    $('#settings-button').onclick=()=>{
        const current=$('.workspace-view.active').dataset.view;
        if(current==='settings')switchView(previousView);
        else{previousView=current;switchView('settings')}
    };
    $$('.pro-feature').forEach(el=>el.onkeydown=e=>{
        if(!isProActive&&['Enter',' '].includes(e.key)){e.preventDefault();el.click()}
    });

    $('#picker-btn').onclick=pickScreenColor;
    $('#clear-history').onclick=()=>{pickedColors=[];saveHistory();renderAll()};$('#save-history-palette').onclick=saveRecentAsPalette;$('#quick-export-btn').onclick=()=>exportPalette($('#quick-export-format').value);
    $('#new-palette').onclick=()=>openPaletteEditor();$('#cancel-palette').onclick=()=>$('#palette-editor').classList.add('hide');$('#palette-editor').onsubmit=savePaletteFromEditor;$('#palette-color-picker').onchange=e=>renderPaletteEditorColors(uniqueColors([...paletteEditorColors(),normalizeHex(e.target.value)]));const colorChips=$('#palette-color-chips');colorChips.onclick=e=>{const chip=e.target.closest('[data-color-index]');if(!chip)return;const colors=paletteEditorColors();colors.splice(Number(chip.dataset.colorIndex),1);renderPaletteEditorColors(colors)};colorChips.ondragstart=e=>{const chip=e.target.closest('[data-color-index]');if(!chip)return;draggedColorIndex=Number(chip.dataset.colorIndex);chip.classList.add('dragging');e.dataTransfer.effectAllowed='move'};colorChips.ondragover=e=>{if(e.target.closest('[data-color-index]')){e.preventDefault();e.dataTransfer.dropEffect='move'}};colorChips.ondrop=e=>{const chip=e.target.closest('[data-color-index]');if(!chip)return;e.preventDefault();reorderEditorColor(draggedColorIndex,Number(chip.dataset.colorIndex));draggedColorIndex=null};colorChips.ondragend=()=>{draggedColorIndex=null;$$('.palette-color-chip.dragging',colorChips).forEach(chip=>chip.classList.remove('dragging'))};$('#new-folder').onclick=startFolderEditor;$('#folder-filter').onchange=renderLibrary;$('#undo-palette').onclick=undoPaletteChange;$('#redo-palette').onclick=redoPaletteChange;
    const paletteLibrary=$('#palette-library');paletteLibrary.onclick=e=>{const button=e.target.closest('button'),card=e.target.closest('.palette-card');if(!button?.dataset.action||!card)return;const p=paletteById(card.dataset.id);if(button.dataset.action==='favorite'){rememberPaletteState();p.favorite=!p.favorite;saveState();renderLibrary();showToast(p.favorite?'Added to favorites.':'Removed from favorites.',true)}else if(button.dataset.action==='load'){state.activePaletteId=p.id;saveState();renderAll();switchView('home');showToast(`${p.name} is now active.`,true)}else if(button.dataset.action==='edit')openPaletteEditor(p);else if(button.dataset.action==='delete'){if(button.dataset.confirm){rememberPaletteState();state.palettes=state.palettes.filter(x=>x.id!==p.id);if(state.activePaletteId===p.id)state.activePaletteId=state.palettes[0]?.id||null;saveState();renderAll();showToast('Palette deleted.',true)}else{button.dataset.confirm='1';button.textContent='Confirm'}}};paletteLibrary.ondragstart=e=>{const card=e.target.closest('.palette-card');if(!card||!isProActive){e.preventDefault();return}draggedPaletteId=card.dataset.id;card.classList.add('dragging');e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',draggedPaletteId)};paletteLibrary.ondragover=e=>{const card=e.target.closest('.palette-card');if(card&&draggedPaletteId){e.preventDefault();e.dataTransfer.dropEffect='move';$$('.palette-card.drag-over',paletteLibrary).forEach(item=>item.classList.remove('drag-over'));card.classList.add('drag-over')}};paletteLibrary.ondrop=e=>{const card=e.target.closest('.palette-card');if(!card)return;e.preventDefault();reorderPalette(draggedPaletteId,card.dataset.id);draggedPaletteId=null};paletteLibrary.ondragend=()=>{draggedPaletteId=null;$$('.palette-card.dragging,.palette-card.drag-over',paletteLibrary).forEach(card=>card.classList.remove('dragging','drag-over'))};
    $$('#generator-tabs button').forEach(b=>b.onclick=()=>{generatorMode=b.dataset.generator;renderGenerator()});
    $('#lab-color').oninput=e=>{
        if(generatorMode==='gradient'){
            const first=orderedGradientStops()[0];
            if(first.color!==e.target.value)rememberGradientState();
            first.color=e.target.value;
        }
        renderGenerator();
    };
    $('#harmony-type').onchange=renderGenerator;$('#gradient-type').onchange=e=>{rememberGradientState();gradientType=e.target.value;renderGenerator()};$('#add-generated').onclick=addGenerated;
    const gradientTrack=$('#gradient-track'),gradientHandles=$('#gradient-stop-handles'),gradientAngleRange=$('#gradient-angle'),gradientAngleNumber=$('#gradient-angle-number'),setGradientAngle=value=>{gradientAngle=Math.max(0,Math.min(360,Number(value)||0));renderGenerator()},moveGradientStop=(id,clientX)=>{const stop=gradientStops.find(item=>item.id===id);if(!stop)return;const rect=gradientTrack.getBoundingClientRect();stop.position=Math.round(Math.max(0,Math.min(100,(clientX-rect.left)/rect.width*100)));renderGenerator()};
    [gradientAngleRange,gradientAngleNumber].forEach(input=>{input.onfocus=beginGradientEdit;input.onpointerdown=beginGradientEdit;input.onblur=endGradientEdit;input.onchange=endGradientEdit;input.oninput=e=>setGradientAngle(e.target.value)});
    gradientTrack.onclick=e=>{if(e.target.closest('.gradient-stop-handle'))return;if(gradientStops.length>=8){showToast('A gradient can have up to 8 stops.');return}rememberGradientState();const rect=gradientTrack.getBoundingClientRect(),position=Math.round(Math.max(0,Math.min(100,(e.clientX-rect.left)/rect.width*100))),stop={id:`gradient-stop-${++gradientStopSerial}`,color:gradientColorAt(position),position};gradientStops.push(stop);selectedGradientStopId=stop.id;renderGenerator();focusSelectedGradientStop()};
    gradientHandles.onclick=e=>{const handle=e.target.closest('.gradient-stop-handle');if(!handle)return;selectedGradientStopId=handle.dataset.stopId;renderGenerator();focusSelectedGradientStop()};
    gradientHandles.onpointerdown=e=>{const handle=e.target.closest('.gradient-stop-handle');if(!handle)return;e.preventDefault();beginGradientEdit();draggedGradientStopId=handle.dataset.stopId;selectedGradientStopId=draggedGradientStopId;moveGradientStop(draggedGradientStopId,e.clientX)};
    gradientHandles.onkeydown=e=>{const handle=e.target.closest('.gradient-stop-handle');if(!handle)return;if(['Delete','Backspace'].includes(e.key)){e.preventDefault();removeGradientStop(handle.dataset.stopId);return}if(!['ArrowLeft','ArrowRight'].includes(e.key))return;e.preventDefault();rememberGradientState();const stop=gradientStops.find(item=>item.id===handle.dataset.stopId),step=e.shiftKey?10:1;stop.position=Math.max(0,Math.min(100,stop.position+(e.key==='ArrowRight'?step:-step)));selectedGradientStopId=stop.id;renderGenerator();focusSelectedGradientStop()};
    document.addEventListener('pointermove',e=>{if(draggedGradientStopId)moveGradientStop(draggedGradientStopId,e.clientX)});document.addEventListener('pointerup',()=>{if(draggedGradientStopId)endGradientEdit();draggedGradientStopId=null});
    const stopColor=$('#gradient-stop-color'),stopPosition=$('#gradient-stop-position');
    stopPosition.onfocus=stopPosition.onpointerdown=beginGradientEdit;
    stopPosition.onblur=stopPosition.onchange=endGradientEdit;
    stopColor.oninput=e=>{
        const stop=selectedGradientStop();
        if(stop.color===e.target.value)return;
        rememberGradientState();
        stop.color=e.target.value;
        renderGenerator();
    };
    stopPosition.oninput=e=>{if(e.target.value==='')return;const stop=selectedGradientStop();stop.position=Math.max(0,Math.min(100,Number(e.target.value)));renderGenerator()};$('#remove-gradient-stop').onclick=()=>removeGradientStop();$('#generator-preview').onclick=e=>{if(e.target.closest('[data-copy-gradient]'))void copy(gradientCss());
        const swatch=e.target.closest('.shade,.large-swatch');
        if(swatch&&isProActive)colorPopup(swatch.textContent,swatch)};
    $('#extract-page').onclick=extractPage;$('#image-input').onchange=e=>{if(e.target.files[0])sampler.extractImage(e.target.files[0]);e.target.value=''};const imageDropZone=$('#image-drop-zone');imageDropZone.ondragenter=imageDropZone.ondragover=e=>{e.preventDefault();if(isProActive)imageDropZone.classList.add('drag-active');e.dataTransfer.dropEffect='copy'};imageDropZone.ondragleave=e=>{if(!imageDropZone.contains(e.relatedTarget))imageDropZone.classList.remove('drag-active')};imageDropZone.ondrop=e=>{e.preventDefault();imageDropZone.classList.remove('drag-active');sampler.extractImage(imageFromTransfer(e.dataTransfer))};document.addEventListener('paste',e=>{if(!$('.workspace-view[data-view="extract"]').classList.contains('active')||e.target.closest?.('input,textarea,[contenteditable="true"]'))return;const file=imageFromTransfer(e.clipboardData);if(file){e.preventDefault();sampler.extractImage(file)}});$('#save-extraction').onclick=saveExtraction;
    const syncContrast=(kind,value)=>{const input=$(`#${kind}-hex`);input.value=normalizeHex(value);renderAccessibility()};$('#foreground-color').oninput=e=>syncContrast('foreground',e.target.value);$('#background-color').oninput=e=>syncContrast('background',e.target.value);['foreground','background'].forEach(k=>{$(`#${k}-hex`).oninput=renderAccessibility});$('#swap-contrast').onclick=e=>{const button=e.currentTarget;if(button.classList.contains('is-swapping'))return;const foreground=$('#foreground-hex').value,background=$('#background-hex').value;button.classList.add('is-swapping');$('#foreground-hex').value=background;$('#background-hex').value=foreground;renderAccessibility();setTimeout(()=>button.classList.remove('is-swapping'),520)};$('#vision-mode').onchange=renderAccessibility;
    $('#export-palette').onchange=renderExport;$$('#export-formats button').forEach(b=>b.onclick=()=>exportPalette(b.dataset.format,$('#export-palette').value||null));$('#auto-tokens').onclick=autoTokens;
    $('#theme-input').checked=theme==='light';$('#theme-input').onchange=e=>{applyTheme(e.target.checked?'light':'dark');localStorage.setItem(THEME_KEY,theme)};$('#quickpick-input').checked=quickPick;$('#quickpick-input').onchange=e=>{quickPick=e.target.checked;localStorage.setItem('quickPick',quickPick);void storageSet({[QUICK_PICK_KEY]:quickPick})};$('#quick-export-format').onchange=e=>{if(PRO_FORMATS.has(e.target.value)&&!requirePro(`${e.target.value.toUpperCase()} export`))return;quickExportFormat=e.target.value;localStorage.setItem('palettePilotExportFormat',quickExportFormat);syncQuickExport()};$('#remap-shortcuts').onclick=openShortcutSettings;
    $('#backup-data').onclick=()=>{if(!requirePro('Local backup'))return;download(new Blob([JSON.stringify({version:2,workspace:state,history:pickedColors,quickPick,quickExportFormat,theme},null,2)],{type:'application/json'}),`PalettePilot-Backup-${new Date().toISOString().slice(0,10)}.json`)};$('#import-data').onchange=e=>importBackup(e.target.files[0]);
    $$('.pro-feature').forEach(el=>el.addEventListener('click',e=>{if(!isProActive){e.preventDefault();e.stopPropagation();requirePro(el.dataset.feature||'This feature')}}));$$('.pro-only').forEach(el=>el.addEventListener('click',e=>{if(!isProActive){e.preventDefault();e.stopPropagation();requirePro('This feature')}}));
    $('#start-trial').onclick=startTrial;$('#cancel-trial').onclick=cancelTrial;$('#activate-pro').onclick=activateLicense;$('#license-key-input').oninput=e=>{e.target.value=e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g,'');licenseMessage()};$('#license-key-input').onkeydown=e=>{if(e.key==='Enter')activateLicense()};$('#get-pro').onclick=()=>chrome.tabs.create({url:PRO_URL});$('#purchase-details').onclick=async()=>{try{const stored=await storageGet(LICENSE_KEY),result=await api('/v1/billing/portal',{licenseKey:stored[LICENSE_KEY]});chrome.tabs.create({url:result.url})}catch(error){licenseMessage(error.message)}};$('#transfer-pro').onclick=openLicenseTransfer;$('#copy-transfer-license').onclick=copyTransferLicense;$('#confirm-transfer').onclick=confirmLicenseTransfer;$('#close-transfer').onclick=closeLicenseTransfer;$('#cancel-transfer').onclick=closeLicenseTransfer;$('#transfer-license-modal').onclick=e=>{if(e.target===$('#transfer-license-modal'))closeLicenseTransfer()};$('#dismiss-pro-welcome').onclick=hideProWelcome;$('#pro-welcome').onclick=e=>{if(e.target===$('#pro-welcome'))hideProWelcome()};document.addEventListener('keydown',handleKeyboardShortcut);document.addEventListener('keydown',e=>{const welcome=$('#pro-welcome');if(!welcome.classList.contains('hide')){if(e.key==='Escape')hideProWelcome();if(e.key==='Tab'){e.preventDefault();$('#dismiss-pro-welcome').focus()}return}if(e.key==='Escape')closeLicenseTransfer()});
    $('#open-side-panel').onclick=toggleSidePanel;
}
function syncQuickExport(){
    // License validation is asynchronous. Never replace a saved Pro preference while access is loading.
    const format=!isProActive&&PRO_FORMATS.has(quickExportFormat)?'txt':quickExportFormat;
    $('#quick-export-format').value=format;
    dropdowns.sync($('#quick-export-format'));
    const label='Export as '+format.toUpperCase();
    $('#quick-export-btn').title=$('#quick-export-label').textContent=label;
}
function importBackup(file){if(!file||!requirePro('Local backup and import'))return;const reader=new FileReader();reader.onload=()=>{try{const data=JSON.parse(reader.result);if(!data.workspace||!Array.isArray(data.workspace.palettes)||!Array.isArray(data.workspace.folders))throw new Error();const folders=data.workspace.folders.filter(f=>typeof f.id==='string'&&typeof f.name==='string').map(f=>({id:f.id,name:f.name.slice(0,40)}));if(!folders.length)folders.push({id:'default',name:'My Palettes'});const palettes=data.workspace.palettes.filter(p=>typeof p.id==='string'&&typeof p.name==='string'&&Array.isArray(p.colors)).map(p=>({id:p.id,name:p.name.slice(0,48),folderId:folders.some(f=>f.id===p.folderId)?p.folderId:folders[0].id,colors:uniqueColors(p.colors),favorite:!!p.favorite}));state={...defaultState(),...data.workspace,folders,palettes,semanticTokens:{...defaultState().semanticTokens,...data.workspace.semanticTokens}};pickedColors=uniqueColors(data.history||[]);quickPick=!!data.quickPick;quickExportFormat=['txt','css','csv','scss','tailwind','json'].includes(data.quickExportFormat)?data.quickExportFormat:'txt';
    localStorage.setItem('palettePilotExportFormat',quickExportFormat);
    localStorage.setItem('quickPick',quickPick);
    $('#quickpick-input').checked=quickPick;
    void storageSet({[QUICK_PICK_KEY]:quickPick});
    picker.select(pickedColors.at(-1)||'#E73782');
    theme=data.theme==='light'?'light':data.theme==='dark'?'dark':theme;saveState();saveHistory();localStorage.setItem(THEME_KEY,theme);applyTheme();renderAll();syncQuickExport();showToast('Backup imported.',true)}catch{showToast('That is not a valid Palette Pilot backup.')}};reader.readAsText(file)}

applyTheme();
setupWorkspace();
bindColorEditors(document);
const showRandomPalette=setupRandomPalette();
document.documentElement.classList.toggle('side-panel',IS_SIDE_PANEL);
picker=setupColorPicker(pickedColors.at(-1)||'#E73782');
sampler=setupSampler();
dropdowns.init();
window.addEventListener('storage',event=>{
    if(event.key===THEME_KEY)applyTheme(event.newValue);
    if(event.key===HISTORY_KEY){
        pickedColors=readHistory();
        renderHistory();
        if($('.workspace-view.active').dataset.view==='export')renderExport();
        if($('.workspace-view.active').dataset.view==='accessibility')renderAccessibility();
    }
});
window.addEventListener('focus',()=>{checkAccessExpiry();void renderKeyboardShortcuts()});
document.addEventListener('visibilitychange',checkAccessExpiry);
setInterval(()=>{checkAccessExpiry();if(proPlan==='trial')renderTrial()},1000);
if(globalThis.chrome?.storage?.onChanged)chrome.storage.onChanged.addListener((changes,area)=>{if(area!=='local'||IS_LOCAL_PREVIEW)return;
    const picks=Object.entries(changes).filter(([key,change])=>isScreenPickKey(key)&&change.newValue);
    if(picks.length)void consumeScreenPicks(Object.fromEntries(picks.map(([key,change])=>[key,change.newValue])));
    if(changes[TRIAL_KEY])trialRevision++;if([TRIAL_KEY,ENTITLEMENT_KEY,INSTALLATION_ID_KEY].some(key=>changes[key]))void syncStoredAccess()});
if(globalThis.chrome?.runtime?.onMessage)chrome.runtime.onMessage.addListener((message,_sender,sendResponse)=>{if(message?.type==='palettePilotCommandReady'){licenseReadyPromise.then(consumePendingCommand).then(()=>sendResponse({handled:true}));return true}});
configureSidePanelButton();
void renderKeyboardShortcuts();
bindEvents();
void storageSet({[QUICK_PICK_KEY]:quickPick});
renderGenerator();
renderAll();
void storageGet(null).then(consumeScreenPicks);
syncQuickExport();
licenseReadyPromise=IS_LOCAL_PREVIEW?(applyProState(true),Promise.resolve()):validateLicense();
void licenseReadyPromise.then(consumePendingCommand);
