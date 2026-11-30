// Per-chat fantasy contraception replay: manual choices override earlier RP events.
// Installation never scans historical chat messages retroactively.
import { getFantasyProtection, setFantasyProtection } from './state.js';
import { normalizeFantasyMethod, activateFantasyMethod, parseFantasyEvents } from './fantasy-rules.js';
import { reportError } from './diagnostics.js';
const KEY='reproductiveSystem_fantasyTimeline_v1';
function context(){
    try{
        const c=SillyTavern.getContext();
        return c?.chatMetadata&&typeof c.saveMetadata==='function'&&Array.isArray(c.chat)?c:null;
    }catch(_){return null;}
}
function save(c){
    try{const r=c.saveMetadata();if(r?.catch)r.catch(e=>reportError('[Reproductive] fantasy timeline save:',e));}
    catch(e){reportError('[Reproductive] fantasy timeline save:',e);}
}
const current=w=>normalizeFantasyMethod(getFantasyProtection(w));
export function initializeFantasyTimeline(){
    const c=context();if(!c)return false;
    if(c.chatMetadata[KEY])return true;
    c.chatMetadata[KEY]={startIndex:c.chat.length,initial:{user:current('user'),char:current('char')},manual:[],lastEvent:''};
    save(c);return true;
}
export function recordManualFantasy(who){
    const c=context();if(!c)return false;
    initializeFantasyTimeline();
    const l=c.chatMetadata[KEY],field=who==='char'?'char':'user';
    if(!Array.isArray(l.manual))l.manual=[];
    l.manual.push({at:c.chat.length-0.25,who:field,state:current(field)});
    save(c);return true;
}
export function getLastFantasyEvent(){return context()?.chatMetadata?.[KEY]?.lastEvent||'';}
function sceneDate(text){
    const m=String(text).match(/<!--\s*\[RP_DATE:\s*(\d{1,2})[.\/]([0-9]{1,2})[.\/]([0-9]{4})(?:[\s,T]+(\d{1,2}):(\d{2}))?/i);
    if(!m)return '';
    const value=`${m[3]}-${m[2].padStart(2,'0')}-${m[1].padStart(2,'0')}T${(m[4]||'12').padStart(2,'0')}:${m[5]||'00'}:00Z`;
    const d=new Date(value);return Number.isFinite(d.getTime())&&d.getUTCFullYear()===Number(m[3])&&d.getUTCMonth()+1===Number(m[2])&&d.getUTCDate()===Number(m[1])?d.toISOString():'';
}
export function reconcileFantasyTimeline(){
    const c=context();if(!c)return false;
    if(!c.chatMetadata[KEY]){initializeFantasyTimeline();return false;}
    const l=c.chatMetadata[KEY];
    if(!l.initial||!Number.isSafeInteger(l.startIndex))return false;
    const state={user:normalizeFantasyMethod(l.initial.user),char:normalizeFantasyMethod(l.initial.char)};
    const actions=[];
    for(const entry of l.manual||[]){
        if(entry&&['user','char'].includes(entry.who)&&Number.isFinite(entry.at)&&entry.state)
            actions.push({at:entry.at,rank:1,manual:true,who:entry.who,state:entry.state});
    }
    for(let i=Math.max(0,l.startIndex);i<c.chat.length;i++){
        const raw=c.chat[i]?.mes;
        if(typeof raw!=='string')continue;
        for(const [j,event] of parseFantasyEvents(raw).entries()){
            if(event.action==='use')continue;
            actions.push({at:i,rank:j/20,event,rpDate:sceneDate(raw)});
        }
    }
    actions.sort((a,b)=>a.at-b.at||a.rank-b.rank);
    let lastEvent='';
    for(const item of actions){
        if(item.manual){state[item.who]=normalizeFantasyMethod(item.state);continue;}
        const e=item.event,old=state[e.who];
        // Do not activate arbitrary new named methods invented by a model.
        if(!old.name||old.name.toLocaleLowerCase()!==e.name.toLocaleLowerCase())continue;
        if(e.action==='activate'){
            const next=activateFantasyMethod(old,item.rpDate);
            if(next.active!==old.active||next.activatedAt!==old.activatedAt){
                state[e.who]=next;lastEvent=`${e.who}: activated ${old.name}`;
            }
        }else if(e.action==='deactivate'&&old.active){
            state[e.who]={...old,active:false,activatedAt:'',expiresAt:''};
            lastEvent=`${e.who}: deactivated ${old.name}`;
        }
    }
    let changed=false;
    for(const who of ['user','char']){
        if(JSON.stringify(current(who))!==JSON.stringify(state[who])){
            if(setFantasyProtection(who,state[who]))changed=true;
        }
    }
    if(l.lastEvent!==lastEvent){l.lastEvent=lastEvent;save(c);changed=true;}
    return changed;
}
