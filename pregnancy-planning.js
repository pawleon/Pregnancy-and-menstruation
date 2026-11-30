/**
 * OOC pregnancy planning: separate from fictional contraception and biology.
 * The default 'natural' is backwards-compatible with existing chats.
 */
export const PREGNANCY_PLAN_MODES = Object.freeze(['natural', 'reduced', 'plot', 'locked']);

export function pregnancyPlanMode(settings, who = 'user') {
    const key = who === 'char' ? 'pregnancyPlanModeChar' : 'pregnancyPlanModeUser';
    const value = settings?.[key];
    return PREGNANCY_PLAN_MODES.includes(value) ? value : 'natural';
}

export function pregnancyPlanChancePercent(settings, who = 'user') {
    const key = who === 'char' ? 'pregnancyPlanChanceChar' : 'pregnancyPlanChanceUser';
    const value = Number(settings?.[key]);
    return Number.isFinite(value) && value >= 1 && value <= 100 ? value : 25;
}

export function allowsAutomaticConception(settings, who = 'user') {
    const mode = pregnancyPlanMode(settings, who);
    return mode === 'natural' || mode === 'reduced';
}

export function allowsManualConception(settings, who = 'user') {
    return pregnancyPlanMode(settings, who) !== 'locked';
}

export function planningAdjustedChance(settings, who, chance) {
    const base = Number.isFinite(chance) ? Math.max(0, Math.min(100, chance)) : 0;
    return pregnancyPlanMode(settings, who) === 'reduced'
        ? Math.max(0, Math.min(100, Math.round(base * pregnancyPlanChancePercent(settings, who) / 100)))
        : base;
}

// When re-enabling automatic conception, ignore historical RP encounters.
// This check only applies while rebuilding chat history, not during live play.
export function allowHistoricalConception(settings, who, position) {
    if (!Number.isSafeInteger(position) || position < 1) return false;
    const key = who === 'char' ? 'pregnancyPlanAutoSinceChar' : 'pregnancyPlanAutoSinceUser';
    const start = settings?.[key];
    return !Number.isSafeInteger(start) || position >= start;
}
