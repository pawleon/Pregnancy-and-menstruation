import test from 'node:test';
import assert from 'node:assert/strict';
import {conceptionEventKey,hasConceptionEvent,recordConceptionCheck,latestConceptionCheck,countUniqueConceptionEvents} from '../conception-tracker.js';

test('RP timestamps identify an encounter independently of the chat message position',()=>{
  const a=conceptionEventKey('2026-11-07T22:40:00.000Z',12);
  const b=conceptionEventKey('2026-11-07T22:40:00.000Z',13);
  const c=conceptionEventKey('2026-11-07T22:41:00.000Z',14);
  assert.equal(a,b);
  assert.notEqual(a,c);
});

test('a carrier cannot add the same timestamped exposure twice',()=>{
  const carrier={_conceptionChecks:[]};
  const eventKey=conceptionEventKey('2026-11-07T22:40:00.000Z',12);
  assert.equal(hasConceptionEvent(carrier,eventKey),false);
  recordConceptionCheck(carrier,{eventKey,rpDate:'2026-11-07T22:40:00.000Z',cycleDay:12,outcome:'not_conceived'});
  assert.equal(hasConceptionEvent(carrier,eventKey),true);
  assert.equal(latestConceptionCheck(carrier).cycleDay,12);
});

test('the legacy cycle exposure pool also blocks a repeated timestamp',()=>{
  const carrier={_conceptionPool:{exposures:[{rpDate:'2026-11-07T22:40:00.000Z',chance:20}]}};
  assert.equal(hasConceptionEvent(carrier,conceptionEventKey('2026-11-07T22:40:00.000Z')),true);
});

test('ledger retains older encounters so distant flashbacks remain deduplicated',()=>{
  const carrier={};
  for(let i=0;i<105;i++)recordConceptionCheck(carrier,{eventKey:`turn:${i+1}`,position:i+1});
  assert.equal(carrier._conceptionChecks.length,105);
  assert.equal(latestConceptionCheck(carrier).position,105);
  assert.equal(hasConceptionEvent(carrier,'turn:1'),true);
});

test('UI encounter total merges the same timestamp across carrier ledgers',()=>{
  const user=[{eventKey:'rp:2026-11-07T22:40:00.000Z'}];
  const char=[{eventKey:'rp:2026-11-07T22:40:00.000Z'},{eventKey:'rp:2026-11-07T23:00:00.000Z'}];
  assert.equal(countUniqueConceptionEvents(user,char),2);
});
