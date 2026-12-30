// Per-carrier encounter ledger for conception checks.
// A completed encounter is identified by its RP timestamp. This prevents a
// later narration/aftermath message at the same story time from counting the
// same exposure again. A genuinely new encounter must advance RP time.

export function conceptionEventKey(rpDate, position = null) {
    if (rpDate) {
        const timestamp = new Date(rpDate).getTime();
        if (Number.isFinite(timestamp)) return `rp:${new Date(timestamp).toISOString()}`;
    }
    const n = Number(position);
    return Number.isSafeInteger(n) && n > 0 ? `turn:${n}` : null;
}

export function hasConceptionEvent(carrier, eventKey) {
    if (!eventKey) return false;
    const ledger = Array.isArray(carrier?._conceptionChecks) ? carrier._conceptionChecks : [];
    if (ledger.some(item => item?.eventKey === eventKey)) return true;

    // Compatibility with older saves: the existing cycle pool already stores
    // timestamps for unprotected, non-zero exposures even before this ledger.
    if (eventKey.startsWith('rp:')) {
        const timestamp = eventKey.slice(3);
        return (carrier?._conceptionPool?.exposures || []).some(item => {
            if (!item?.rpDate) return false;
            const ms = new Date(item.rpDate).getTime();
            return Number.isFinite(ms) && new Date(ms).toISOString() === timestamp;
        });
    }
    return false;
}

export function recordConceptionCheck(carrier, entry) {
    if (!carrier || !entry || typeof entry !== 'object') return;
    const previous = Array.isArray(carrier._conceptionChecks) ? carrier._conceptionChecks : [];
    if (entry.eventKey && previous.some(item => item?.eventKey === entry.eventKey)) return;
    // Keep the full chat ledger: dropping older entries would allow a distant
    // retelling/flashback to re-trigger a previously processed encounter.
    carrier._conceptionChecks = [...previous, { ...entry }];
}

export function countUniqueConceptionEvents(...ledgers) {
    const keys = new Set();
    let unkeyed = 0;
    for (const ledger of ledgers) {
        if (!Array.isArray(ledger)) continue;
        for (const item of ledger) {
            if (item?.eventKey) keys.add(item.eventKey);
            else unkeyed++;
        }
    }
    return keys.size + unkeyed;
}

export function latestConceptionCheck(carrier) {
    const ledger = Array.isArray(carrier?._conceptionChecks) ? carrier._conceptionChecks : [];
    return ledger.length ? ledger[ledger.length - 1] : null;
}
