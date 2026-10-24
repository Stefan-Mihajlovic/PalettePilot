// Shared by the popup, side panel and service worker. No development key overrides.
globalThis.PalettePilotLicensing = (() => {
    const PUBLIC_JWK = {kty:'EC',x:'AZpnxE_j3aaAUwUkzkVbagqa-j7HoVmCbsTLglwGvgs',y:'B9jdmU1uF6mSdkPwICYXfov8S5s3WeNQ_Y8susG6d9Y',crv:'P-256'};
    function bytes(value) {
        const normalized=value.replace(/-/g,'+').replace(/_/g,'/').padEnd(Math.ceil(value.length/4)*4,'=');
        return Uint8Array.from(atob(normalized),c=>c.charCodeAt(0));
    }
    async function verifyEntitlement(entitlement,installationId,trial=false) {
        if(typeof entitlement?.token!=='string'||typeof installationId!=='string'||!Number.isFinite(entitlement.expiresAt))return null;
        try {
            const parts=entitlement.token.split('.');
            if(parts.length!==3)return null;
            const [a,b,c]=parts,header=JSON.parse(new TextDecoder().decode(bytes(a))),payload=JSON.parse(new TextDecoder().decode(bytes(b)));
            const now=Date.now()/1000;
            if(header.alg!=='ES256'||header.typ!==(trial?'EXT-TRIAL':'PPL-ENT')||payload.product!=='palette_pilot_pro'||payload.plan!==(trial?'trial':'lifetime'))return null;
            if(!Number.isFinite(payload.exp)||payload.exp<=now||entitlement.expiresAt<=now)return null;
            if(trial&&(!Number.isFinite(payload.startedAt)||payload.startedAt>=payload.exp))return null;
            const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(installationId));
            const claim=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
            if(payload.installation!==claim)return null;
            const key=await crypto.subtle.importKey('jwk',PUBLIC_JWK,{name:'ECDSA',namedCurve:'P-256'},false,['verify']);
            const valid=await crypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},key,bytes(c),new TextEncoder().encode(`${a}.${b}`));
            return valid?{...payload,exp:Math.min(payload.exp,entitlement.expiresAt)}:null;
        }catch{return null}
    }
    return {verifyEntitlement};
})();
