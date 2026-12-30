import test from 'node:test';
import assert from 'node:assert/strict';
import {
  conceptionEventKey,
  hasConceptionEvent,
  recordConceptionCheck,
  latestConceptionCheck,
  countUniqueConceptionEvents,
  buildConceptionReceipt,
  annotateProcessedConceptionMarkers,
  insertConceptionReceiptMessage,
  removeConceptionReceiptMessages,
} from '../conception-tracker.js';

test('the authoritative receipt is inserted as a temporary system message in the generation array', () => {
  const messages = [
    { is_user: false, mes: 'Earlier assistant message' },
    { is_user: true, mes: 'Continue the scene' },
  ];
  const inserted = insertConceptionReceiptMessage(messages, '[PRIVATE RECEIPT] 1 completed check; 0 pending.');
  assert.ok(inserted);
  assert.equal(messages.length, 3);
  assert.equal(messages[1], inserted);
  assert.equal(inserted.is_system, true);
  assert.equal(inserted.is_user, false);
  assert.match(inserted.mes, /1 completed check; 0 pending/);
  assert.equal(removeConceptionReceiptMessages(messages), 1);
  assert.equal(messages.length, 2);
  assert.equal(messages[1].mes, 'Continue the scene');
});

test('inserting a receipt replaces a stale temporary receipt instead of stacking copies', () => {
  const messages = [{ is_user: true, mes: 'Continue' }];
  insertConceptionReceiptMessage(messages, 'receipt 1');
  insertConceptionReceiptMessage(messages, 'receipt 2');
  const receipts = messages.filter(message => message.extra?.__reproEphemeralConceptionReceipt);
  assert.equal(receipts.length, 1);
  assert.equal(receipts[0].mes, 'receipt 2');
});

test('different chat turns are distinct exposures even on the same RP day', () => {
  const first = conceptionEventKey('2026-11-07T22:40:00.000Z', 12);
  const second = conceptionEventKey('2026-11-07T22:40:00.000Z', 13);
  assert.equal(first, 'turn:12');
  assert.equal(second, 'turn:13');
  assert.notEqual(first, second);
});

test('the same chat turn cannot be checked twice, even if RP time changes', () => {
  const carrier = { _conceptionChecks: [] };
  const firstKey = conceptionEventKey('2026-11-07T22:40:00.000Z', 12);
  const repeatedKey = conceptionEventKey('2026-11-07T22:55:00.000Z', 12);
  assert.equal(firstKey, repeatedKey);
  assert.equal(hasConceptionEvent(carrier, firstKey), false);
  recordConceptionCheck(carrier, {
    eventKey: firstKey,
    rpDate: '2026-11-07T22:40:00.000Z',
    position: 12,
    cycleDay: 24,
    outcome: 'not_conceived',
  });
  assert.equal(hasConceptionEvent(carrier, repeatedKey), true);
  assert.equal(latestConceptionCheck(carrier).cycleDay, 24);
});

test('same physical turn is deduplicated from the saved cycle pool', () => {
  const carrier = {
    _conceptionPool: {
      exposures: [{ position: 12, eventKey: 'turn:12', rpDate: '2026-11-07T22:40:00.000Z', chance: 20 }],
    },
  };
  assert.equal(hasConceptionEvent(carrier, conceptionEventKey('2026-11-07T22:55:00.000Z', 12)), true);
});

test('legacy pool records without positions are matched conservatively by exact timestamp', () => {
  const carrier = { _conceptionPool: { exposures: [{ rpDate: '2026-11-07T22:40:00.000Z', chance: 20 }] } };
  assert.equal(hasConceptionEvent(carrier, conceptionEventKey('2026-11-07T22:40:00.000Z', 23), '2026-11-07T22:40:00.000Z'), true);
});

test('ledger retains older encounters so distant flashbacks remain deduplicated', () => {
  const carrier = {};
  for (let i = 0; i < 105; i++) {
    const position = i + 1;
    recordConceptionCheck(carrier, { eventKey: `turn:${position}`, position });
  }
  assert.equal(carrier._conceptionChecks.length, 105);
  assert.equal(latestConceptionCheck(carrier).position, 105);
  assert.equal(hasConceptionEvent(carrier, 'turn:1'), true);
});

test('unique physical event count merges the same chat position across carrier ledgers', () => {
  const user = [{ eventKey: 'turn:12', position: 12 }];
  const char = [{ eventKey: 'turn:12', position: 12 }, { eventKey: 'turn:19', position: 19 }];
  assert.equal(countUniqueConceptionEvents(user, char), 2);
});

test('AI receipt treats aggregate UI checks as completed, never pending', () => {
  const text = buildConceptionReceipt(2, [
    { who: 'user', ledger: [{ position: 12, rpDate: '2026-11-07T22:40:00.000Z', cycleDay: 24, outcome: 'not_conceived', exposureChance: 4 }] },
    { who: 'char', ledger: [] },
  ]);
  assert.match(text, /Aggregate conception-check calls already completed: 2/);
  assert.match(text, /UI counter counts completed check-function calls, NOT distinct physical ejaculations/);
  assert.match(text, /Multiple calls can refer to the SAME physical ejaculation/);
  assert.match(text, /message locations, NOT a count of physical exposures/);
  assert.match(text, /Multiple records may refer to one ejaculation/);
  assert.match(text, /Legacy\/unattributed completed check calls: 1/);
  assert.match(text, /PENDING CONCEPTION CHECKS: 0/);
  assert.match(text, /Missing details are NOT pending checks/);
  assert.match(text, /later RP timestamp.*does NOT prove a new ejaculation/);
});

test('two carrier records at one message position are reported as one physical event', () => {
  const text = buildConceptionReceipt(2, [
    { who: 'user', ledger: [{ position: 12, eventKey: 'turn:12' }] },
    { who: 'char', ledger: [{ position: 12, eventKey: 'turn:12' }] },
  ]);
  assert.match(text, /Distinct chat positions with saved checks: 1/);
  assert.match(text, /overlap at chat position\(s\) 12/);
  assert.match(text, /NOT proof of multiple physical ejaculations/);
});

test('prompt history receives a receipt only for a marker confirmed in the saved ledger', () => {
  const raw = 'He ejaculated inside her. <!-- [CONCEPTION_CHECK] -->';
  const done = annotateProcessedConceptionMarkers(raw, 12, [{ position: 12, eventKey: 'turn:12' }], []);
  assert.match(done, /USER-CARRIER conception check completed and saved/);
  assert.doesNotMatch(done, /<!--\s*\[CONCEPTION_CHECK\]/);

  const unverified = annotateProcessedConceptionMarkers(raw, 12, [], []);
  assert.equal(unverified, 'He ejaculated inside her. ');
});

test('prompt history distinguishes user and character carrier receipts', () => {
  const raw = '<!-- [CONCEPTION_CHECK:CHAR] -->';
  const result = annotateProcessedConceptionMarkers(raw, 21, [], [{ position: 21 }]);
  assert.match(result, /CHARACTER-CARRIER conception check completed and saved/);
  assert.doesNotMatch(result, /USER-CARRIER/);
});

const scannerSource = (await import('node:fs')).readFileSync(new URL('../scanner.js', import.meta.url), 'utf8');
const scannerStart = scannerSource.indexOf('export function looksLikeInternalRelease(text) {');
const scannerEnd = scannerSource.indexOf('\n}\n\n// After one saved check', scannerStart) + 2;
assert.ok(scannerStart >= 0 && scannerEnd > scannerStart, 'scanner release validator exists');
const releaseValidatorSource = scannerSource.slice(scannerStart, scannerEnd).replace('export function', 'function');
const looksLikeInternalRelease = new Function('stripThink', `${releaseValidatorSource}; return looksLikeInternalRelease;`)(text => String(text || ''));

test('completed internal ejaculation is eligible', () => {
  assert.equal(looksLikeInternalRelease('He ejaculated inside her.'), true);
  assert.equal(looksLikeInternalRelease('He came inside her.'), true);
  assert.equal(looksLikeInternalRelease('He released semen into her vagina.'), true);
  assert.equal(looksLikeInternalRelease('Он кончил внутрь неё.'), true);
});

test('aftermath or residual semen is not a new exposure', () => {
  assert.equal(looksLikeInternalRelease('Afterward, semen remained inside her.'), false);
  assert.equal(looksLikeInternalRelease('His cum was still inside her.'), false);
  assert.equal(looksLikeInternalRelease('He was still inside her; she was sore.'), false);
});

test('penetration and anticipation do not trigger an exposure', () => {
  assert.equal(looksLikeInternalRelease('He was thrusting inside her.'), false);
  assert.equal(looksLikeInternalRelease('He was about to come inside her.'), false);
});

test('past or remembered ejaculation does not trigger a new exposure', () => {
  assert.equal(looksLikeInternalRelease('He remembered coming inside her earlier.'), false);
  assert.equal(looksLikeInternalRelease('He had already come inside her.'), false);
  assert.equal(looksLikeInternalRelease('She recalled that he ejaculated inside her last time.'), false);
});

test('a female orgasm without semen is not an internal semen exposure', () => {
  assert.equal(looksLikeInternalRelease('She came inside him.'), false);
});

test('a second genuinely new ejaculation is eligible even on the same RP day', () => {
  assert.equal(looksLikeInternalRelease('After resting, he ejaculated inside her again.'), true);
});

const boundaryStart = scannerSource.indexOf("export function isDistinctNewEncounterAfterCheck(text, currentRpDate, previousRecord, interveningText = '') {");
const boundaryEnd = scannerSource.indexOf('\n}\n\nfunction previousCarrierConceptionRecord', boundaryStart) + 2;
assert.ok(boundaryStart >= 0 && boundaryEnd > boundaryStart, 'new-encounter boundary validator exists');
const boundarySource = scannerSource.slice(boundaryStart, boundaryEnd).replace('export function', 'function');
const isDistinctNewEncounterAfterCheck = new Function('stripThink', `${boundarySource}; return isDistinctNewEncounterAfterCheck;`)(text => String(text || ''));

test('a same-day repeated ejaculation marker without a new-round boundary is rejected', () => {
  const previous = { rpDate: '2026-11-07T20:00:00.000Z', position: 12 };
  assert.equal(isDistinctNewEncounterAfterCheck('He came inside her.', '2026-11-07T20:15:00.000Z', previous), false);
  assert.equal(isDistinctNewEncounterAfterCheck('Afterward, he came inside her.', '2026-11-07T20:15:00.000Z', previous), false);
});

test('a separate same-day encounter after rest or a new round is eligible', () => {
  const previous = { rpDate: '2026-11-07T20:00:00.000Z', position: 12 };
  assert.equal(isDistinctNewEncounterAfterCheck('After resting, they began another round and he ejaculated inside her.', '2026-11-07T20:45:00.000Z', previous), true);
  assert.equal(isDistinctNewEncounterAfterCheck('He ejaculated inside her again.', '2026-11-07T20:45:00.000Z', previous), false);
  assert.equal(isDistinctNewEncounterAfterCheck('He came inside her.', '2026-11-07T20:45:00.000Z', previous, 'They rested for an hour, then returned to bed and resumed sex.'), true);
  assert.equal(isDistinctNewEncounterAfterCheck('He came inside her.', '2026-11-07T20:45:00.000Z', previous, 'They rested for an hour.'), false);
});

test('a later RP date alone is not proof of a new physical encounter', () => {
  const previous = { rpDate: '2026-11-07T23:50:00.000Z', position: 12 };
  assert.equal(isDistinctNewEncounterAfterCheck('He came inside her.', '2026-11-08T00:10:00.000Z', previous), false);
  assert.equal(isDistinctNewEncounterAfterCheck('They resumed sex the next morning and he came inside her.', '2026-11-08T08:10:00.000Z', previous), true);
});
