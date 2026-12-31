import test from 'node:test';
import assert from 'node:assert/strict';
import {
  conceptionEventKey,
  extractConceptionMarkers,
  matchConceptionMarkersToEvidence,
  hasConceptionEvent,
  recordConceptionCheck,
  latestConceptionCheck,
  summarizeConceptionChecks,
  buildConceptionReceipt,
  annotateProcessedConceptionMarkers,
  composeConceptionSystemPrompt,
  installConceptionSystemPrompt,
} from '../conception-tracker.js';

test('the saved conception receipt is composed into the extension-owned system prompt', () => {
  const receipt = buildConceptionReceipt(1, [
    { who: 'user', ledger: [{ rpDate: '2026-11-07T22:40:00.000Z', cycleDay: 24, outcome: 'not_conceived', exposureChance: 4 }] },
  ]);
  const prompt = composeConceptionSystemPrompt('[REPRO TRACKER] NORMAL', receipt);
  assert.match(prompt, /^\[REPRO TRACKER\] NORMAL/);
  assert.match(prompt, /PRIVATE CONCEPTION CHECK HISTORY/);
  assert.match(prompt, /COMPLETED AND SAVED/);
  assert.match(prompt, /PENDING CONCEPTION CHECKS: 0/);
  assert.match(prompt, /A later new ejaculation in the same encounter\/round\/reply\/day is a new exposure/);
  assert.match(prompt, /same round, same response, or same RP day/);
  assert.doesNotMatch(prompt, /separate renewed sexual round after a rest/);
});

test('the actual prompt installer sends the receipt as IN-CHAT SYSTEM content', () => {
  const receipt = buildConceptionReceipt(1, [
    { who: 'user', ledger: [{ rpDate: '2026-11-07T22:40:00.000Z', cycleDay: 24, outcome: 'not_conceived', exposureChance: 4 }] },
  ]);
  const calls = [];
  const registry = {};
  const first = installConceptionSystemPrompt({
    setPrompt: (...args) => calls.push(args),
    promptKey: 'reproductive-system',
    inChatPosition: 1,
    systemRole: 0,
    promptRegistry: registry,
    basePrompt: '[REPRO TRACKER] NORMAL',
    pregnancyPrompt: '[PREGNANCY STATE]',
    receipt,
  });
  assert.equal(first.changed, true);
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], 'reproductive-system');
  assert.equal(calls[0][2], 1);
  assert.equal(calls[0][3], 0);
  assert.equal(calls[0][5], 0);
  assert.match(calls[0][1], /PRIVATE CONCEPTION CHECK HISTORY/);
  assert.match(calls[0][1], /PENDING CONCEPTION CHECKS: 0/);

  registry['reproductive-system'] = {
    value: calls[0][1], position: 1, depth: 0, role: 0,
  };
  const unchanged = installConceptionSystemPrompt({
    setPrompt: (...args) => calls.push(args),
    promptKey: 'reproductive-system',
    inChatPosition: 1,
    systemRole: 0,
    promptRegistry: registry,
    basePrompt: '[REPRO TRACKER] NORMAL',
    pregnancyPrompt: '[PREGNANCY STATE]',
    receipt,
  });
  assert.equal(unchanged.changed, false);
  assert.equal(calls.length, 1);

  const updatedReceipt = buildConceptionReceipt(2, [
    { who: 'user', ledger: [
      { rpDate: '2026-11-07T22:40:00.000Z', cycleDay: 24, outcome: 'not_conceived', exposureChance: 4 },
      { rpDate: '2026-11-07T23:10:00.000Z', cycleDay: 24, outcome: 'not_conceived', exposureChance: 4 },
    ] },
  ]);
  const updated = installConceptionSystemPrompt({
    setPrompt: (...args) => calls.push(args),
    promptKey: 'reproductive-system',
    inChatPosition: 1,
    systemRole: 0,
    promptRegistry: registry,
    basePrompt: '[REPRO TRACKER] NORMAL',
    pregnancyPrompt: '[PREGNANCY STATE]',
    receipt: updatedReceipt,
  });
  assert.equal(updated.changed, true);
  assert.equal(calls.length, 2);
  assert.match(calls[1][1], /Completed conception-check function calls \(UI total\): 2/);
});

test('different chat turns are distinct exposures even on the same RP day', () => {
  const first = conceptionEventKey('2026-11-07T22:40:00.000Z', 12);
  const second = conceptionEventKey('2026-11-07T22:40:00.000Z', 13);
  assert.equal(first, 'turn:12');
  assert.equal(second, 'turn:13');
  assert.notEqual(first, second);
});

test('each ejaculation marker in one reply receives its own event key', () => {
  const first = conceptionEventKey('2026-11-07T22:40:00.000Z', 12, 1);
  const second = conceptionEventKey('2026-11-07T22:40:00.000Z', 12, 2);
  const tenth = conceptionEventKey('2026-11-07T22:40:00.000Z', 12, 10);
  assert.equal(first, 'turn:12');
  assert.equal(second, 'turn:12:event:2');
  assert.equal(tenth, 'turn:12:event:10');
  assert.notEqual(first, second);
  assert.notEqual(second, tenth);
});

test('ten conception markers in one reply are extracted as ten distinct ejaculation checks', () => {
  const text = Array.from({ length: 10 }, (_, i) => `ejaculation ${i + 1} <!-- [CONCEPTION_CHECK] -->`).join('\n');
  const markers = extractConceptionMarkers(text, /<!--(?:(?!-->)[\s\S])*?\[CONCEPTION_CHECK\](?:(?!-->)[\s\S])*?-->/i);
  assert.equal(markers.length, 10);
  assert.deepEqual(markers.map(item => item.eventIndex), [1,2,3,4,5,6,7,8,9,10]);
});

test('each distinct ejaculation segment can support one marker, including multiple ejaculations in one continuous reply', () => {
  const text = 'He ejaculated inside her. <!-- [CONCEPTION_CHECK] --> He came inside her again. <!-- [CONCEPTION_CHECK] --> His cum shot into her womb a third time. <!-- [CONCEPTION_CHECK] -->';
  const markers = extractConceptionMarkers(text, /<!--(?:(?!-->)[\s\S])*?\[CONCEPTION_CHECK\](?:(?!-->)[\s\S])*?-->/i);
  const accepted = matchConceptionMarkersToEvidence(text, markers, evidence => looksLikeInternalRelease(evidence));
  assert.equal(accepted.length, 3);
  assert.deepEqual(accepted.map(event => event.eventIndex), [1,2,3]);
});

test('ten distinct completed ejaculations in one RP day each validate as one check', () => {
  const text = Array.from({ length: 10 }, (_, i) => `He ejaculated inside her for release ${i + 1}. <!-- [CONCEPTION_CHECK] -->`).join(' ');
  const markers = extractConceptionMarkers(text, /<!--(?:(?!-->)[\s\S])*?\[CONCEPTION_CHECK\](?:(?!-->)[\s\S])*?-->/i);
  const accepted = matchConceptionMarkersToEvidence(text, markers, evidence => looksLikeInternalRelease(evidence));
  assert.equal(accepted.length, 10);
  assert.deepEqual(accepted.map(event => event.eventIndex), [1,2,3,4,5,6,7,8,9,10]);
});

test('separate semen pulses are independently checkable in the same uninterrupted encounter', () => {
  const text = 'The first pulse sends a thick rope of cum into her womb. <!-- [CONCEPTION_CHECK] --> The second pulse follows immediately; another stream of semen coats her womb. <!-- [CONCEPTION_CHECK] --> The third pulse follows; another spurt of seed enters her body. <!-- [CONCEPTION_CHECK] -->';
  const markers = extractConceptionMarkers(text, /<!--(?:(?!-->)[\s\S])*?\[CONCEPTION_CHECK\](?:(?!-->)[\s\S])*?-->/i);
  const accepted = matchConceptionMarkersToEvidence(text, markers, evidence => looksLikeInternalRelease(evidence));
  assert.equal(accepted.length, 3);
  assert.deepEqual(accepted.map(event => event.eventIndex), [1, 2, 3]);
});

test('an aftermath marker cannot reuse the first ejaculation prose as a second check', () => {
  const text = 'He ejaculated inside her. <!-- [CONCEPTION_CHECK] --> She rested against his chest, his cum still inside her. <!-- [CONCEPTION_CHECK] -->';
  const markers = extractConceptionMarkers(text, /<!--(?:(?!-->)[\s\S])*?\[CONCEPTION_CHECK\](?:(?!-->)[\s\S])*?-->/i);
  const accepted = matchConceptionMarkersToEvidence(text, markers, evidence => looksLikeInternalRelease(evidence));
  assert.equal(accepted.length, 1);
});

test('a genuinely new ejaculation needs no rest or new-round wording', () => {
  const text = 'He ejaculated inside her. <!-- [CONCEPTION_CHECK] --> He came inside her again without stopping. <!-- [CONCEPTION_CHECK] -->';
  const markers = extractConceptionMarkers(text, /<!--(?:(?!-->)[\s\S])*?\[CONCEPTION_CHECK\](?:(?!-->)[\s\S])*?-->/i);
  const accepted = matchConceptionMarkersToEvidence(text, markers, evidence => looksLikeInternalRelease(evidence));
  assert.equal(accepted.length, 2);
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

test('multiple ejaculations in the same chat message are saved separately and idempotently', () => {
  const carrier = { _conceptionChecks: [] };
  for (let eventIndex = 1; eventIndex <= 10; eventIndex++) {
    const eventKey = conceptionEventKey('2026-11-07T22:40:00.000Z', 12, eventIndex);
    assert.equal(hasConceptionEvent(carrier, eventKey), false);
    assert.equal(recordConceptionCheck(carrier, { eventKey, position: 12, eventIndex, outcome: 'not_conceived' }), true);
    assert.equal(hasConceptionEvent(carrier, eventKey), true);
  }
  assert.equal(carrier._conceptionChecks.length, 10);
  assert.equal(recordConceptionCheck(carrier, { eventKey: 'turn:12:event:10', position: 12, eventIndex: 10 }), false);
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

test('UI summary counts saved check records, not distinct chat-message positions', () => {
  const summary = summarizeConceptionChecks(3,
    [
      { position: 12, verifiedExposure: true },
      { position: 16, verifiedExposure: false },
    ],
    [
      { position: 20, verifiedExposure: true },
    ],
  );
  assert.equal(summary.completedChecks, 3);
  assert.equal(summary.verifiedExposureChecks, 2);
  assert.equal(summary.legacyRecords, 1);
  assert.equal(summary.unlinkedLegacyCalls, 0);
  assert.equal(summary.records.length, 3);
});

test('UI displays saved check total and individual carrier records, never message-position encounter counts', async () => {
  const fs = await import('node:fs');
  const uiSource = fs.readFileSync(new URL('../ui.js', import.meta.url), 'utf8');
  assert.match(uiSource, /summarizeConceptionChecks\(counters\.checks, userLedger, charLedger\)/);
  assert.match(uiSource, /\$\{savedChecks\} checks \/ \$\{counters\.conceptions/);
  assert.match(uiSource, /repro-conception-history/);
  assert.match(uiSource, /Latest saved check:/);
  assert.match(uiSource, /const latestRecord = recent\[0\] \|\| null/);
  assert.match(uiSource, /cyclePoolChance/);
  assert.match(uiSource, /poolExposureCount/);
  assert.doesNotMatch(uiSource, /countUniqueConceptionEvents/);
  assert.doesNotMatch(uiSource, /tracked encounters/);
});

test('accepted check refreshes UI and AI receipt and triggers the blue info notification', async () => {
  const fs = await import('node:fs');
  const pregnancySource = fs.readFileSync(new URL('../pregnancy.js', import.meta.url), 'utf8');
  const notificationsSource = fs.readFileSync(new URL('../notifications.js', import.meta.url), 'utf8');
  const start = pregnancySource.indexOf('export function checkConception(');
  const end = pregnancySource.indexOf('export function terminatePregnancy', start);
  assert.ok(start >= 0 && end > start);
  const fn = pregnancySource.slice(start, end);
  assert.ok(fn.indexOf('recordConceptionCheck(p,') < fn.indexOf('p._stats.checks++'));
  assert.match(fn, /Conception check saved[\s\S]*?'info'/);
  assert.match(fn, /_syncUI\(\)/);
  assert.match(fn, /_updatePromptInjection\(\)/);
  assert.match(notificationsSource, /\.custom-notification\.info[\s\S]*?#4a9eff/);
});

test('AI receipt lists completed checks and never describes missing detail as pending', () => {
  const text = buildConceptionReceipt(2, [
    { who: 'user', ledger: [{ position: 12, rpDate: '2026-11-07T22:40:00.000Z', cycleDay: 24, outcome: 'not_conceived', exposureChance: 4 }] },
    { who: 'char', ledger: [] },
  ]);
  assert.match(text, /Completed conception-check function calls \(UI total\): 2/);
  assert.match(text, /NOT chat messages or inferred physical encounters/);
  assert.match(text, /Every listed check is already completed and saved/);
  assert.match(text, /Older completed check calls without detailed per-carrier records: 1/);
  assert.match(text, /PENDING CONCEPTION CHECKS: 0/);
  assert.match(text, /later message, later RP timestamp.*does not by itself create a new ejaculation/);
  assert.doesNotMatch(text, /Distinct chat positions/);
  assert.doesNotMatch(text, /tracked encounter count/);
});

test('two saved carrier records are presented as completed calls, not physical encounter counts', () => {
  const text = buildConceptionReceipt(2, [
    { who: 'user', ledger: [{ position: 12, eventKey: 'turn:12', outcome: 'not_conceived' }] },
    { who: 'char', ledger: [{ position: 12, eventKey: 'turn:12', outcome: 'not_conceived' }] },
  ]);
  assert.match(text, /USER CARRIER — 1 COMPLETED SAVED CHECK/);
  assert.match(text, /CHAR CARRIER — 1 COMPLETED SAVED CHECK/);
  assert.match(text, /NOT chat messages or inferred physical encounters/);
  assert.doesNotMatch(text, /one physical event/);
});

test('the generation interceptor refreshes the receipt before prompt construction', async () => {
  const fs = await import('node:fs');
  const promptSource = fs.readFileSync(new URL('../prompts.js', import.meta.url), 'utf8');
  const handlerSource = fs.readFileSync(new URL('../message-handler.js', import.meta.url), 'utf8');
  assert.match(promptSource, /installConceptionSystemPrompt\([\s\S]*?basePrompt: getBasePrompt\(\),[\s\S]*?pregnancyPrompt: getPregnancyPrompt\(\),[\s\S]*?receipt: getConceptionReceiptPrompt\(\)/);
  assert.match(promptSource, /setPrompt: setExtensionPrompt/);
  assert.match(handlerSource, /export function filterTrackerContext\(messages\)[\s\S]*?updatePromptInjection\(\);/);
  assert.doesNotMatch(handlerSource, /insertConceptionReceiptMessage\(messages/);
});

test('prompt history receives a receipt only for a marker confirmed in the saved ledger', () => {
  const raw = 'He ejaculated inside her. <!-- [CONCEPTION_CHECK] -->';
  const done = annotateProcessedConceptionMarkers(raw, 12, [{ position: 12, eventKey: 'turn:12' }], []);
  assert.match(done, /USER-CARRIER conception check 1 COMPLETED AND SAVED/);
  assert.doesNotMatch(done, /<!--\s*\[CONCEPTION_CHECK\]/);

  const unverified = annotateProcessedConceptionMarkers(raw, 12, [], []);
  assert.equal(unverified, 'He ejaculated inside her. ');
});

test('prompt history distinguishes user and character carrier receipts', () => {
  const raw = '<!-- [CONCEPTION_CHECK:CHAR] -->';
  const result = annotateProcessedConceptionMarkers(raw, 21, [], [{ position: 21 }]);
  assert.match(result, /CHARACTER-CARRIER conception check 1 COMPLETED AND SAVED/);
  assert.doesNotMatch(result, /USER-CARRIER/);
});

const scannerSource = (await import('node:fs')).readFileSync(new URL('../scanner.js', import.meta.url), 'utf8');
const scannerStart = scannerSource.indexOf('export function looksLikeInternalRelease(text) {');
const scannerEnd = scannerSource.indexOf('\n}\n\n// A withdrawal scene', scannerStart) + 2;
assert.ok(scannerStart >= 0 && scannerEnd > scannerStart, 'scanner release validator exists');
const releaseValidatorSource = scannerSource.slice(scannerStart, scannerEnd).replace('export function', 'function');
const looksLikeInternalRelease = new Function('stripThink', `${releaseValidatorSource}; return looksLikeInternalRelease;`)(text => String(text || ''));

test('completed internal ejaculation is eligible', () => {
  assert.equal(looksLikeInternalRelease('He ejaculated inside her.'), true);
  assert.equal(looksLikeInternalRelease('He came inside her.'), true);
  assert.equal(looksLikeInternalRelease('He released semen into her vagina.'), true);
  assert.equal(looksLikeInternalRelease('Он кончил внутрь неё.'), true);
});

test('third-person natural prose, including the real test sentence, is recognized', () => {
  assert.equal(looksLikeInternalRelease('With come, thick and hot, ropes of it painting her insides while he shook through it.'), true);
  assert.equal(looksLikeInternalRelease('His cum painted her insides.'), true);
  assert.equal(looksLikeInternalRelease('Thick ropes of his cum coated her insides as he shuddered.'), true);
  assert.equal(looksLikeInternalRelease('He is cumming inside her.'), true);
  assert.equal(looksLikeInternalRelease('He cums inside her.'), true);
});

test('hypothetical, clinical, location and non-vaginal descriptions are rejected', () => {
  assert.equal(looksLikeInternalRelease('He wanted his cum to fill her insides.'), false);
  assert.equal(looksLikeInternalRelease('He joked that his cum could paint her insides.'), false);
  assert.equal(looksLikeInternalRelease('The semen sample was poured into her vagina.'), false);
  assert.equal(looksLikeInternalRelease('The cum was coating her insides as he pulled away.'), false);
  assert.equal(looksLikeInternalRelease('He came inside her bedroom.'), false);
  assert.equal(looksLikeInternalRelease('He came inside her house.'), false);
  assert.equal(looksLikeInternalRelease('He ejaculated inside her mouth.'), false);
});

test('future, conditional, and non-vaginal deposition descriptions are rejected', () => {
  assert.equal(looksLikeInternalRelease('His cum will coat her insides.'), false);
  assert.equal(looksLikeInternalRelease('His cum may fill her insides.'), false);
  assert.equal(looksLikeInternalRelease('If he cums inside her, she could get pregnant.'), false);
  assert.equal(looksLikeInternalRelease('He could not come inside her.'), false);
  assert.equal(looksLikeInternalRelease('His cum painted her dress.'), false);
  assert.equal(looksLikeInternalRelease('He came inside her bed.'), false);
  assert.equal(looksLikeInternalRelease('His semen flowed into her mouth.'), false);
});

test('aftermath or residual semen is not a new exposure', () => {
  assert.equal(looksLikeInternalRelease('Afterward, semen remained inside her.'), false);
  assert.equal(looksLikeInternalRelease('His cum was still inside her.'), false);
  assert.equal(looksLikeInternalRelease('He was still inside her; she was sore.'), false);
  assert.equal(looksLikeInternalRelease('His cum kept coating her insides as he pulled away.'), false);
  assert.equal(looksLikeInternalRelease('The cum continued to coat her insides after he withdrew.'), false);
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


test('the exact RP semen-deposition narration in the user screenshot is recognized', () => {
  const scene = 'The first pulse is violent. A thick, hot rope of cum shooting straight against her cervix, filling the space where the PA presses, coating her womb. He groans, long and broken, his whole body shuddering with the force of it. The second pulse follows immediately, and the third, each one making his hips jerk forward instinctively, driving deeper, as if he can physically push his seed past her cervix and into her body.';
  assert.equal(looksLikeInternalRelease(scene), true);
});

test('a new ejaculation remains eligible after a prior check without requiring another sexual round', () => {
  assert.equal(looksLikeInternalRelease('He ejaculated inside her again.'), true);
  assert.equal(looksLikeInternalRelease('His cum shot into her womb again.'), true);
  assert.doesNotMatch(scannerSource, /isDistinctNewEncounterAfterCheck/);
  assert.doesNotMatch(scannerSource, /previousCarrierConceptionRecord/);
});

test('same-ejaculation aftermath and residual descriptions remain ineligible', () => {
  assert.equal(looksLikeInternalRelease('Afterward, his cum was still inside her.'), false);
  assert.equal(looksLikeInternalRelease('She remembered that he came inside her earlier.'), false);
  assert.equal(looksLikeInternalRelease('The same ejaculation continued to coat her insides.'), false);
});

test('the scanner counts every valid marker as an individual ejaculation event', () => {
  assert.match(scannerSource, /extractConceptionMarkers\(text, CONCEPTION_RE_STRICT\)/);
  assert.match(scannerSource, /matchConceptionMarkersToEvidence\(/);
  assert.match(scannerSource, /matchConceptionMarkersToEvidence\([\s\S]*?userMarkers/);
  assert.match(scannerSource, /matchConceptionMarkersToEvidence\([\s\S]*?charMarkers/);
});

test('one valid marker equals one saved check call; each marker in the reply is processed separately', async () => {
  const fs = await import('node:fs');
  const pregnancySource = fs.readFileSync(new URL('../pregnancy.js', import.meta.url), 'utf8');
  const handlerSource = fs.readFileSync(new URL('../message-handler.js', import.meta.url), 'utf8');
  assert.match(pregnancySource, /for \(const event of events\)/);
  assert.match(pregnancySource, /eventIndex: event\.eventIndex \|\| 1/);
  assert.match(handlerSource, /for \(const event of events\)/);
  assert.match(handlerSource, /eventIndex: event\.eventIndex \|\| 1/);
  assert.doesNotMatch(handlerSource, /_lastConceptionRollAt === positionId/);
  assert.doesNotMatch(handlerSource, /_lastCharConceptionRollAt === positionId/);
});

test('the AI prompt explicitly requires one marker per ejaculation, not per encounter', async () => {
  const fs = await import('node:fs');
  const promptSource = fs.readFileSync(new URL('../prompts.js', import.meta.url), 'utf8');
  assert.match(promptSource, /PER DISTINCT COMPLETED INTERNAL EJACULATION, NOT per encounter/);
  assert.match(promptSource, /Ten distinct completed internal ejaculations require ten markers and ten checks/);
  assert.match(promptSource, /Do not require resting, a break, or starting another round/);
  assert.doesNotMatch(promptSource, /only emit another marker if the narration clearly establishes a separate new sexual round/);
});


function makeReceiptLedger(count, prefix = 'U') {
  return Array.from({ length: count }, (_, index) => ({
    rpDate: new Date(Date.UTC(2026, 0, index + 1)).toISOString(),
    cycleDay: index + 1,
    outcome: 'not_conceived',
    exposureChance: index,
    eventText: `${prefix}-record-${index + 1}`,
  }));
}

test('AI receipt shows all ten records when a carrier has ten or fewer checks', () => {
  for (const count of [1, 10]) {
    const ledger = makeReceiptLedger(count);
    const receipt = buildConceptionReceipt(count, [{ who: 'user', ledger }]);
    assert.match(receipt, new RegExp(`USER CARRIER — ${count} COMPLETED SAVED CHECK`));
    for (let check = 1; check <= count; check++) {
      assert.match(receipt, new RegExp(`check ${check}: COMPLETED AND SAVED`));
    }
    assert.doesNotMatch(receipt, /Older completed check records omitted from this carrier/);
    assert.equal(ledger.length, count);
  }
});

test('AI receipt rolls forward to checks 2–11 when a carrier has eleven checks', () => {
  const ledger = makeReceiptLedger(11);
  const receipt = buildConceptionReceipt(11, [{ who: 'user', ledger }]);
  assert.match(receipt, /Older completed check records omitted from this carrier.s detailed prompt: 1/);
  assert.doesNotMatch(receipt, /check 1: COMPLETED AND SAVED/);
  for (let check = 2; check <= 11; check++) {
    assert.match(receipt, new RegExp(`check ${check}: COMPLETED AND SAVED`));
  }
  assert.match(receipt, /USER CARRIER — 11 COMPLETED SAVED CHECK/);
  assert.equal(ledger.length, 11);
  assert.equal(ledger[0].eventText, 'U-record-1');
});

test('AI receipt rolls forward to checks 3–12 when a carrier has twelve checks', () => {
  const ledger = makeReceiptLedger(12);
  const receipt = buildConceptionReceipt(12, [{ who: 'user', ledger }]);
  assert.match(receipt, /omitted from this carrier.s detailed prompt: 2/);
  assert.doesNotMatch(receipt, /check 1: COMPLETED AND SAVED/);
  assert.doesNotMatch(receipt, /check 2: COMPLETED AND SAVED/);
  for (let check = 3; check <= 12; check++) {
    assert.match(receipt, new RegExp(`check ${check}: COMPLETED AND SAVED`));
  }
  assert.equal(ledger.length, 12);
});

test('AI receipt rolls forward to checks 4–13 when a carrier has thirteen checks', () => {
  const ledger = makeReceiptLedger(13);
  const receipt = buildConceptionReceipt(13, [{ who: 'user', ledger }]);
  assert.match(receipt, /omitted from this carrier.s detailed prompt: 3/);
  for (let check = 1; check <= 3; check++) {
    assert.doesNotMatch(receipt, new RegExp(`check ${check}: COMPLETED AND SAVED`));
  }
  for (let check = 4; check <= 13; check++) {
    assert.match(receipt, new RegExp(`check ${check}: COMPLETED AND SAVED`));
  }
  assert.match(receipt, /PENDING CONCEPTION CHECKS: 0/);
  assert.equal(ledger.length, 13);
});

test('ten-record prompt limit is independent per carrier and never truncates saved ledgers', () => {
  const userLedger = makeReceiptLedger(13, 'U');
  const partnerLedger = makeReceiptLedger(2, 'P');
  const receipt = buildConceptionReceipt(15, [
    { who: 'user', ledger: userLedger },
    { who: 'char', ledger: partnerLedger },
  ]);

  assert.match(receipt, /USER CARRIER — 13 COMPLETED SAVED CHECK/);
  assert.match(receipt, /CHAR CARRIER — 2 COMPLETED SAVED CHECK/);
  assert.match(receipt, /omitted from this carrier.s detailed prompt: 3/);
  assert.doesNotMatch(receipt, /omitted from this carrier.s detailed prompt: 0/);
  assert.match(receipt, /check 4: COMPLETED AND SAVED/);
  assert.match(receipt, /check 13: COMPLETED AND SAVED/);
  assert.match(receipt, /CHAR CARRIER[\s\S]*?check 1: COMPLETED AND SAVED[\s\S]*?check 2: COMPLETED AND SAVED/);
  assert.doesNotMatch(receipt, /check 3: COMPLETED AND SAVED/);
  assert.equal(userLedger.length, 13);
  assert.equal(partnerLedger.length, 2);
  assert.equal(userLedger[0].eventText, 'U-record-1');
  assert.equal(partnerLedger[0].eventText, 'P-record-1');
  assert.match(receipt, /Carrier-specific saved check records: 15/);
  assert.match(receipt, /PENDING CONCEPTION CHECKS: 0/);
});
