// Universal fictional rules. No species, herb, or magic is assigned a built-in fertility outcome.
export const FANTASY_CATEGORIES = Object.freeze(['herbal','alchemical','enchanted','spell','ritual','custom']);
export const FANTASY_DURATIONS = Object.freeze(['encounter','hours','days','weeks','until_removed','until_event','indefinite']);
export const DEFAULT_FANTASY_METHOD = Object.freeze({
    name:'',category:'custom',effectiveness:0,duration:'until_removed',durationValue:1,
    endCondition:'',speciesNotes:'',active:false,activatedAt:'',expiresAt:''
});
const safeText = (v,max) => typeof v === 'string' ? v.trim().slice(0,max).replace(/[<>]/g,'') : '';
const validDate = value => {
    if(typeof value !== 'string' || !value.trim()) return '';
    const t=Date.parse(value);
    return Number.isFinite(t) ? new Date(t).toISOString() : '';
};
export function normalizeFantasyMethod(raw) {
    const r=raw && typeof raw==='object' && !Array.isArray(raw) ? raw:{};
    const category=FANTASY_CATEGORIES.includes(r.category)?r.category:'custom';
    const duration=FANTASY_DURATIONS.includes(r.duration)?r.duration:'until_removed';
    const rate=Number(r.effectiveness), count=Number(r.durationValue);
    return {
        name:safeText(r.name,100),category,
        effectiveness:Number.isFinite(rate)?Math.max(0,Math.min(100,Math.round(rate))):0,
        duration,durationValue:Number.isInteger(count)?Math.max(1,Math.min(999,count)):1,
        endCondition:safeText(r.endCondition,200),speciesNotes:safeText(r.speciesNotes,300),
        active:r.active===true,activatedAt:validDate(r.activatedAt),expiresAt:validDate(r.expiresAt),
    };
}
const durationMs = m => m.durationValue * (m.duration==='hours'?3600000:m.duration==='days'?86400000:604800000);
export function activateFantasyMethod(raw,rpDate) {
    const m=normalizeFantasyMethod(raw);
    if(!m.name || !m.effectiveness)return {...m,active:false,activatedAt:'',expiresAt:''};
    const timed=['hours','days','weeks'].includes(m.duration);
    const now=validDate(rpDate);
    // Without a real RP timestamp, never treat a timed remedy as indefinitely active.
    if(timed && !now)return {...m,active:false,activatedAt:'',expiresAt:''};
    const expiresAt=timed?new Date(Date.parse(now)+durationMs(m)).toISOString():'';
    return {...m,active:true,activatedAt:now,expiresAt};
}
export function fantasyMethodStatus(raw,rpDate,{encounter=false}={}) {
    const m=normalizeFantasyMethod(raw);
    if(!m.name)return {active:false,reason:'No fantasy method configured',effectiveness:0};
    if(!m.effectiveness)return {active:false,reason:'Set a fictional effectiveness greater than 0%',effectiveness:0};
    if(!m.active && !(m.duration==='encounter' && encounter))return {active:false,reason:'Not activated in this story',effectiveness:0};
    if(m.duration==='encounter'&&!encounter)return {active:false,reason:'One-encounter method requires confirmed use in this encounter',effectiveness:0};
    if(['hours','days','weeks'].includes(m.duration)){
        const now=validDate(rpDate);
        if(!m.activatedAt||!m.expiresAt||!now)return {active:false,reason:'A valid RP timestamp is needed for timed protection',effectiveness:0};
        if(Date.parse(now)<Date.parse(m.activatedAt))return {active:false,reason:'Activation is later than current RP time',effectiveness:0};
        if(Date.parse(now)>=Date.parse(m.expiresAt))return {active:false,reason:'Fantasy protection expired in RP time',effectiveness:0};
    }
    return {active:true,reason:m.duration==='until_event'?'Until its configured story-ending event is confirmed':'',effectiveness:m.effectiveness};
}
export const WORLD_COMPATIBILITY_MODES = Object.freeze(['unrestricted','limited','magic','incompatible','plot']);
export function worldAllowsAutomaticConception(s) {
    const mode=WORLD_COMPATIBILITY_MODES.includes(s?.worldCompatibilityMode)?s.worldCompatibilityMode:'unrestricted';
    return mode==='unrestricted'||mode==='limited'||(mode==='magic'&&s?.worldMagicConditionMet===true);
}
export function worldAdjustedChance(s,chance) {
    const base=Number.isFinite(chance)?Math.max(0,Math.min(100,chance)):0;
    if(!worldAllowsAutomaticConception(s))return 0;
    const v=Number(s?.worldCompatibilityPercent);
    return s?.worldCompatibilityMode==='limited'
        ? Math.round(base * (Number.isFinite(v)?Math.max(0,Math.min(100,v)):50)/100):base;
}
// A hidden AI tag needs a completed scene action, not a merely asserted marker.
const EVENT_RE=/<!--\s*\[FANTASY_CONTRACEPTION:\s*(\{[^\r\n]*?\})\s*\]\s*-->/gi;
const negated=/\b(?:will|would|could|might|may|plan(?:ned|ning)? to|going to|not|never|didn.t|hadn.t|considered|discussed|suggested|bought|purchased|found|remembered|flashback|dreamed|hypothetical|used to|wants? to|about to|before she|before he)\b/i;
const activation=/\b(?:drank|drunk|sipped|swallowed|consumed|ingested|took|applied|rubbed|cast|performed|completed|wore|equipped|fastened|activated|used|placed|put on|enacted|bound|blessed)\b/i;
const ending=/\b(?:removed|dispelled|undid|unbound|broke|broken|ended|expired|dissolved|disenchanted|took off|stopped|deactivated|cancelled|canceled|washed off)\b/i;
export function parseFantasyEvents(text) {
    if(typeof text!=='string'||!text||/^\s*(?:\(?\s*OOC\b|\[OOC\b|\/\/?\s*OOC\b)/i.test(text))return [];
    const source=text.replace(/<think>[\s\S]*?<\/think>/gi,'');
    const prose=source.replace(/<!--[\s\S]*?-->/g,'').replace(/\[[^\]]*OOC[^\]]*\]/gi,'');
    const lines=prose.split(/[.!?\n]+/).map(x=>x.trim()).filter(Boolean);
    const events=[];
    EVENT_RE.lastIndex=0;
    let match;
    while((match=EVENT_RE.exec(source))&&events.length<8){
        try{
            const raw=JSON.parse(match[1]);
            if(!['user','char'].includes(raw?.who)||!['activate','deactivate','use'].includes(raw?.action))continue;
            const name=safeText(raw.name,100);
            if(name.length<2)continue;
            const verb=raw.action==='deactivate'?ending:activation;
            if(!lines.some(line=>!negated.test(line)&&line.toLocaleLowerCase().includes(name.toLocaleLowerCase())&&verb.test(line)))continue;
            events.push({who:raw.who,action:raw.action,name});
        }catch(_){}
    }
    return events;
}
