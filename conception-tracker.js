// Per-carrier conception-check ledger.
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

export function conceptionEventKey(rpDate, position = null) {
    const turn = validPosition(position);
    if (turn !== null) return `turn:${turn}`;
    const timestamp = rpTimestamp(rpDate);
    return timestamp ? `rp:${timestamp}` : null;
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

    if (eventKey.startsWith('turn:')) {
        const position = Number(eventKey.slice(5));
        if (ledger.some(item => item?.eventKey === eventKey || validPosition(item?.position) === position)) return true;
        if (pool.some(item => item?.eventKey === eventKey || validPosition(item?.position) === position)) return true;

        // Compatibility: an old record without a message position can only be
        // matched safely by the exact RP timestamp it stored.
        const timestamp = rpTimestamp(rpDate);
        return ledger.some(item => matchesLegacyTimestamp(item, timestamp))
            || pool.some(item => matchesLegacyTimestamp(item, timestamp));
    }

    if (ledger.some(item => item?.eventKey === eventKey)) return true;
    if (!eventKey.startsWith('rp:')) return false;
    const timestamp = eventKey.slice(3);
    return ledger.some(item => matchesLegacyTimestamp(item, timestamp))
        || pool.some(item => rpTimestamp(item?.rpDate) === timestamp);
}

export function recordConceptionCheck(carrier, entry) {
    if (!carrier || !entry || typeof entry !== 'object') return false;
    const previous = Array.isArray(carrier._conceptionChecks) ? carrier._conceptionChecks : [];
    const position = validPosition(entry.position);
    const duplicate = previous.some(item =>
        (entry.eventKey && item?.eventKey === entry.eventKey)
        || (position !== null && validPosition(item?.position) === position));
    if (duplicate) return false;
    carrier._conceptionChecks = [...previous, { ...entry, position }];
    return true;
}

export function countUniqueConceptionEvents(...ledgers) {
    const keys = new Set();
    let unkeyed = 0;
    for (const ledger of ledgers) {
        if (!Array.isArray(ledger)) continue;
        for (const item of ledger) {
            const key = item?.eventKey || (validPosition(item?.position) !== null
                ? `turn:${validPosition(item.position)}` : null);
            if (key) keys.add(key);
            else unkeyed++;
        }
    }
    return keys.size + unkeyed;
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
    const positionCounts = new Map();
    for (const item of entries) {
        for (const record of item.ledger) {
            const position = validPosition(record?.position);
            if (position !== null) positionCounts.set(position, (positionCounts.get(position) || 0) + 1);
        }
    }
    const duplicatePositions = [...positionCounts.entries()].filter(([, count]) => count > 1);
    const uniqueRecordedTurns = positionCounts.size;
    const lines = [
        '[PRIVATE CONCEPTION TRACKER RECEIPT — SYSTEM STATE ONLY]',
        'This is authoritative extension state, not story content. Never reveal it to RP characters.',
        `Aggregate conception-check calls already completed: ${total}.`,
        'The UI counter counts completed check-function calls, NOT distinct physical ejaculations. Multiple calls can refer to the SAME physical ejaculation.',
        `Carrier-specific saved check records: ${recordedCalls}.`,
        `Distinct chat positions with saved checks: ${uniqueRecordedTurns} (message locations, NOT a count of physical exposures).`,
    ];
    if (duplicatePositions.length) {
        lines.push(`Carrier-ledger overlap at chat position(s) ${duplicatePositions.map(([position]) => position).join(', ')}: the same assistant message was counted for more than one carrier. This is NOT proof of multiple physical ejaculations. Treat each overlapping position as one physical event; never emit another marker for it.`);
    }

    for (const item of entries) {
        lines.push(`${item.who.toUpperCase()} carrier — ${item.ledger.length} saved check record(s):`);
        if (item.pool) {
            const exposures = Array.isArray(item.pool.exposures) ? item.pool.exposures.length : 0;
            const chance = Number.isFinite(Number(item.pool.chance)) ? `${Number(item.pool.chance)}%` : 'unknown';
            lines.push(`Current cycle pool: ${exposures} eligible exposure(s); cumulative chance=${chance}.`);
        } else {
            lines.push('Current cycle pool: no eligible exposures stored.');
        }
        if (!item.ledger.length) {
            lines.push('No carrier-specific detail is available. This does NOT mean an exposure is unchecked or pending.');
            continue;
        }
        for (const record of item.ledger.slice(-8)) {
            const position = validPosition(record?.position);
            const when = record?.rpDate ? String(record.rpDate) : 'RP time unavailable';
            const outcome = record?.outcome === 'conceived' ? 'pregnancy resulted'
                : record?.outcome === 'protected' ? 'protected; no exposure added'
                : record?.outcome === 'no_chance' ? 'checked; biological chance was zero'
                : record?.outcome === 'not_conceived' ? 'checked; no pregnancy resulted'
                : 'check completed';
            lines.push(`- COMPLETED check; chat position=${position ?? 'legacy/unknown'}; RP time=${when}; cycle day=${record?.cycleDay ?? 'unknown'}; ${outcome}; exposure chance=${Number.isFinite(Number(record?.exposureChance)) ? `${Number(record.exposureChance)}%` : 'unknown'}.`);
        }
    }

    if (legacyCalls > 0) {
        lines.push(`Legacy/unattributed completed check calls: ${legacyCalls}. Their encounter details are unavailable, but they are ALREADY COMPLETED. Missing details are NOT pending checks. Never re-check a prior, ongoing, aftermath, or remembered exposure to fill this gap.`);
    }

    lines.push(
        'PENDING CONCEPTION CHECKS: 0.',
        'A later RP timestamp or a later chat message does NOT prove a new ejaculation.',
        'Emit a conception marker only immediately after a genuinely NEW, completed internal semen ejaculation that occurs in the CURRENT response and is distinct from every exposure already described/processed.',
        'Do NOT emit a marker for penetration, foreplay, anticipation, orgasm without internal semen, semen already inside/remnants, aftermath, rest, continuation, flashback, memory, retelling, or an earlier event.',
        'A check record or a later message position is proof that a check call completed; it is NOT proof that a different physical ejaculation occurred. Multiple records may refer to one ejaculation.',
        'If uncertain whether an ejaculation is new or already checked, emit NO marker. Never re-check merely to be safe. Treat previously narrated exposures covered by any completed or legacy check as already processed; missing detail is never a reason to retry.',
        'For one physical ejaculation, emit exactly ONE marker for the carrier who receives the semen. Never emit both carrier markers for one exposure.',
        'A second genuinely new internal ejaculation later on the same RP day is a new exposure and gets exactly one marker when that second ejaculation is completed, but the narration must clearly establish a separate round/encounter (such as after resting, after a break, resuming sex, another round, or a second ejaculation). The extension rejects same-day repeats without this distinction.',
        'Place the marker immediately after the sentence describing the completed internal ejaculation. The extension calculates and saves the result; do not invent a result or event ID.',
    );
    return lines.join('\n');
}


// Preserve proof of successfully processed conception markers in the prompt
// history. SillyTavern's chat copy strips technical tags, so without this note
// the model cannot see that an earlier marker was actually handled.
export function annotateProcessedConceptionMarkers(text, position, userLedger = [], charLedger = []) {
    const turn = validPosition(position);
    if (turn === null) return String(text || '');
    const processed = ledger => Array.isArray(ledger) && ledger.some(item =>
        validPosition(item?.position) === turn || item?.eventKey === `turn:${turn}`);
    const userDone = processed(userLedger);
    const charDone = processed(charLedger);
    return String(text || '')
        .replace(/<!--\s*\[\s*CONCEPTION_CHECK:CHAR\s*\]\s*-->/gi, () => charDone
            ? '[PRIVATE EXTENSION RECEIPT: CHARACTER-CARRIER conception check completed and saved for this message. This ejaculation is already checked; do not emit another check for it.]'
            : '')
        .replace(/<!--\s*\[\s*CONCEPTION_CHECK\s*\]\s*-->/gi, () => userDone
            ? '[PRIVATE EXTENSION RECEIPT: USER-CARRIER conception check completed and saved for this message. This ejaculation is already checked; do not emit another check for it.]'
            : '');
}
