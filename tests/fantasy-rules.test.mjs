// Run: node --experimental-default-type=module --test tests/fantasy-rules.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {
 normalizeFantasyMethod, activateFantasyMethod, fantasyMethodStatus, parseFantasyEvents,
 worldAllowsAutomaticConception, worldAdjustedChance
} from '../fantasy-rules.js';
import {activeProtectionMethods,protectionRoll} from '../contraception-rules.js';
const potion={name:'Moonleaf tea',category:'herbal',effectiveness:95,duration:'days',durationValue:3};
test('old chats have no invented fantasy contraceptive effect',()=>{
 const m=normalizeFantasyMethod(undefined);
 assert.equal(m.active,false);assert.equal(m.effectiveness,0);
 assert.equal(activeProtectionMethods('none',{},'2026-11-30T12:00:00Z').length,0);
 assert.equal(worldAllowsAutomaticConception({}),true);
 assert.equal(worldAdjustedChance({},20),20);
});
test('custom fictional method joins existing contraception; no second conception engine',()=>{
 const active=activateFantasyMethod(potion,'2026-11-30T12:00:00Z');
 const m=activeProtectionMethods('condom',{},'2026-12-01T12:00:00Z',[],active);
 assert.deepEqual(m.map(x=>x.method),['condom','fantasy']);
 assert.equal(m[1].effectiveness,95);
 assert.equal(protectionRoll('none',{},'2026-12-01T12:00:00Z',()=>0,[],active).protected,true);
});
test('timed methods require RP time and expire on their boundary',()=>{
 assert.equal(activateFantasyMethod(potion,null).active,false);
 const m=activateFantasyMethod(potion,'2026-11-30T12:00:00Z');
 assert.equal(fantasyMethodStatus(m,'2026-12-03T11:59:59Z').active,true);
 assert.equal(fantasyMethodStatus(m,'2026-12-03T12:00:00Z').active,false);
 assert.equal(fantasyMethodStatus(m,null).active,false);
 assert.equal(fantasyMethodStatus(m,'2026-11-30T11:59:59Z').active,false);
});
test('one-encounter method never persists between scenes',()=>{
 const m=normalizeFantasyMethod({...potion,duration:'encounter'});
 assert.equal(fantasyMethodStatus(m,'2026-11-30T13:00:00Z').active,false);
 assert.equal(fantasyMethodStatus(m,'2026-11-30T13:00:00Z',{encounter:true}).active,true);
 assert.equal(activeProtectionMethods('none',{},null,['fantasy'],m)[0].effectiveness,95);
});
test('unconfigured or zero-effectiveness methods never count as protection',()=>{
 const empty=normalizeFantasyMethod({active:true,effectiveness:100});
 const zero=normalizeFantasyMethod({...potion,effectiveness:0,active:true});
 assert.equal(fantasyMethodStatus(empty,null).active,false);
 assert.equal(fantasyMethodStatus(zero,null).active,false);
});
test('world rules are explicitly configured and do not depend on species',()=>{
 assert.equal(worldAllowsAutomaticConception({worldCompatibilityMode:'incompatible'}),false);
 assert.equal(worldAllowsAutomaticConception({worldCompatibilityMode:'plot'}),false);
 assert.equal(worldAllowsAutomaticConception({worldCompatibilityMode:'magic',worldMagicConditionMet:false}),false);
 assert.equal(worldAllowsAutomaticConception({worldCompatibilityMode:'magic',worldMagicConditionMet:true}),true);
 assert.equal(worldAdjustedChance({worldCompatibilityMode:'limited',worldCompatibilityPercent:50},20),10);
 assert.equal(worldAdjustedChance({worldCompatibilityMode:'limited',worldCompatibilityPercent:0},20),0);
 assert.equal(worldAdjustedChance({worldCompatibilityMode:'plot'},20),0);
});
test('AI marker alone cannot activate potion; purchasing or planning never counts',()=>{
 const tag='<!-- [FANTASY_CONTRACEPTION:{"who":"user","action":"activate","name":"Moonleaf tea"}] -->';
 assert.deepEqual(parseFantasyEvents(tag),[]);
 assert.deepEqual(parseFantasyEvents('She bought Moonleaf tea. '+tag),[]);
 assert.deepEqual(parseFantasyEvents('She plans to drink Moonleaf tea. '+tag),[]);
 assert.deepEqual(parseFantasyEvents('She drank Moonleaf tea. '+tag),[{who:'user',action:'activate',name:'Moonleaf tea'}]);
 assert.deepEqual(parseFantasyEvents('She dispelled Moonleaf tea. '+tag.replace('activate','deactivate')),[{who:'user',action:'deactivate',name:'Moonleaf tea'}]);
});
test('source integration has both carriers, AI pregnancy tag guards, saved state and UI',()=>{
 const file=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
 const preg=file('pregnancy.js'),ui=file('ui.js'),index=file('index.js'),scan=file('scanner.js');
 assert.match(preg,/worldAllowsAutomaticConception\(s\)/);
 assert.match(preg,/worldAdjustedChance\(s, planningAdjustedChance\(s, 'user', chance\)\)/);
 assert.match(preg,/worldAdjustedChance\(s, planningAdjustedChance\(s, 'char', chance\)\)/);
 assert.match(preg,/getFantasyProtection\('user'\)/);
 assert.match(preg,/getFantasyProtection\('char'\)/);
 assert.match(ui,/repro-world-mode/);assert.match(ui,/repro-fantasy-active-/);
 assert.match(scan,/parseFantasyEvents\(text\)/);
 assert.match(index,/reconcileFantasyTimeline\(\)/);
 assert.match(file('state.js'),/reproductiveSystem_fantasyProtection_v1/);
 assert.match(file('prompts.js'),/UNIVERSAL FANTASY RULES/);
});
