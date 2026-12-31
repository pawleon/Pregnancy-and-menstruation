// Per-carrier conception-check ledger.
// The AI receives only the ten newest detailed records per carrier. The full
// per-chat ledger remains untouched for the UI, duplicate protection, and audits.
const MAX_CONCEPTION_RECEIPT_RECORDS_PER_CARRIER = 10;
// A check belongs to the assistant message that reports the completed exposure,
// not to RP clock time. RP timestamps may advance during one continuous scene,
// while two distinct exposures may occur on the same RP day (or minute).

function validPosition(position) {
    const n = Number(position);
    return Number.isSafeInteger(n) && n > 0 ? n : null;
}

function rpTimestamp(rpDate) {
    if (!rpDate) return null;
    const timestamp = new Date(rpDate).getTime();
    return Number.isFinite(timestamp) ? new Date(timestamp).toISOString() : null;
}

export function conceptionEventKey(rpDate, position = null, eventIndex = 1) {
    const turn = validPosition(position);
    const ordinal = Math.max(1, Math.trunc(Number(eventIndex) || 1));
    if (turn !== null) return ordinal === 1 ? `turn:${turn}` : `turn:${turn}:event:${ordinal}`;
    const timestamp = rpTimestamp(rpDate);
    return timestamp ? (ordinal === 1 ? `rp:${timestamp}` : `rp:${timestamp}:event:${ordinal}`) : null;
}

// Return one marker descriptor per explicit CONCEPTION_CHECK tag. A model can
// emit several tags in one assistant reply when several distinct ejaculations
// occur in that reply; each marker gets its own stable per-message ordinal.
export function extractConceptionMarkers(text, markerPattern) {
    const source = String(text || '');
    if (!(markerPattern instanceof RegExp)) return [];
    const flags = markerPattern.flags.includes('g') ? markerPattern.flags : `${markerPattern.flags}g`;
    const matcher = new RegExp(markerPattern.source, flags);
    return [...source.matchAll(matcher)].map((match, index) => ({
        eventIndex: index + 1,
        marker: match[0],
        start: match.index ?? -1,
        end: (match.index ?? -1) + match[0].length,
    }));
}


// Match each explicit marker to one distinct prose segment. A marker normally
// follows its ejaculation, so the preceding segment is preferred. If a model
// places the first marker before the prose, the following segment may be used
// once. A single prose segment can never justify two markers.
export function matchConceptionMarkersToEvidence(text, markers, validateEvidence) {
    const source = String(text || '');
    if (!Array.isArray(markers) || typeof validateEvidence !== 'function') return [];
    const ordered = [...markers].sort((a, b) => (Number(a?.start) || 0) - (Number(b?.start) || 0));
    const segments = [];
    let cursor = 0;
    for (const marker of ordered) {
        const start = Math.max(cursor, Math.min(source.length, Number(marker?.start) || 0));
        const end = Math.max(start, Math.min(source.length, Number(marker?.end) || start));
        segments.push(source.slice(cursor, start));
        cursor = end;
    }
    segments.push(source.slice(cursor));

    const usedSegments = new Set();
    const accepted = [];
    for (let index = 0; index < ordered.length; index++) {
        // Prefer the prose immediately before this marker. The following
        // segment is only a fallback for markers placed before their prose.
        const candidates = [index, index + 1];
        let segmentIndex = -1;
        for (const candidate of candidates) {
            if (usedSegments.has(candidate)) continue;
            const evidenceText = segments[candidate] || '';
            if (evidenceText.trim() && validateEvidence(evidenceText, ordered[index])) {
                segmentIndex = candidate;
                break;
            }
        }
        if (segmentIndex < 0) continue;
        usedSegments.add(segmentIndex);
        accepted.push({
            eventIndex: Number(ordered[index]?.eventIndex) || index + 1,
            evidenceText: segments[segmentIndex].trim(),
            markerStart: ordered[index]?.start ?? null,
            evidenceSegmentIndex: segmentIndex,
            verifiedExposure: true,
        });
    }
    return accepted;
}

function matchesLegacyTimestamp(item, timestamp) {
    if (!timestamp || !item || validPosition(item.position) !== null) return false;
    const itemTimestamp = rpTimestamp(item.rpDate);
    return itemTimestamp === timestamp;
}

export function hasConceptionEvent(carrier, eventKey, rpDate = null) {
    if (!eventKey) return false;
    const ledger = Array.isArray(carrier?._conceptionChecks) ? carrier._conceptionChecks : [];
    const pool = Array.isArray(carrier?._conceptionPool?.exposures)
        ? carrier._conceptionPool.exposures : [];

    const isAdditionalEventInTurn = /:event:\d+$/.test(eventKey);
    if (ledger.some(item => item?.eventKey === eventKey)) return true;
    if (pool.some(item => item?.eventKey === eventKey)) return true;

    // A normal turn key identifies the first marker in a message and remains
    // compatible with older ledgers. Additional marker ordinals in that same
    // message are separate ejaculations and must not be blocked by event #1.
    if (eventKey.startsWith('turn:') && !isAdditionalEventInTurn) {
        const position = Number(eventKey.slice(5));
        if (ledger.some(item => validPosition(item?.position) === position)) return true;
        if (pool.some(item => validPosition(item?.position) === position)) return true;
        const timestamp = rpTimestamp(rpDate);
        return ledger.some(item => matchesLegacyTimestamp(item, timestamp))
            || pool.some(item => matchesLegacyTimestamp(item, timestamp));
    }

    if (!eventKey.startsWith('rp:')) return false;
    const timestamp = eventKey.slice(3).replace(/:event:\d+$/, '');
    if (isAdditionalEventInTurn) return false;
    return ledger.some(item => matchesLegacyTimestamp(item, timestamp))
        || pool.some(item => rpTimestamp(item?.rpDate) === timestamp);
}

export function recordConceptionCheck(carrier, entry) {
    if (!carrier || !entry || typeof entry !== 'object') return false;
    const previous = Array.isArray(carrier._conceptionChecks) ? carrier._conceptionChecks : [];
    const position = validPosition(entry.position);
    const additionalEventInTurn = /:event:\d+$/.test(String(entry.eventKey || ''));
    const duplicate = previous.some(item =>
        (entry.eventKey && item?.eventKey === entry.eventKey)
        || (!additionalEventInTurn && position !== null && validPosition(item?.position) === position));
    if (duplicate) return false;
    carrier._conceptionChecks = [...previous, { ...entry, position, verifiedExposure: entry.verifiedExposure === true }];
    return true;
}

// Count saved check records, never infer physical encounters from message positions.
// `position`/`eventKey` are idempotency keys for rescans of the same chat message;
// they are not biological encounter identities.
export function summarizeConceptionChecks(totalCheckCalls = 0, ...ledgers) {
    const records = ledgers.flatMap(ledger => Array.isArray(ledger) ? ledger : []);
    const verifiedRecords = records.filter(record => record?.verifiedExposure === true);
    const legacyRecords = records.length - verifiedRecords.length;
    const declaredTotal = Math.max(0, Math.trunc(Number(totalCheckCalls) || 0));
    const total = Math.max(declaredTotal, records.length);
    const unlinkedLegacyCalls = Math.max(0, declaredTotal - records.length);
    return {
        completedChecks: total,
        verifiedExposureChecks: verifiedRecords.length,
        legacyRecords,
        unlinkedLegacyCalls,
        records,
    };
}

// Retained for compatibility with older imports. This reports the number of
// stored check records, not unique physical encounters.
export function countUniqueConceptionEvents(...ledgers) {
    return ledgers.reduce((sum, ledger) => sum + (Array.isArray(ledger) ? ledger.length : 0), 0);
}

export function latestConceptionCheck(carrier) {
    const ledger = Array.isArray(carrier?._conceptionChecks) ? carrier._conceptionChecks : [];
    return ledger.length ? ledger[ledger.length - 1] : null;
}



export const EPHEMERAL_CONCEPTION_RECEIPT_KEY = '__reproEphemeralConceptionReceipt';

// Add the current saved tracker state to the actual generation-interceptor
// message array. SillyTavern calls this array immediately before prompt build;
// a transient system message makes delivery independent of extension-prompt
// refresh timing. The host handler removes it after generation.
export function insertConceptionReceiptMessage(messages, receipt) {
    if (!Array.isArray(messages) || !String(receipt || '').trim()) return null;
    removeConceptionReceiptMessages(messages);
    const message = {
        is_user: false,
        is_system: true,
        name: 'Reproductive Tracker (private system state)',
        send_date: Date.now(),
        mes: String(receipt),
        extra: { [EPHEMERAL_CONCEPTION_RECEIPT_KEY]: true },
    };
    messages.splice(Math.max(0, messages.length - 1), 0, message);
    return message;
}

export function removeConceptionReceiptMessages(messages) {
    if (!Array.isArray(messages)) return 0;
    let removed = 0;
    for (let i = messages.length - 1; i >= 0; i--) {
        if (messages[i]?.extra?.[EPHEMERAL_CONCEPTION_RECEIPT_KEY]) {
            messages.splice(i, 1);
            removed++;
        }
    }
    return removed;
}

// Build the private state receipt injected into every generation. Aggregate UI
// checks are authoritative completed calls even when an old chat lacks details
// in the per-carrier ledger; missing detail must never be presented as pending.
export function buildConceptionReceipt(totalChecks = 0, carriers = []) {
    const total = Math.max(0, Math.trunc(Number(totalChecks) || 0));
    const entries = (Array.isArray(carriers) ? carriers : []).map(item => ({
        who: String(item?.who || 'unknown'),
        ledger: Array.isArray(item?.ledger) ? item.ledger : [],
        pool: item?.pool && typeof item.pool === 'object' ? item.pool : null,
    }));
    const recordedCalls = entries.reduce((sum, item) => sum + item.ledger.length, 0);
    const legacyCalls = Math.max(0, total - recordedCalls);
    const lines = [
        '[PRIVATE CONCEPTION CHECK HISTORY — AUTHORITATIVE EXTENSION STATE]',
        'This history is provided to the AI on every generation. It is not story content and must never be revealed to RP characters.',
        `Completed conception-check function calls (UI total): ${total}.`,
        'This total counts completed check calls, NOT chat messages or inferred physical encounters.',
        'A saved check record is proof that the extension already processed that specific ejaculation marker. The unit is each distinct completed ejaculation, not the sexual encounter. A later new ejaculation in the same encounter/round/reply/day is a new exposure and gets its own marker; a repeated description of an already-checked ejaculation does not.',
        `Carrier-specific saved check records: ${recordedCalls}.`,
        `Validated completed check records: ${entries.reduce((sum, item) => sum + item.ledger.filter(record => record?.verifiedExposure === true).length, 0)}.`,
        'Every listed check is already completed and saved. A record is not pending and must never be repeated merely because its result or UI is not visible in the RP transcript.',
    ];

    for (const item of entries) {
        lines.push(`${item.who.toUpperCase()} CARRIER — ${item.ledger.length} COMPLETED SAVED CHECK(S):`);
        if (item.pool) {
            const exposures = Array.isArray(item.pool.exposures) ? item.pool.exposures.length : 0;
            const chance = Number.isFinite(Number(item.pool.chance)) ? `${Number(item.pool.chance)}%` : 'unknown';
            lines.push(`Current cycle probability pool: ${exposures} eligible exposure calculation(s); cumulative chance=${chance}.`);
        } else {
            lines.push('Current cycle probability pool: no eligible exposure currently stored.');
        }
        if (!item.ledger.length) {
            lines.push('No per-carrier detail is stored for this chat state. This is NOT an unchecked ejaculation and NOT a pending check.');
            continue;
        }
        const visibleRecords = item.ledger.slice(-MAX_CONCEPTION_RECEIPT_RECORDS_PER_CARRIER);
        const omittedRecordCount = Math.max(0, item.ledger.length - visibleRecords.length);
        if (omittedRecordCount > 0) {
            lines.push(`Older completed check records omitted from this carrier's detailed prompt: ${omittedRecordCount}. They remain saved in this chat and still count for duplicate protection and the UI. They are completed, not pending; never repeat them.`);
        }
        for (const [index, record] of visibleRecords.entries()) {
            const when = record?.rpDate ? String(record.rpDate) : 'RP time unavailable';
            const outcome = record?.outcome === 'conceived' ? 'pregnancy resulted'
                : record?.outcome === 'protected' ? 'protected; no exposure added'
                : record?.outcome === 'no_chance' ? 'checked; biological chance was zero'
                : record?.outcome === 'not_conceived' ? 'checked; no pregnancy resulted'
                : 'check completed';
            const chance = Number.isFinite(Number(record?.exposureChance))
                ? `${Number(record.exposureChance)}%` : 'unknown';
            const poolChance = Number.isFinite(Number(record?.cyclePoolChance))
                ? `${Number(record.cyclePoolChance)}%` : 'not stored';
            const roll = Number.isFinite(Number(record?.conceptionRoll))
                ? String(Number(record.conceptionRoll)) : 'not stored';
            const verification = record?.verifiedExposure === true ? 'VALIDATED CHECK' : 'OLDER/UNVERIFIED SAVED CHECK';
            const absoluteCheckNumber = omittedRecordCount + index + 1;
            lines.push(`- ${verification} — check ${absoluteCheckNumber}: COMPLETED AND SAVED; RP time=${when}; cycle day=${record?.cycleDay ?? 'unknown'}; result=${outcome}; exposure chance=${chance}; cycle pool chance=${poolChance}; roll=${roll}.`);
        }
    }

    if (legacyCalls > 0) {
        lines.push(`Older completed check calls without detailed per-carrier records: ${legacyCalls}. These calls are ALREADY COMPLETED. Missing detail is not a reason to repeat a check.`);
    }

    lines.push(
        'PENDING CONCEPTION CHECKS: 0.',
        'Do not repeat, verify again, or emit another marker for any ejaculation/exposure whose check is shown above or whose earlier chat message has a saved-check receipt.',
        'Older/unverified saved checks are still COMPLETED checks. Lack of a detailed record is never evidence that an ejaculation is unchecked.',
        'A later message, later RP timestamp, continuation, aftermath, or repeated description does not by itself create a new ejaculation. However, a genuinely new completed internal ejaculation IS a new exposure even during the same continuous encounter, same round, same response, or same RP day. Do not require a rest, break, or new round.',
        'Emit exactly one CONCEPTION_CHECK marker for EACH distinct completed internal ejaculation in the current response. If ten separate ejaculations occur, emit ten markers. Never emit another marker for an ejaculation already represented by a saved record or private receipt.',
        'For one physical ejaculation, emit exactly one marker for the carrier who received semen. Do not emit both carrier markers for one ejaculation.',
        'If the current prose only repeats or recalls an already-checked ejaculation, emit no marker. If it describes a new completed ejaculation, emit its marker even if another ejaculation was checked earlier in this same encounter or day.',
        'The extension, not the AI, calculates the probability and records the result. Do not invent event IDs or claim that a check is pending.',
    );
    return lines.join('\n');
}

// Compose the ledger into the extension-owned system prompt. Keeping this as a
// pure helper makes the exact payload testable without a live SillyTavern UI.
export function composeConceptionSystemPrompt(basePrompt, receipt) {
    const base = String(basePrompt || '').trim();
    const history = String(receipt || '').trim();
    if (!history) return base;
    return [base, history].filter(Boolean).join('\n\n');
}

// Install the composed text through SillyTavern's extension-prompt API. This
// small adapter is dependency-injected so tests can verify the exact prompt
// value, role, position, and refresh behavior without a browser runtime.
export function installConceptionSystemPrompt({
    setPrompt,
    promptKey,
    inChatPosition,
    systemRole,
    promptRegistry,
    basePrompt,
    pregnancyPrompt,
    receipt,
}) {
    if (typeof setPrompt !== 'function' || !promptKey) {
        throw new TypeError('A prompt setter and prompt key are required.');
    }
    const value = composeConceptionSystemPrompt(
        `${String(basePrompt || '')}${String(pregnancyPrompt || '')}`,
        receipt,
    );
    const installed = promptRegistry?.[promptKey];
    if (installed?.value === value
        && installed.position === inChatPosition
        && installed.depth === 0
        && installed.role === systemRole) {
        return { changed: false, value };
    }
    setPrompt(promptKey, value, inChatPosition, 0, false, systemRole);
    return { changed: true, value };
}


// Preserve proof of successfully processed conception markers in the prompt
// history. SillyTavern's chat copy strips technical tags, so without this note
// the model cannot see that an earlier marker was actually handled.
export function annotateProcessedConceptionMarkers(text, position, userLedger = [], charLedger = []) {
    const turn = validPosition(position);
    if (turn === null) return String(text || '');
    const replaceForCarrier = (source, pattern, ledger, who) => {
        const records = (Array.isArray(ledger) ? ledger : [])
            .filter(item => validPosition(item?.position) === turn)
            .sort((a, b) => (Number(a?.eventIndex) || 1) - (Number(b?.eventIndex) || 1));
        let markerIndex = 0;
        return source.replace(pattern, () => {
            const record = records[markerIndex++];
            if (!record) return '';
            return `[PRIVATE EXTENSION RECEIPT: ${who.toUpperCase()}-CARRIER conception check ${markerIndex} COMPLETED AND SAVED for this exact ejaculation in this message. Outcome=${record.outcome || 'checked'}; cycle day=${record.cycleDay ?? 'unknown'}; exposure chance=${record.exposureChance ?? 'unknown'}%. Do not check this ejaculation again.]`;
        });
    };
    let result = String(text || '');
    result = replaceForCarrier(result, /<!--\s*\[\s*CONCEPTION_CHECK:CHAR\s*\]\s*-->/gi, charLedger, 'character');
    result = replaceForCarrier(result, /<!--\s*\[\s*CONCEPTION_CHECK\s*\]\s*-->/gi, userLedger, 'user');
    return result;
}
