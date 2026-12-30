// Run: node --experimental-default-type=module --test tests/pregnancy-planning.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {
  pregnancyPlanMode, pregnancyPlanChancePercent, allowsAutomaticConception,
  allowsManualConception, planningAdjustedChance, allowHistoricalConception
} from '../pregnancy-planning.js';
import {worldAllowsAutomaticConception,worldAdjustedChance} from '../fantasy-rules.js';
import {conceptionEventKey,hasConceptionEvent,recordConceptionCheck} from '../conception-tracker.js';

const pregnancyCode=readFileSync(new URL('../pregnancy.js',import.meta.url),'utf8');
const uiCode=readFileSync(new URL('../ui.js',import.meta.url),'utf8');
const stateCode=readFileSync(new URL('../state.js',import.meta.url),'utf8');
const scanCode=readFileSync(new URL('../scanner.js',import.meta.url),'utf8');
const promptCode=readFileSync(new URL('../prompts.js',import.meta.url),'utf8');
function functionSlice(start,end){
  const a=pregnancyCode.indexOf(start),b=pregnancyCode.indexOf(end,a+start.length);
  assert.ok(a>=0&&b>a,'Missing function '+start);
  return pregnancyCode.slice(a,b).replace(/\bexport function/g,'function');
}
const isolated=[
  functionSlice('function pooledConceptionChance(', 'function addConceptionExposure('),
  functionSlice('function dedupeConceptionPoolExposures(', 'function clearConceptionPool('),
  functionSlice('export function checkConception(', 'export function terminatePregnancy('),
  functionSlice('export function partnerCheckConception(', 'export function partnerBirth('),
  functionSlice('export function createPregnancyFromWeeks(', 'export function createPregnancyFromStateTag('),
  functionSlice('export function createPregnancyFromStateTag(', 'export function startManualPregnancy('),
  functionSlice('export function startManualPregnancy(', 'function fmtAgeShort('),
  functionSlice('export function startPartnerPregnancy(', 'export function resetPartnerPregnancy('),
].join('\n');
function harness(patch={}){
  const settings={
    isEnabled:true,showNotifications:false,hiddenPregnancy:true,pregnancyDatingMode:'obstetric',
    pregnancyPlanModeUser:'natural',pregnancyPlanModeChar:'natural',
    pregnancyPlanChanceUser:25,pregnancyPlanChanceChar:25,...patch
  };
  const user={isPregnant:false,hasBaby:false,rpDate:null,cycleDay:8,pregnancyKnown:false};
  const char={isPregnant:false,hasBaby:false,cycleDay:8,pregnancyKnown:false};
  const exposures=[],saved={count:0};
  const deps={
    getSettings:()=>settings,getPregnancyData:()=>user,getPartnerData:()=>char,
    canCarry:()=>true,getCycleDay:()=>8,getCycleModifier:()=>1,
    cycleLength:()=>28,bleedingDays:()=>5,hasMenstrualCycle:()=>true,
    hasOvulation:()=>true,heatDay:()=>null,heatSettings:()=>({fertility:'none'}),
    isOmegaverse:()=>false,getPostpartum:()=>null,CHANCES:{base:20},
    getContraception:()=> 'none',getContraceptionDetails:()=>({}),
    protectionRoll:()=>({methods:[],protected:false}),
    addConceptionExposure:(carrier,who,root,day,chance,failed,methods,eventKey,position)=>{
      exposures.push({who,chance});
      const pool=carrier._conceptionPool ||= {roll:100,chance:0,exposures:[],cycleKey:'test'};
      pool.exposures.push({day,chance,rpDate:root?.rpDate||null,eventKey,position});
      pool.chance=chance;
      return pool;
    },
    roll:()=>1,clearConceptionPool:carrier=>{carrier._conceptionPool=null;},
    saveSettingsDebounced:()=>{saved.count++;},_syncUI:()=>{},
    _updatePromptInjection:()=>{},refreshSnap:()=>{},showNotification:()=>{},
    L:()=>'',formatFetusCount:()=>'',assignFetalGenomes:()=>{},
    calculateWeeksFromDates:()=>({weeks:0}),carrierName:who=>who,
    allowsAutomaticConception,allowsManualConception,planningAdjustedChance,
    conceptionEventKey,hasConceptionEvent,recordConceptionCheck,
    worldAllowsAutomaticConception,worldAdjustedChance,getFantasyProtection:()=>({active:false,name:'',effectiveness:0}),
  };
  const api=new Function(...Object.keys(deps),
    isolated+'; return {checkConception,partnerCheckConception,createPregnancyFromWeeks,'+
    'createPregnancyFromStateTag,startManualPregnancy,startPartnerPregnancy};'
  )(...Object.values(deps));
  return {settings,user,char,exposures,saved,api};
}
test('old chats default to natural conception independently for each carrier',()=>{
  assert.equal(pregnancyPlanMode({},'user'),'natural');
  assert.equal(pregnancyPlanMode({},'char'),'natural');
  assert.equal(pregnancyPlanChancePercent({},'user'),25);
  const e=harness();
  assert.equal(e.api.checkConception().exposureChance,20);
  assert.equal(e.api.partnerCheckConception().exposureChance,20);
});
for(const mode of ['plot','locked']){
  test(mode+' blocks all four automatic pathways',()=>{
    const e=harness({pregnancyPlanModeUser:mode,pregnancyPlanModeChar:mode});
    assert.equal(e.api.checkConception(),null);
    assert.equal(e.api.partnerCheckConception(),null);
    assert.equal(e.api.createPregnancyFromWeeks(2),false);
    assert.equal(e.api.createPregnancyFromStateTag({conceptionDate:'2026-11-01'}),false);
    assert.equal(e.user.isPregnant,false);
    assert.equal(e.char.isPregnant,false);
    assert.deepEqual(e.exposures,[]);
  });
}
test('locked mode also blocks manual starts for both carriers',()=>{
  const e=harness({pregnancyPlanModeUser:'locked',pregnancyPlanModeChar:'locked'});
  assert.equal(e.api.startManualPregnancy('2026-11-01T00:00:00Z',1),false);
  assert.equal(e.api.startPartnerPregnancy('2026-11-01T00:00:00Z',1),false);
  assert.equal(e.user.isPregnant,false);
  assert.equal(e.char.isPregnant,false);
});
test('plot-controlled mode permits manual starts for both carriers',()=>{
  const e=harness({pregnancyPlanModeUser:'plot',pregnancyPlanModeChar:'plot'});
  assert.equal(e.api.startManualPregnancy('2026-11-01T00:00:00Z',1).isPregnant,true);
  assert.equal(e.api.startPartnerPregnancy('2026-11-01T00:00:00Z',1).isPregnant,true);
  assert.equal(e.user.pregnancyKnown,false);
  assert.equal(e.char.pregnancyKnown,false);
});
test('two completed exposures on the same RP day can each be checked once',()=>{
  const e=harness();
  e.user.rpDate='2026-11-07T22:40:00.000Z';
  const first=e.api.checkConception([], {position:12});
  e.user.rpDate='2026-11-07T22:55:00.000Z';
  const second=e.api.checkConception([], {position:13});
  assert.equal(first.duplicate,undefined);
  assert.equal(second.duplicate,undefined);
  assert.equal(e.user._stats.checks,2);
  assert.equal(e.exposures.length,2);
  assert.deepEqual(e.user._conceptionPool.exposures.map(x=>x.position),[12,13]);
});
test('ten distinct ejaculations in one assistant reply produce ten saved checks',()=>{
  const e=harness();
  e.user.rpDate='2026-11-07T22:40:00.000Z';
  const results=[];
  for(let eventIndex=1;eventIndex<=10;eventIndex++){
    results.push(e.api.checkConception([], {position:12,eventIndex}));
  }
  assert.equal(results.every(result=>!result?.duplicate),true);
  assert.equal(e.user._stats.checks,10);
  assert.equal(e.user._conceptionChecks.length,10);
  assert.equal(e.exposures.length,10);
  assert.deepEqual(e.user._conceptionChecks.map(record=>record.eventKey),[
    'turn:12','turn:12:event:2','turn:12:event:3','turn:12:event:4','turn:12:event:5',
    'turn:12:event:6','turn:12:event:7','turn:12:event:8','turn:12:event:9','turn:12:event:10'
  ]);
});
test('reprocessing the same message position cannot add a second check',()=>{
  const e=harness();
  e.user.rpDate='2026-11-07T22:40:00.000Z';
  const first=e.api.checkConception([], {position:12});
  e.user.rpDate='2026-11-07T22:55:00.000Z';
  const duplicate=e.api.checkConception([], {position:12});
  assert.equal(first.duplicate,undefined);
  assert.equal(duplicate.duplicate,true);
  assert.equal(e.user._stats.checks,1);
  assert.equal(e.exposures.length,1);
});
test('carrier ledgers remain separate for separate events',()=>{
  const e=harness();
  e.user.rpDate='2026-11-07T22:40:00.000Z';
  assert.equal(e.api.checkConception([], {position:12}).duplicate,undefined);
  e.user.rpDate='2026-11-07T22:55:00.000Z';
  assert.equal(e.api.partnerCheckConception([], {position:13}).duplicate,undefined);
  assert.equal(e.user._stats.checks,2);
  assert.equal(e.exposures.length,2);
});
test('duplicate legacy pool exposures at one RP timestamp are collapsed without another check',()=>{
  const e=harness();
  e.user.rpDate='2026-11-07T22:40:00.000Z';
  e.user._conceptionPool={chance:33,exposures:[
    {rpDate:e.user.rpDate,chance:20},
    {rpDate:e.user.rpDate,chance:10},
  ]};
  const result=e.api.checkConception([], {position:23});
  assert.equal(result.duplicate,true);
  assert.equal(e.user._conceptionPool.exposures.length,1);
  assert.equal(e.user._conceptionPool.chance,20);
  assert.equal(e.user._stats?.checks||0,0);
  assert.equal(e.exposures.length,0);
});
test('reduced chance modifies existing pool exposure, not a separate conception system',()=>{
  const e=harness({pregnancyPlanModeUser:'reduced',pregnancyPlanModeChar:'reduced',
    pregnancyPlanChanceUser:25,pregnancyPlanChanceChar:50});
  assert.equal(e.api.checkConception().exposureChance,5);
  assert.equal(e.api.partnerCheckConception().exposureChance,10);
  assert.deepEqual(e.exposures,[{who:'user',chance:5},{who:'char',chance:10}]);
});
test('planning settings are carrier-specific and chance remains bounded',()=>{
  const s={pregnancyPlanModeUser:'locked',pregnancyPlanModeChar:'reduced',
    pregnancyPlanChanceUser:10,pregnancyPlanChanceChar:50};
  assert.equal(allowsAutomaticConception(s,'user'),false);
  assert.equal(allowsAutomaticConception(s,'char'),true);
  assert.equal(planningAdjustedChance(s,'char',20),10);
  assert.equal(planningAdjustedChance(s,'user',20),20);
  assert.equal(planningAdjustedChance({...s,pregnancyPlanChanceChar:1},'char',100),1);
});
test('mode changes never clear existing pregnancies on a conception check',()=>{
  const e=harness({pregnancyPlanModeUser:'locked'});
  e.user.isPregnant=true;e.user.conceptionDate='2026-11-01T00:00:00Z';
  e.user.pregnancyWeeks=2;e.user.pregnancyKnown=false;
  assert.equal(e.api.checkConception(),null);
  assert.equal(e.user.isPregnant,true);
  assert.equal(e.user.pregnancyWeeks,2);
  assert.equal(e.user.pregnancyKnown,false);
  assert.equal(e.user.conceptionDate,'2026-11-01T00:00:00Z');
});
test('historical rescan respects the explicit resume cutoff',()=>{
  const s={pregnancyPlanAutoSinceUser:13,pregnancyPlanAutoSinceChar:25};
  assert.equal(allowHistoricalConception(s,'user',12),false);
  assert.equal(allowHistoricalConception(s,'user',13),true);
  assert.equal(allowHistoricalConception(s,'char',13),false);
  assert.equal(allowHistoricalConception({},'char',1),true);
});
test('integration: per-chat settings, UI, prompt, and all rescan sources wired',()=>{
  assert.match(stateCode,/pregnancyPlanModeUser: 'natural'/);
  assert.match(stateCode,/pregnancyPlanAutoSinceChar: 0/);
  assert.match(uiCode,/Pregnancy planning — per chat/);
  assert.match(uiCode,/repro-plan-mode-\$\{who\}/);
  assert.match(uiCode,/carrier\._conceptionPool=null/);
  assert.match(uiCode,/refreshRegenSnapshot\(\)/);
  assert.match(uiCode,/if\(!allowsManualConception\(getSettings\(\),who\)\)/);
  assert.match(scanCode,/tagResult\.vaginal_ejaculation_occurred && !allowHistoricalConception/);
  assert.match(scanCode,/tagResult\.char_conception && !allowHistoricalConception/);
  assert.match(scanCode,/!plotLoss && allowHistoricalConception\(s,'user',i\+1\)/);
  assert.match(promptCode,/OOC CONCEPTION RULE/);
  assert.match(promptCode,/No CONCEPTION_CHECK marker/);
  assert.match(promptCode,/installConceptionSystemPrompt\(/);
  assert.match(promptCode,/extension_prompt_types\.IN_CHAT/);
  assert.match(promptCode,/private CONCEPTION CHECK HISTORY.*IN-CHAT SYSTEM prompt on every generation/);
  assert.match(promptCode,/PER DISTINCT COMPLETED INTERNAL EJACULATION/);
  assert.doesNotMatch(promptCode,/only emit another marker if the narration clearly establishes a separate new sexual round/);
  assert.match(promptCode,/buildConceptionReceipt/);
  assert.match(promptCode,/export function getConceptionReceiptPrompt/);
  const handlerCode=readFileSync(new URL('../message-handler.js',import.meta.url),'utf8');
  assert.match(handlerCode,/annotateProcessedConceptionMarkers/);
  assert.match(handlerCode,/updatePromptInjection\(\)/);
  const trackerCode=readFileSync(new URL('../conception-tracker.js',import.meta.url),'utf8');
  assert.match(trackerCode,/composeConceptionSystemPrompt/);
  assert.match(trackerCode,/PRIVATE CONCEPTION CHECK HISTORY/);
  assert.doesNotMatch(handlerCode,/insertConceptionReceiptMessage\(messages/);
  assert.match(handlerCode,/cleanupEphemeralConceptionReceipt/);
  assert.match(handlerCode,/sourceChat/);
  assert.match(handlerCode,/reproConceptionReceipt/);
  assert.match(handlerCode,/attachConceptionReceiptToMessage\(lastMessage, positionId\)/);
  assert.match(handlerCode,/annotateProcessedConceptionMarkers\(raw, sourcePosition/);
  const doubleMarkerGuard=scanCode.slice(scanCode.indexOf('let hasCharConception'),scanCode.indexOf('const anyTag'));
  assert.match(doubleMarkerGuard,/if \(hasConception && hasCharConception\)/);
  assert.match(doubleMarkerGuard,/hasConception = false/);
  assert.match(doubleMarkerGuard,/hasCharConception = false/);
});
