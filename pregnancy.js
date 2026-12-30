import { cycleLength, bleedingDays, pregnancyLength, fertileDays, advanceCycle, hormoneCycleHint, developmentRate } from './cycle-model.js';
// ═══════════════════════════════════════════
// PREGNANCY — conception, complications, birth
// ═══════════════════════════════════════════

import { saveSettingsDebounced } from './state.js';
import { CHANCES } from './config.js';
import { protectionRoll } from './contraception-rules.js';
import { allowsAutomaticConception, allowsManualConception, planningAdjustedChance } from './pregnancy-planning.js';
import { worldAllowsAutomaticConception, worldAdjustedChance } from './fantasy-rules.js';
import { getFantasyProtection, getSettings, getPregnancyData, getPartnerData, getCycleDay, setCycleDay, isManualCycleProtected, carrierName, L, getContraception, getContraceptionDetails, getParentProfile, syncBabyLegacyFields } from './state.js';
import { canCarry, hasMenstrualCycle, hasOvulation, heatDay, heatSettings, isOmegaverse } from './omegaverse.js';
import { generateBabyGenetics, overrideBabyGenetics } from './genetics.js';
import { rollTest, isObvious, postpartumState, fertileWindow, inheritLooks, conceptionStruggle, missedDays } from './fertility.js';
import { roll, getCycleModifier, formatSexIcons, formatFetusCount, calculateWeeksFromDates, getHealthInfo, rollPlannedComplications } from './helpers.js';
import { calculateConceptionDate } from './date-parser.js';
import { showNotification, showBirthDialog } from './notifications.js';
import { reportError } from './diagnostics.js';
import { conceptionEventKey, hasConceptionEvent, recordConceptionCheck } from './conception-tracker.js';

// Forward declarations
let _syncUI = () => {};
let _updatePromptInjection = () => {};
let _renderInfoblock = () => {};
export function setSyncUI(fn) { _syncUI = fn; }
export function setUpdatePromptInjection(fn) { _updatePromptInjection = fn; }
export function setRenderInfoblock(fn) { _renderInfoblock = fn; }

// Internal implementation note.
// Internal implementation note.
function refreshSnap() {
    try {
        import('./message-handler.js').then(m => m.refreshRegenSnapshot && m.refreshRegenSnapshot());
    } catch (e) { reportError('[Reproductive] refresh snapshot error:', e); }
}


function newChildGenome() {
    return generateBabyGenetics(getParentProfile('user'),getParentProfile('char'));
}
function assignFetalGenomes(carrier) {
    carrier.fetusGenetics=Array.from({length:Math.max(1,carrier.fetusCount||1)},()=>newChildGenome());
}
export function hydrateUnknownFetalGenetics(carrier) {
    if (!carrier?.isPregnant) return false;
    const count=Math.max(1,carrier.fetusCount||1);
    const existing=Array.isArray(carrier.fetusGenetics)?carrier.fetusGenetics:[];
    const knownA=getParentProfile('user'),knownB=getParentProfile('char');
    if (!Object.values(knownA).some(Boolean) && !Object.values(knownB).some(Boolean))return false;
    let changed=false;
    const next=Array.from({length:count},(_,i)=>{
        const prev=existing[i]||{};
        const generated=generateBabyGenetics(knownA,knownB);
        const out=structuredClone(prev);
        for(const field of ['hair','eyes','skin','face','height']) {
            if(!out[field] && generated[field]){out[field]=generated[field];changed=true;}
        }
        if(!out.species || out.species==='Unknown' || /unknown ancestry$/i.test(out.species)) {
            if(generated.species && generated.species!=='Unknown' && out.species!==generated.species){out.species=generated.species;changed=true;}
        }
        for(const field of ['traits','abilities'])if(!Array.isArray(out[field]) || !out[field].length){
            if(generated[field]?.length){out[field]=generated[field];changed=true;}
        }
        out.appearance=[];
        for(const [key,label] of [['hair','Hair'],['eyes','Eyes'],['skin','Complexion'],['face','Facial traits']])if(out[key])out.appearance.push(`${label}: ${out[key]}`);
        if(out.traits?.length)out.appearance.push(`Inherited traits: ${out.traits.join(', ')}`);
        return out;
    });
    if(changed || existing.length!==count){carrier.fetusGenetics=next;return true;}
    return false;
}
function newbornGenomesFor(carrier,count) {
    hydrateUnknownFetalGenetics(carrier);
    return Array.from({length:count},(_,i)=>carrier?.fetusGenetics?.[i]
        ? structuredClone(carrier.fetusGenetics[i]) : newChildGenome());
}

function babyAppearance(genetics) { return Array.isArray(genetics?.appearance) ? genetics.appearance : []; }
export function editBabyDetails(index, patch) {
    const p=getPregnancyData(), baby=p.babies?.[index];
    if(!baby || !patch || typeof patch!=='object')return false;
    if(patch.sex !== undefined && ['M','F','?'].includes(patch.sex))baby.sex=patch.sex;
    if(patch.developmentRate !== undefined){
        const n=Number(patch.developmentRate);
        if(Number.isFinite(n) && n>=0.25 && n<=10)baby.developmentRate=n;
    }
    if(patch.species !== undefined || patch.hair !== undefined || patch.eyes !== undefined || patch.skin !== undefined || patch.face !== undefined || patch.height !== undefined || patch.traits !== undefined || patch.abilities !== undefined){
        baby.genetics=overrideBabyGenetics(baby.genetics||{},patch);
        baby.species=baby.genetics.species||'Unknown';
        baby.appearance=[];
        for(const [k,label] of [['hair','Hair'],['eyes','Eyes'],['skin','Complexion'],['face','Facial traits']])if(baby.genetics[k])baby.appearance.push(`${label}: ${baby.genetics[k]}`);
        if(baby.genetics.traits?.length)baby.appearance.push(`Inherited traits: ${baby.genetics.traits.join(', ')}`);
    }
    syncBabyLegacyFields(p);saveSettingsDebounced();_syncUI();_updatePromptInjection();_renderInfoblock();
    return true;
}
export function setFetusSexes(who, sexes, revealed=false) {
    const p=who==='char'?getPartnerData():getPregnancyData();
    if(!p?.isPregnant || !Array.isArray(sexes) || sexes.length!==p.fetusCount || !sexes.every(x=>['M','F','?'].includes(x)))return false;
    p.fetusSex=[...sexes];p.fetusSexRevealed=!!revealed && sexes.every(x=>x!=='?');
    saveSettingsDebounced();_syncUI();_updatePromptInjection();return true;
}

export function pregnancyDatingMode(carrier, s=getSettings()) {
    // Saved pregnancies without a mode are legacy conception-dated; never reinterpret them.
    return carrier?.datingMode==='obstetric'?'obstetric':'conception';
}
export function displayPregnancyWeeks(carrier,s=getSettings()) {
    const weeks=Number(carrier?.pregnancyWeeks)||0;
    return weeks + (pregnancyDatingMode(carrier,s)==='obstetric'?2:0);
}
export function conceptionTerm(s,who='user',carrier=null) {
    const c=carrier||(who==='char'?getPartnerData():getPregnancyData());
    return Math.max(1,pregnancyLength(s,who)-(pregnancyDatingMode(c,s)==='obstetric'?2:0));
}
function configuredDuration(s, who = 'user') {
    return conceptionTerm(s,who);
}

function minimumBirthWeeks(s, who = 'user') {
    return Math.ceil(configuredDuration(s, who) * 0.85);
}

// One gate for every birth path. Automatic births require the full configured term;
// explicit scene births use the 85% plausibility floor, while manual births bypass the gate.
export function canTriggerBirth(carrier, s = getSettings(), source = 'tag') {
    if (!carrier?.isPregnant) return false;
    if (source === 'manual') return true;
    // A date reaching the due date is not a delivery event.
    if (source === 'auto') return false;
    const { weeks } = calculateWeeksFromDates(carrier.conceptionDate, getPregnancyData().rpDate, carrier.pregnancyWeeks);
    return weeks >= minimumBirthWeeks(s, carrier === getPartnerData() ? 'char' : 'user');
}

// When RP time jumps past the due date, auto-birth is anchored to the due date,
// not the end of the time-skip. Explicit births use the current RP date.
export function resolveBirthRpDate(carrier, root, s = getSettings(), source = 'tag') {
    const current = root?.rpDate ? new Date(root.rpDate) : null;
    if (source === 'auto' && carrier?.conceptionDate) {
        const conception = new Date(carrier.conceptionDate);
        if (!isNaN(conception.getTime())) {
            const due = new Date(conception.getTime() + configuredDuration(s, carrier === getPartnerData() ? 'char' : 'user') * 7 * 86400000);
            if (!current || isNaN(current.getTime()) || current.getTime() >= due.getTime()) return due.toISOString();
        }
    }
    return current && !isNaN(current.getTime()) ? current.toISOString() : new Date().toISOString();
}

export function createUndoCheckpoint(label = 'Change') {
    const p = getPregnancyData();
    const { _history, _undoSnapshot, _turnBaseline, ...current } = p;
    const snapshot = structuredClone(current);
    p._undoSnapshot = { label, createdAt: Date.now(), state: snapshot };
    return p._undoSnapshot;
}

export function undoLastDestructiveChange() {
    const p = getPregnancyData();
    const backup = p?._undoSnapshot;
    if (!backup?.state) return false;
    const restored = structuredClone(backup.state);
    Object.keys(p).forEach(k => delete p[k]);
    Object.assign(p, restored);
    syncBabyLegacyFields(p);
    refreshSnap();
    saveSettingsDebounced();
    _syncUI();
    _updatePromptInjection();
    _renderInfoblock();
    return backup.label || true;
}

// Internal implementation note.
export function applyScanResult(result) {
    const s = getSettings();
    const p = getPregnancyData();
    let updated = false;

    // Internal implementation note.
    if (result.rp_date) {
        const newDate = new Date(result.rp_date);
        if (!isNaN(newDate.getTime())) {
            const oldDate = p.rpDate;
            p.rpDate = newDate.toISOString();
            // First available story date anchors independent heat/rut once.
            for (const who of ['user','char']) {
                const suffix=who==='char'?'Char':'User';
                if (s['heatMode'+suffix]==='independent' && !s['heatAnchor'+suffix])
                    s['heatAnchor'+suffix]=p.rpDate.slice(0,10);
            }
            if (oldDate !== p.rpDate) {
                updated = true;

                // Auto-advance cycle day based on RP date difference
                if (oldDate) {
                    const oldTime = new Date(oldDate).getTime();
                    const newTime = newDate.getTime();
                    const daysPassed = Math.floor((newTime - oldTime) / 86400000);
                    if (daysPassed > 0 && !p.isPregnant && !(p.lossRecovery && !p.lossRecovery.cycleResumed)) {
                        const oldCycleDay = getCycleDay();
                        const newCycleDay = advanceCycle(oldCycleDay, daysPassed, cycleLength(s, 'user')).day;
                        setCycleDay(newCycleDay);
                    }
                }

                // Pregnancy weeks are calculated strictly from conceptionDate + rpDate
                if (p.isPregnant) {
                    // Backfill conceptionDate if missing — anchor to current rpDate
                    if (!p.conceptionDate) {
                        if (p.pregnancyWeeks > 0) {
                            const cd = calculateConceptionDate(newDate, p.pregnancyWeeks);
                            if (cd) p.conceptionDate = cd.toISOString();
                        } else {
                            p.conceptionDate = newDate.toISOString();
                        }
                    }
                    // Clamp: if rpDate < conceptionDate (RP went backwards) — shift conception back
                    // Internal implementation note.
                    if (p.conceptionDate && new Date(p.conceptionDate).getTime() > newDate.getTime()) {
                        const userSetMs = p._userSetWeeksAt || 0;
                        const recentlyUserSet = userSetMs > 0 && (Date.now() - userSetMs) / 60000 < 30;
                        if (recentlyUserSet) {
                        } else {
                            p.conceptionDate = newDate.toISOString();
                        }
                    }
                    // Sync pregnancyWeeks state from authoritative date math
                    const calc = calculateWeeksFromDates(p.conceptionDate, p.rpDate, p.pregnancyWeeks);
                    if (calc.weeks !== p.pregnancyWeeks) {
                        p.pregnancyWeeks = calc.weeks;
                    }
                }
            }
        }
    }

    // Internal implementation note.
    if (!p.isPregnant && result.cycle_day !== null && result.cycle_day !== undefined && !(p.lossRecovery && !p.lossRecovery.cycleResumed && !p.isPregnant) && (result._source === 'manual' || !isManualCycleProtected('user'))) {
        const day = parseInt(result.cycle_day);
        const current = getCycleDay();
        if (day >= 1 && day <= cycleLength(s, 'user') && day !== current) {
            setCycleDay(day);
            updated = true;
        }
    }

    // Internal implementation note.
    // Miscarriage requires strict, attributed event validation in pregnancy-events.js.
    if (result.abortion_occurred) {
        if (!p.isPregnant) {
            return updated;
        }
        // Internal implementation note.
        try {
            const ctx = typeof SillyTavern?.getContext === 'function' ? SillyTavern.getContext() : window;
            const chatLen = ctx?.chat?.length || 0;
            if (!s._historyScanInProgress && s._birthBlockedUntilUser && chatLen < s._birthBlockedUntilUser) {
                return updated;
            }
        } catch (e) { reportError('[Reproductive] handled exception:', e); }
        terminatePregnancy('abortion');
        return true; // Internal implementation note.
    }

    // Internal implementation note.
    if (result.birth_occurred) {
        // Internal implementation note.
        // Internal implementation note.
        if (!p.isPregnant) {
            return updated;
        }
        // Internal implementation note.
        const birthSource = result._birthSource || result._source || 'tag';
        if (!canTriggerBirth(p, s, birthSource)) return updated;
        // Internal implementation note.
        try {
            const ctx = typeof SillyTavern?.getContext === 'function' ? SillyTavern.getContext() : window;
            const chatLen = ctx?.chat?.length || 0;
            if (!s._historyScanInProgress && s._birthBlockedUntilUser && chatLen < s._birthBlockedUntilUser) {
                return updated;
            }
        } catch (e) { reportError('[Reproductive] handled exception:', e); }

        // User-initiated manual delivery can be undone as one complete action.
        if (birthSource==='manual' && !s._historyScanInProgress) {
            const {_history,_undoSnapshot,_turnBaseline,_manualDeliveryBackup,...before}=p;
            p._manualDeliveryBackup=structuredClone(before);
        }
        // Save pregnancy data before resetting
        const babySex = p.fetusSex.length > 0 ? [...p.fetusSex] : ['?'];
        const inheritedFetalGenomes=newbornGenomesFor(p,p.fetusCount||1);
        const newBabyCount = p.fetusCount || 1;
        const birthRpDate = resolveBirthRpDate(p, p, s, birthSource);

        // Internal implementation note.
        const existingBabies = Array.isArray(p.babies) ? [...p.babies] : [];
        const newbornStartIdx = existingBabies.length;
        const prevMomState = p.momState;

        // Internal implementation note.
        // Internal implementation note.
        // Internal implementation note.
        p.isPregnant = false;
        p.conceptionDate = null;
        p.pregnancyWeeks = 0;
        p._conceptionAnchored = false;
        p.fetusCount = 1;
        p.fetusSex = [];
        p.fetusGenetics=[];
        p.fetusSexRevealed = false;
        p.complications = [];
        p._plannedComplications = [];
        p.healthStatus = 'normal';
        p.lastComplicationCheck = null;
        p.lastComplicationCheckRpDate = null;
        p.lastDoctorVisitRpDate = null;
        p.pregnancyKnown = false;
        p.testTakenAt = null;
        p.lastTestResult = null;
        p.missedPeriodDays = 0;
        p.mood = '';
        p.libido = '';
        p.weightGain = '';
        p.babyActivity = '';
        p._dynamic = {};

        // Internal implementation note.
        // Internal implementation note.
        try {
            if (!s._historyScanInProgress) {
                const ctx = typeof SillyTavern?.getContext === 'function' ? SillyTavern.getContext() : window;
                const chatLen = ctx?.chat?.length || 0;
                s._conceptionBlockedUntilUser = chatLen + 12;
                s._birthBlockedUntilUser = chatLen + 12;
                p._userSetWeeksAt = Date.now(); // Internal implementation note.
            }
        } catch (e) { reportError('[Reproductive] handled exception:', e); }

        // Internal implementation note.
        p.postpartum = { startRpDate: birthRpDate, lactating: null, feeding: 'unknown', cycleResumed: false };
        p.pregnancyKnown = false;
        p.lastTestResult = null;
        p.babyHealth = 'normal';
        p.babyMood = 'calm';
        p.babyDiaperClean = true;
        p.babySleep = 'Sleeping';
        // Internal implementation note.
        p.babyAge = 'newborn';
        // Internal implementation note.
        if (prevMomState) p.momState = prevMomState;

        // Internal implementation note.
        const newbornGenomes = inheritedFetalGenomes;
        const newbornLooks = newbornGenomes.map(babyAppearance);
        const birthParentName = carrierName('user');
        p.babies = [...existingBabies];

        // Internal implementation note.
        for (let i = 0; i < newBabyCount; i++) {
            p.babies.push({
                name: '',
                sex: babySex[i] || '?',
                health: 'normal',
                mood: 'calm',
                sleep: 'Sleeping',
                diaperClean: true,
                teething: false,
                colicky: false,
                feedingType: '',
                milestones: [],
                personality: [],
                // Internal implementation note.
                appearance: newbornLooks[i],
                species: newbornGenomes[i].species, genetics: newbornGenomes[i],
                fatherName: p.fatherName || '',
                motherName: birthParentName,
                bornBy: 'user',
                birthRpDate: birthRpDate,  // Internal implementation note.
                age: 'newborn',
            });
        }
        syncBabyLegacyFields(p);
        saveSettingsDebounced();
        _syncUI();
        _updatePromptInjection();

        // Build baby stubs for dialog — pre-fill from model's BABY_TRAITS if scanner extracted it
        const modelTraits = result.baby_traits && Array.isArray(result.baby_traits.babies)
            ? result.baby_traits.babies : [];
        const dialogBabies = [];
        for (let i = 0; i < newBabyCount; i++) {
            const mt = modelTraits[i] || {};
            dialogBabies.push({
                sex: babySex[i] || '?',
                name: mt.name || mt.\u0438\u043c\u044f || '',
                fatherName: p._secondParentManual ? p.fatherName : p.fatherName || mt.fatherName || mt.father || mt.\u043e\u0442\u0435\u0446 || '',
                personality: Array.isArray(mt.personality) ? mt.personality
                          : Array.isArray(mt.\u0445\u0430\u0440\u0430\u043a\u0442\u0435\u0440) ? mt.\u0445\u0430\u0440\u0430\u043a\u0442\u0435\u0440 : null,
                species: p.babies[newbornStartIdx + i].species,
                appearance: mergeBabyAppearance(p.babies[newbornStartIdx + i].appearance, mt.appearance || mt.\u0432\u043d\u0435\u0448\u043d\u043e\u0441\u0442\u044c),
                special: mt.special !== undefined ? mt.special : undefined,
            });
        }

        // Internal implementation note.

        // Show birth dialog for naming + traits (state already transitioned).
        // Full-history recovery runs silent to avoid popping historical birth dialogs.
        const applyNewbornTraits = (names, traitsData) => {
            // Internal implementation note.
            for (let i = 0; i < newBabyCount; i++) {
                const targetIdx = newbornStartIdx + i;
                const baby = p.babies[targetIdx];
                if (!baby) continue;
                if (names[i]) baby.name = names[i];
                const traits = traitsData[i] || {};
                if (Array.isArray(traits.personality) && traits.personality.length) baby.personality = traits.personality;
                if (Array.isArray(traits.appearance) && traits.appearance.length) baby.appearance = traits.appearance;
                if (traits.special) baby.special = traits.special;
                if (traits.fatherName) baby.fatherName = traits.fatherName;
                if (traits.species !== undefined) { baby.species=traits.species; baby.genetics={...baby.genetics,species:traits.species}; }
                if (['M','F','?'].includes(traits.sex)) baby.sex=traits.sex;
            }
            // Internal implementation note.
            if (p.babies[0]?.name) p.babyName = p.babies[0].name;
            saveSettingsDebounced();
            _syncUI();
            _updatePromptInjection();
            syncBabyLegacyFields(p);
            _renderInfoblock();
        };
        if (result._silent) {
            const names = dialogBabies.map(b => b.name || '');
            const traits = dialogBabies.map(b => ({
                personality: Array.isArray(b.personality) ? b.personality : [],
                appearance: Array.isArray(b.appearance) ? b.appearance : [],
                special: b.special,
                fatherName: b.fatherName, species:b.species, sex:b.sex,
            }));
            applyNewbornTraits(names, traits);
        } else {
            showBirthDialog(dialogBabies, applyNewbornTraits);
        }
        return true;
    }

    // Internal implementation note.
    if (result.vaginal_ejaculation_occurred && !p.isPregnant) {
        const events = Array.isArray(result.conceptionEvents) && result.conceptionEvents.length
            ? result.conceptionEvents : [{ eventIndex: 1, evidenceText: '' }];
        for (const event of events) {
            if (p.isPregnant) break;
            const conceptionResult = checkConception(result.sceneMethods?.user || [], {
                position: result._eventPosition,
                eventIndex: event.eventIndex || 1,
                eventText: event.evidenceText || '',
                verifiedExposure: event.verifiedExposure === true || result._exposureValidated === true,
            });
            if (conceptionResult?.duplicate) result._duplicateConceptionCheck = true;
            else if (conceptionResult) updated = true;
        }
    }

    // Internal implementation note.
    // If we have weeks from API but no conceptionDate, backfill conceptionDate.
    if (result.pregnancy_weeks !== null && result.pregnancy_weeks !== undefined && p.isPregnant) {
        const weeks = parseInt(result.pregnancy_weeks);
        if (weeks > 0 && !p.conceptionDate && p.rpDate) {
            const cd = calculateConceptionDate(new Date(p.rpDate), weeks);
            if (cd) {
                p.conceptionDate = cd.toISOString();
                updated = true;
            }
        }
    }

    // Internal implementation note.
    if (result.fetus_count !== null && result.fetus_count !== undefined && p.isPregnant) {
        const count = parseInt(result.fetus_count);
        if (count >= 1 && count <= 3 && count !== p.fetusCount) {
            p.fetusCount = count;
            while (p.fetusSex.length < count) {
                p.fetusSex.push(roll(2) === 1 ? 'M' : 'F');
            }
            p.fetusSex = p.fetusSex.slice(0, count);
            updated = true;
        }
    }

    // Internal implementation note.
    // Plot-driven warnings are authoritative only through validated events.
    // An unsolicited RP_STATUS adjective must never invent a complication.
    if (result.health_status && p.isPregnant && s.complicationWarningSource === 'plot_scheduled') {
        const valid = ['normal', 'warning', 'critical'];
        if (valid.includes(result.health_status) && result.health_status !== p.healthStatus) {
            p.healthStatus = result.health_status;
            updated = true;
        }
    }

    // Internal implementation note.
    if (s.complicationWarningSource === 'plot_scheduled' && result.complications_detected && result.complications_detected.length > 0 && p.isPregnant) {
        const { weeks } = calculateWeeksFromDates(p.conceptionDate, p.rpDate, p.pregnancyWeeks);
        for (const compType of result.complications_detected) {
            const exists = p.complications.some(c => c.type === compType && !c.resolved);
            if (!exists) {
                p.complications.push({
                    week: weeks,
                    type: compType,
                    severity: 'warning',
                    description: compType,
                    rpDate: p.rpDate,
                    date: new Date().toISOString(),
                    resolved: false,
                });
                updated = true;
                if (s.showNotifications) {
                    showNotification(`<i class="fa-solid fa-triangle-exclamation"></i> Complication: ${compType}`, 'warning');
                }
            }
        }
    }

    // Mood/libido/weight/activity (works for both pregnancy and general)
    if (result.mood && result.mood !== p.mood) { p.mood = result.mood; updated = true; }
    if (result.libido && result.libido !== p.libido) { p.libido = result.libido; updated = true; }
    if (p.isPregnant) {
        if (result.weight_gain && result.weight_gain !== p.weightGain) { p.weightGain = result.weight_gain; updated = true; }
        if (result.baby_activity && result.baby_activity !== p.babyActivity) { p.babyActivity = result.baby_activity; updated = true; }
    }

    // Baby state tracking. babies[] is authoritative; legacy root fields are mirrors.
    if (p.hasBaby && Array.isArray(p.babies) && p.babies.length > 0) {
        const baby = p.babies[0];
        if (result.baby_name && result.baby_name !== baby.name) {
            baby.name = result.baby_name;
            updated = true;
        }
        if (result.baby_age && result.baby_age !== baby.age) {
            baby.age = result.baby_age;
            updated = true;
        }
        if (result.baby_health) {
            const validHealth = ['normal', 'warning', 'critical'];
            if (validHealth.includes(result.baby_health) && result.baby_health !== baby.health) {
                baby.health = result.baby_health;
                updated = true;
            }
        }
        if (result.baby_teething !== null && result.baby_teething !== undefined) {
            const v = !!result.baby_teething;
            if (v !== !!baby.teething) { baby.teething = v; updated = true; }
        }
        if (result.baby_diaper_clean !== null && result.baby_diaper_clean !== undefined) {
            const v = !!result.baby_diaper_clean;
            if (v !== (baby.diaperClean !== false)) {
                baby.diaperClean = v;
                updated = true;
                if (!v && s.showNotifications) showNotification('<i class="fa-solid fa-baby-carriage"></i> Diaper needs changing!', 'info');
            }
        }
        if (result.baby_feeding && result.baby_feeding !== baby.feedingType) {
            baby.feedingType = result.baby_feeding;
            baby.lastFeedRpDate = p.rpDate;
            p.babyLastFeedRpDate = p.rpDate;
            updated = true;
        }
        if (result.baby_sleep && result.baby_sleep !== baby.sleep) { baby.sleep = result.baby_sleep; updated = true; }
        if (result.baby_mood && result.baby_mood !== baby.mood) { baby.mood = result.baby_mood; updated = true; }
        if (result.baby_colicky !== null && result.baby_colicky !== undefined) {
            const v = !!result.baby_colicky;
            if (v !== !!baby.colicky) { baby.colicky = v; updated = true; }
        }
        if (result.mom_state && result.mom_state !== p.momState) {
            p.momState = result.mom_state;
            updated = true;
        }
        if (result.baby_milestone) {
            if (!Array.isArray(baby.milestones)) baby.milestones = [];
            const exists = baby.milestones.some(m => m.text === result.baby_milestone);
            if (!exists) {
                baby.milestones.push({ text: result.baby_milestone, rpDate: p.rpDate, date: new Date().toISOString() });
                updated = true;
                if (s.showNotifications) showNotification(`<i class="fa-solid fa-star"></i> Development: ${result.baby_milestone}`, 'success');
            }
        }
        if (updated) syncBabyLegacyFields(p);
    }

    if (updated) {
        saveSettingsDebounced();
        _syncUI();
        _updatePromptInjection();
    }

    return updated;
}


// One hidden conception threshold per cycle. Repeated eligible exposures update
// the same pool instead of drawing a new pregnancy roll every time.
function conceptionCycleIdentity(carrier, who, root, currentDay) {
    const s = getSettings();
    const length = cycleLength(s, who);
    const day = Math.max(1, Math.trunc(Number(currentDay)) || 1);
    const old = carrier?._conceptionPool;
    if (!old?.cycleKey) return { cycleKey:`${who}:${length}:1`, sequence:1, cycleLength:length };

    let same = old.cycleLength === length && Number.isInteger(old.lastCycleDay);
    if (same && day < old.lastCycleDay) same = false; // ordinary cycle wrap

    // A long RP jump can cross a whole cycle and land on the same/later day.
    // Use elapsed duration only to detect that wrap; this avoids timezone-sensitive
    // midnight splits such as Day 7 at 23:xx -> Day 8 at 00:xx.
    if (same && old.lastRpDate && root?.rpDate) {
        const before = new Date(old.lastRpDate).getTime();
        const now = new Date(root.rpDate).getTime();
        if (Number.isFinite(before) && Number.isFinite(now) && now >= before) {
            const elapsedDays = Math.max(0, Math.round((now - before) / 86400000));
            const oldShift = Math.max(0, Math.trunc(Number(old.cycleShift)) || 0);
            const effectiveLength = length + oldShift;
            const distanceThroughWrap = Math.max(1, effectiveLength - old.lastCycleDay + day);
            if (elapsedDays >= distanceThroughWrap) same = false;
        }
    }

    if (same) return { cycleKey:old.cycleKey, sequence:old.sequence || 1, cycleLength:length };
    const sequence = Number.isInteger(old.sequence) ? old.sequence + 1 : 1;
    return { cycleKey:`${who}:${length}:${sequence}`, sequence, cycleLength:length };
}

function pooledConceptionChance(exposures) {
    const values = (Array.isArray(exposures) ? exposures : [])
        .map(x => Math.max(0, Math.min(100, Number(x?.chance) || 0)))
        .filter(x => x > 0)
        .sort((a,b) => b-a);
    if (!values.length) return 0;
    let total = values[0];
    // Strongest exposure dominates. Additional exposures have rapidly diminishing weight:
    // second 25%, third 12.5%, fourth 6.25%, etc.
    for (let i=1; i<values.length; i++) total += values[i] * (0.25 * Math.pow(0.5, i-1));
    return Math.max(0, Math.min(100, Math.round(total)));
}

function addConceptionExposure(carrier, who, root, currentDay, exposureChance, contraceptionFailed, methods=[], eventKey=null, position=null) {
    const identity = conceptionCycleIdentity(carrier, who, root, currentDay);
    let pool = carrier._conceptionPool;
    if (!pool || pool.cycleKey !== identity.cycleKey) {
        pool = carrier._conceptionPool = {
            cycleKey: identity.cycleKey,
            sequence: identity.sequence,
            cycleLength: identity.cycleLength,
            cycleShift: Math.max(0, Math.trunc(Number(carrier?._cycleShift)) || 0),
            roll: roll(100),
            chance: 0,
            exposures: [],
            lastCycleDay: currentDay,
            createdRpDate: root?.rpDate || null,
            lastRpDate: root?.rpDate || null,
        };
    }
    if (!Array.isArray(pool.exposures)) pool.exposures = [];
    pool.exposures.push({
        day: currentDay,
        chance: exposureChance,
        rpDate: root?.rpDate || null,
        eventKey: eventKey || null,
        position: Number.isSafeInteger(position) ? position : null,
        contraceptionFailed: !!contraceptionFailed,
        methods: Array.isArray(methods) ? methods.map(x => x?.method || x).filter(Boolean) : [],
    });
    pool.lastCycleDay = currentDay;
    pool.lastRpDate = root?.rpDate || pool.lastRpDate || null;
    pool.cycleShift = Math.max(0, Math.trunc(Number(carrier?._cycleShift)) || 0);
    pool.chance = pooledConceptionChance(pool.exposures);
    return pool;
}

function dedupeConceptionPoolExposures(carrier) {
    const pool = carrier?._conceptionPool;
    if (!pool || !Array.isArray(pool.exposures) || pool.exposures.length < 2) return false;
    const seen = new Set();
    let changed = false;
    const exposures = pool.exposures.filter(item => {
        const position = Number(item?.position);
        const key = item?.eventKey || (Number.isSafeInteger(position) && position > 0
            ? `turn:${position}`
            : conceptionEventKey(item?.rpDate));
        if (!key) return true; // Legacy entries without an identity cannot be safely merged.
        if (seen.has(key)) { changed = true; return false; }
        seen.add(key);
        return true;
    });
    if (changed) {
        pool.exposures = exposures;
        pool.chance = pooledConceptionChance(exposures);
    }
    return changed;
}

function clearConceptionPool(carrier) {
    if (carrier) carrier._conceptionPool = null;
}

export function checkConception(encounterMethods = [], context = {}) {
    const s = getSettings();
    const p = getPregnancyData();

    if (!s.isEnabled) return null;
    if (p.isPregnant) return null;
    if (!canCarry(s, 'user')) return null;
    // Story controls do not change cycle state or fictional contraceptive use.
    if (!allowsAutomaticConception(s, 'user') || !worldAllowsAutomaticConception(s)) return null;

    dedupeConceptionPoolExposures(p);
    const eventKey = conceptionEventKey(p.rpDate, context.position, context.eventIndex || 1);
    if (hasConceptionEvent(p, eventKey, p.rpDate)) return { duplicate: true, eventKey };

    p._stats = p._stats || { checks: 0, conceptions: 0 };

    const currentCycleDay = getCycleDay();
    // Fertility comes from the same cycle day used by UI and prompts.
    let cycleModifier = hasOvulation(s, 'user') ? getCycleModifier(currentCycleDay, cycleLength(s, 'user'), hasMenstrualCycle(s, 'user') ? bleedingDays(s, 'user') : 0) : 1;

    let chance = Math.max(0, Math.min(100, Math.round(CHANCES.base * cycleModifier)));
    const heat=heatDay(s,'user',currentCycleDay,p.rpDate);
    const heatRules=heatSettings(s,'user');
    if (isOmegaverse(s) && heatRules.fertility==='required' && !heat?.active)chance=0;
    if (isOmegaverse(s) && heatRules.fertility==='boost' && heat?.active)chance=Math.min(100,Math.round(chance*1.5));

    // Internal implementation note.
    const pp = getPostpartum(p, p);
    if (pp) chance = Math.max(0, Math.min(100, Math.round(chance * pp.fertilityMul)));
    // Reduce each eligible exposure BEFORE adding it to the existing
    // per-cycle conception pool; never add a second pregnancy roll.
    chance = worldAdjustedChance(s, planningAdjustedChance(s, 'user', chance));

    const contraception = getContraception('user');
    const protection = protectionRoll(contraception, getContraceptionDetails('user'), p.rpDate, Math.random, encounterMethods, getFantasyProtection('user'));
    const contraceptionFailed = protection.methods.length > 0 && !protection.protected;
    const exposureChance = protection.protected ? 0 : chance;
    if (contraceptionFailed && s.showNotifications) showNotification(L('contraceptionFailed'), 'warning');

    // Protected encounters and biologically impossible/disabled windows do not inflate the pool.
    const pool = exposureChance > 0
        ? addConceptionExposure(p, 'user', p, currentCycleDay, exposureChance, contraceptionFailed, protection.methods, eventKey, context.position)
        : p._conceptionPool;
    const cycleChance = exposureChance > 0 ? pool.chance : (pool?.chance || 0);
    const conceptionRoll = exposureChance > 0 ? pool.roll : (pool?.roll ?? null);
    const success = exposureChance > 0 && conceptionRoll <= cycleChance;

    const result = {
        roll: conceptionRoll,
        chance: cycleChance,
        exposureChance,
        exposureCount: pool?.exposures?.length || 0,
        contraception,
        contraceptionFailed,
        protected: protection.protected,
        cycleDay: currentCycleDay,
        success,
    };

    const savedCheck = recordConceptionCheck(p, {
        eventKey,
        rpDate: p.rpDate || null,
        position: Number.isSafeInteger(context.position) ? context.position : null,
        eventIndex: Math.max(1, Math.trunc(Number(context.eventIndex) || 1)),
        eventText: String(context.eventText || '').slice(0, 1200),
        cycleDay: currentCycleDay,
        protected: !!protection.protected,
        exposureChance,
        methods: protection.methods.map(x => x.method),
        outcome: success ? 'conceived' : protection.protected ? 'protected' : exposureChance <= 0 ? 'no_chance' : 'not_conceived',
        cyclePoolChance: cycleChance,
        conceptionRoll: conceptionRoll,
        poolExposureCount: pool?.exposures?.length || 0,
        verifiedExposure: context.verifiedExposure === true,
    });
    if (!savedCheck) return { duplicate: true, eventKey };
    p._stats.checks++;

    if (success) {
        p.cycleDayAtConception = getCycleDay();
        p.isPregnant = true;
        clearConceptionPool(p);
    p.lossRecovery = null;
        s._birthBlockedUntilUser = null;
        // Internal implementation note.
        // Internal implementation note.
        // Internal implementation note.
        // Internal implementation note.
        const freshConception = p.rpDate || null;
        p.conceptionDate = freshConception;
        p._conceptionAnchored = !!p.rpDate;
        p.pregnancyWeeks = 0;
        p.datingMode=s.pregnancyDatingMode;
        p._plannedComplications = s.complicationWarningSource === 'plot_scheduled' ? rollPlannedComplications(conceptionTerm(s, 'user',p)) : [];
        p._stats.conceptions++;

        const twinsChance = s.twinsChance ?? 3;
        const tripletsChance = s.tripletsChance ?? 0.1;
        const multiplesRoll = roll(1000) / 10;

        if (multiplesRoll <= tripletsChance) {
            p.fetusCount = 3;
        } else if (multiplesRoll <= twinsChance) {
            p.fetusCount = 2;
        } else {
            p.fetusCount = 1;
        }

        p.fetusSex = [];
        for (let i = 0; i < p.fetusCount; i++) {
            p.fetusSex.push(roll(2) === 1 ? 'M' : 'F');
        }

        assignFetalGenomes(p);
        // Internal implementation note.
        p.pregnancyKnown = !s.hiddenPregnancy;
        p.lastTestResult = null;
        p.testTakenAt = null;

        if (s.showNotifications) {
            if (p.pregnancyKnown) {
                showNotification(`<i class="fa-solid fa-check"></i> Pregnancy! Day ${currentCycleDay}, cycle pool ${conceptionRoll}/${cycleChance}<br>${formatFetusCount(p.fetusCount)} | Sex: ?`, 'success');
            } else {
                showNotification(`<i class="fa-solid fa-user-secret"></i> Conception occurred, but she does not know yet. Wait for a missed period and take a test.`, 'success');
            }
        }
    } else if (s.showNotifications) {
        if (protection.protected) {
            showNotification(`<i class="fa-solid fa-shield"></i> Conception check saved — protected encounter; conception pool unchanged`, 'info');
        } else if (exposureChance <= 0) {
            showNotification(`<i class="fa-solid fa-xmark"></i> Conception check saved — no biological chance for this encounter`, 'info');
        } else {
            showNotification(`<i class="fa-solid fa-check"></i> Conception check saved — no pregnancy this time. Day ${currentCycleDay} · exposure ${exposureChance}% · cycle pool ${cycleChance}% · roll ${conceptionRoll}`, 'info');
        }
    }

    saveSettingsDebounced();
    _syncUI();
    _updatePromptInjection();

    return result;
}

// Internal implementation note.
// Internal implementation note.
// Internal implementation note.
export function terminatePregnancy(reason) {
    const s = getSettings();
    const p = getPregnancyData();
    if (!p.isPregnant) return false;
    p.isPregnant = false;
    p.conceptionDate = null;
    p.pregnancyWeeks = 0;
    p.fetusCount = 1;
    p.fetusSex = [];
    p.fetusSexRevealed = false;
    p.complications = [];
    p._plannedComplications = [];
    p.healthStatus = 'normal';
    p._conceptionAnchored = false;
    p.mood = '';
    p.libido = '';
    p.weightGain = '';
    p.babyActivity = '';
    p._dynamic = {};
    // Internal implementation note.
    // Internal implementation note.
    p._userSetWeeksAt = Date.now();
    try {
        if (!s._historyScanInProgress) {
            const ctx = typeof SillyTavern?.getContext === 'function' ? SillyTavern.getContext() : window;
            const chatLen = ctx?.chat?.length || 0;
            s._birthBlockedUntilUser = chatLen + 10;
            // Internal implementation note.
            s._conceptionBlockedUntilUser = chatLen + 6;
            s._lastConceptionRollAt = null;
        }
    } catch (e) { reportError('[Reproductive] handled exception:', e); }
    saveSettingsDebounced();
    _syncUI();
    _updatePromptInjection();
    return true;
}

export function resetPregnancy() {
    const s = getSettings();
    const p = getPregnancyData();

    // Internal implementation note.
    // Internal implementation note.
    if (p.isPregnant) {
        createUndoCheckpoint('Reset pregnancy');
        terminatePregnancy('manual');
        return;
    }

    p._userSetWeeksAt = Date.now();
    try {
        const ctx = typeof SillyTavern?.getContext === 'function' ? SillyTavern.getContext() : window;
        const chatLen = ctx?.chat?.length || 0;
        s._conceptionBlockedUntilUser = chatLen + 10;
        s._birthBlockedUntilUser = chatLen + 10;
        s._lastScannedPosition = chatLen;
    } catch (e) { reportError('[Reproductive] handled exception:', e); }
    refreshSnap();
    saveSettingsDebounced();
    _syncUI();
    _updatePromptInjection();
}

export function resetBaby() {
    const s = getSettings();
    const p = getPregnancyData();
    if (p.hasBaby || (Array.isArray(p.babies) && p.babies.length > 0)) createUndoCheckpoint('Reset baby');
    // Block re-detection from stale context (conception, birth, AND text-week parsing)
    try {
        const ctx = typeof SillyTavern?.getContext === 'function' ? SillyTavern.getContext() : window;
        const chatLen = ctx?.chat?.length || 0;
        // Internal implementation note.
        s._conceptionBlockedUntilUser = chatLen + 10;
        s._conceptionBlockedUntilChar = chatLen + 10;
        s._birthBlockedUntilUser = chatLen + 10;
        s._birthBlockedUntilChar = chatLen + 10;
        s._lastScannedPosition = chatLen;
    } catch (e) { reportError('[Reproductive] handled exception:', e); }
    p.hasBaby = false;
    p.babyName = '';
    p.babySex = [];
    p.babyCount = 0;
    p.babyAge = '';
    p.babyHealth = 'normal';
    p.babyTeething = false;
    p.babyColicky = false;
    p.babyDiaperClean = true;
    p.babyFeedingType = '';
    p.babySleep = '';
    p.babyMood = '';
    p.babyMilestones = [];
    p.babyBirthRpDate = null;
    p.babyLastFeedRpDate = null;
    p.babyLastChangeRpDate = null;
    p.momState = '';
    p.babies = [];
    // Internal implementation note.
    p._userSetWeeksAt = Date.now();
    refreshSnap();
    saveSettingsDebounced();
    _syncUI();
    _updatePromptInjection();
}

export function visitDoctor() {
    const s = getSettings();
    const p = getPregnancyData();

    if (!p.isPregnant) return;

    if (s.complicationWarningSource !== 'plot_scheduled') {
        const active = (p.complications || []).filter(c => !c.resolved);
        if (!active.length) return;
        for (const comp of active) {
            comp.care ||= [];
            comp.care.push({kind:'care',rpDate:p.rpDate||null});
            comp.status = 'under care';
        }
        saveSettingsDebounced(); _syncUI(); _updatePromptInjection();
        if (s.showNotifications && s.complicationNotifications !== false)
            showNotification('<i class="fa-solid fa-hospital"></i> Medical visit recorded; outcome awaits RP confirmation', 'info');
        return;
    }
    if (p.lastDoctorVisitRpDate && p.rpDate) {
        const lastVisit = new Date(p.lastDoctorVisitRpDate);
        const currentRpDate = new Date(p.rpDate);
        const daysSinceVisit = Math.floor((currentRpDate - lastVisit) / 86400000);

        if (daysSinceVisit < 3) {
            if (s.showNotifications) {
                showNotification(`<i class="fa-solid fa-hospital"></i> Next visit in ${3 - daysSinceVisit} RP days.`, 'info');
            }
            return;
        }
    }

    p.lastDoctorVisitRpDate = p.rpDate || new Date().toISOString();

    const unresolvedComplications = p.complications.filter(c => !c.resolved);

    if (unresolvedComplications.length === 0) {
        if (s.showNotifications) {
            showNotification('<i class="fa-solid fa-hospital"></i> Doctor: Everything is fine!', 'success');
        }
        saveSettingsDebounced();
        return;
    }

    let healed = 0;
    let failed = 0;

    for (const complication of unresolvedComplications) {
        const healChance = complication.severity === 'critical' ? 50 : 75;
        if (roll(100) <= healChance) {
            complication.resolved = true;
            healed++;
        } else {
            failed++;
        }
    }

    const hasUnresolvedCritical = p.complications.some(c => c.severity === 'critical' && !c.resolved);
    const hasUnresolvedWarning = p.complications.some(c => c.severity === 'warning' && !c.resolved);
    p.healthStatus = hasUnresolvedCritical ? 'critical' : hasUnresolvedWarning ? 'warning' : 'normal';

    saveSettingsDebounced();
    _syncUI();

    if (s.showNotifications) {
        if (healed > 0 && failed === 0) {
            showNotification(`<i class="fa-solid fa-hospital"></i> Treated: ${healed} complications`, 'success');
        } else if (healed > 0) {
            showNotification(`<i class="fa-solid fa-hospital"></i> Treated: ${healed}; remaining: ${failed}`, 'info');
        } else {
            showNotification('<i class="fa-solid fa-hospital"></i> Treatment did not resolve it; another visit is needed', 'warning');
        }
    }
}

// Internal implementation note.
// Internal implementation note.
// Internal implementation note.
export function createPregnancyFromWeeks(weeks, { notify = true } = {}) {
    const s = getSettings();
    const p = getPregnancyData();
    // Internal implementation note.
    if (p.isPregnant || p.hasBaby || !allowsAutomaticConception(s, 'user') || !worldAllowsAutomaticConception(s)) return false;
    const w = parseInt(weeks);
    if (!(w >= 0 && w <= 999)) return false;

    const anchor = p.rpDate ? new Date(p.rpDate) : new Date();
    // An AI's gestational-week statement includes ~2 preconception weeks;
    // internally the tracker always stores elapsed weeks since conception.
    const mode=s.pregnancyDatingMode==='obstetric'?'obstetric':'conception';
    const elapsedWeeks=Math.max(0,w-(mode==='obstetric'?2:0));
    p.cycleDayAtConception = getCycleDay();
    p.isPregnant = true;
    clearConceptionPool(p);
    p.lossRecovery = null;
    p.datingMode=mode;
    p.conceptionDate = new Date(anchor.getTime() - elapsedWeeks * 7 * 86400000).toISOString();
    p._conceptionAnchored = true;
    p.pregnancyWeeks = elapsedWeeks;
    p.fetusCount = p.fetusCount || 1;
    if (!p.fetusSex || p.fetusSex.length === 0) {
        p.fetusSex = [];
        for (let i = 0; i < p.fetusCount; i++) {
            p.fetusSex.push(roll(2) === 1 ? 'M' : 'F');
        }
    }
    p.healthStatus = p.healthStatus || 'normal';
    assignFetalGenomes(p);

    saveSettingsDebounced();
    if (notify && s.showNotifications) {
        showNotification(`<i class="fa-solid fa-baby"></i> Pregnancy detected from text: ${w} weeks`, 'success');
    }
    return true;
}

// Internal implementation note.
// Internal implementation note.
// Internal implementation note.
// Internal implementation note.
export function createPregnancyFromStateTag(pregState, { notify = true } = {}) {
    const s = getSettings();
    const p = getPregnancyData();
    if (p.isPregnant || p.hasBaby || !allowsAutomaticConception(s, 'user') || !worldAllowsAutomaticConception(s) || !pregState || !pregState.conceptionDate) return false;

    const conceptionMs = new Date(pregState.conceptionDate).getTime();
    if (isNaN(conceptionMs)) return false;

    p.cycleDayAtConception = getCycleDay();
    p.isPregnant = true;
    clearConceptionPool(p);
    p.lossRecovery = null;
    p.conceptionDate = pregState.conceptionDate;
    p.datingMode = s.pregnancyDatingMode==='obstetric'?'obstetric':'conception';
    p._conceptionAnchored = true;
    p.fetusCount = pregState.fetusCount || 1;
    p.fetusSex = (pregState.fetusSex && pregState.fetusSex.length > 0)
        ? [...pregState.fetusSex]
        : Array.from({ length: p.fetusCount }, () => (roll(2) === 1 ? 'M' : 'F'));
    p.fetusSexRevealed = pregState.fetusSex?.length > 0 && pregState.fetusSex.every(x => x === 'M' || x === 'F');
    assignFetalGenomes(p);
    if (pregState.fatherName) p.fatherName = pregState.fatherName;
    p.healthStatus = p.healthStatus || 'normal';

    // Internal implementation note.
    if (p.rpDate) {
        const rpMs = new Date(p.rpDate).getTime();
        p.pregnancyWeeks = rpMs >= conceptionMs ? Math.floor((rpMs - conceptionMs) / (7 * 86400000)) : 0;
    } else {
        p.pregnancyWeeks = 0;
    }

    saveSettingsDebounced();
    if (notify && s.showNotifications) {
        showNotification(`<i class="fa-solid fa-baby"></i> Pregnancy restored from context: ${p.pregnancyWeeks} weeks`, 'success');
    }
    return true;
}

// Internal implementation note.
// Internal implementation note.
// fetusCount: 1-4
// Internal implementation note.
export function startManualPregnancy(conceptionDateISO, fetusCount, fetusSex = null, secondParent = undefined) {
    const s = getSettings();
    const p = getPregnancyData();
    // Locked requires explicitly switching the OOC story control off first.
    if (!allowsManualConception(s, 'user')) return false;
    s._conceptionBlockedUntilUser = null;
    s._birthBlockedUntilUser = null;
    const count = Math.max(1, Math.min(4, parseInt(fetusCount) || 1));

    if (secondParent !== undefined) {
        p.fatherName = String(secondParent).trim().slice(0, 80);
        p._secondParentManual = true;
    }
    p.cycleDayAtConception = getCycleDay();
    p.isPregnant = true;
    clearConceptionPool(p);
    p.lossRecovery = null;
    p.datingMode=s.pregnancyDatingMode;
    p.conceptionDate = conceptionDateISO;
    // Internal implementation note.
    // Internal implementation note.
    p._conceptionAnchored = true;
    // Internal implementation note.
    p._userSetWeeksAt = Date.now();
    p.fetusCount = count;
    p.healthStatus = 'normal';
    p.complications = [];
    p._plannedComplications = [];

    // Internal implementation note.
    if (Array.isArray(fetusSex) && fetusSex.length === count) {
        p.fetusSex = [...fetusSex];
    } else {
        p.fetusSex = [];
        for (let i = 0; i < count; i++) {
            p.fetusSex.push(roll(2) === 1 ? 'M' : 'F');
        }
    }
    p.fetusSexRevealed = false;
    assignFetalGenomes(p);

    // Internal implementation note.
    if (p.rpDate) {
        const calc = calculateWeeksFromDates(p.conceptionDate, p.rpDate, 0);
        p.pregnancyWeeks = calc.weeks;
    } else {
        p.pregnancyWeeks = 0;
    }

    refreshSnap();
    saveSettingsDebounced();
    _syncUI();
    _updatePromptInjection();

    if (getSettings().showNotifications) {
        const dateStr = new Date(conceptionDateISO).toLocaleDateString('en-US');
        showNotification(`<i class="fa-solid fa-check"></i> Pregnancy: conception ${dateStr}, ${count} fetus(es), ${p.pregnancyWeeks} weeks`, 'success');
    }

    return p;
}

// Internal implementation note.
// Internal implementation note.
// Internal implementation note.
// Internal implementation note.
function fmtAgeShort(days) {
    days = Math.max(0, parseInt(days) || 0);
    if (days === 0) return 'newborn';
    if (days < 30) return `${days} days`;
    const months = Math.floor(days / 30);
    if (months < 12) return `${months} months`;
    const years = Math.floor(days / 365);
    const remM = Math.floor((days % 365) / 30);
    return remM > 0 ? `${years} years ${remM} months` : `${years} ${years === 1 ? 'year' : 'years'}`;
}

export function startManualBaby(babiesData) {
    if (!Array.isArray(babiesData) || babiesData.length === 0) return null;
    const p = getPregnancyData();

    // Internal implementation note.
    const existingBabies = Array.isArray(p.babies) ? [...p.babies] : [];

    // Internal implementation note.
    const nowRp = p.rpDate ? new Date(p.rpDate) : new Date();

    p.isPregnant = false;
    p.conceptionDate = null;
    p.pregnancyWeeks = 0;
    p.fetusCount = 0;
    p.fetusSex = [];
    p.fetusSexRevealed = false;
    p.fetusGenetics=[];
    p.hasBaby = true;
    p.babyCount = existingBabies.length + babiesData.length;
    p.babyHealth = 'normal';
    p.babyMood = 'calm';
    p.babyDiaperClean = true;
    p.babySleep = 'Sleeping';
    p.babyAge = fmtAgeShort(babiesData[0].ageDays || 0);

    p.babies = [...existingBabies];
    babiesData.forEach((b, i) => {
        const ageDays = parseInt(b.ageDays) || 0;
        const birthMs = nowRp.getTime() - ageDays * 86400000;
        const genome= b.genetics ? overrideBabyGenetics(newChildGenome(),b.genetics) : newChildGenome();
        if(b.species)genome.species=b.species;
        p.babies.push({
            name: b.name || '',
            sex: ['M','F','?'].includes(b.sex) ? b.sex : '?',
            health: 'normal',
            mood: 'calm',
            sleep: 'Sleeping',
            diaperClean: true,
            teething: false,
            colicky: false,
            feedingType: '',
            milestones: [],
            personality: Array.isArray(b.personality) ? b.personality : [],
            appearance: Array.isArray(b.appearance)&&b.appearance.length ? b.appearance : babyAppearance(genome),
            species:genome.species, genetics:genome,
            fatherName: b.fatherName || '',
            birthRpDate: new Date(birthMs).toISOString(),
            age: fmtAgeShort(ageDays),
        });
    });

    syncBabyLegacyFields(p);

    // Internal implementation note.
    // Internal implementation note.
    try {
        import('./baby-care.js').then(m => {
            m.updateBabyCare();
            refreshSnap();
            saveSettingsDebounced();
            _syncUI();
            _updatePromptInjection();
            _renderInfoblock();
        }).catch(e => reportError('[Reproductive] manual baby refresh error:', e));
    } catch (e) { reportError('[Reproductive] manual baby refresh error:', e); }

    refreshSnap();
    saveSettingsDebounced();
    _syncUI();
    _updatePromptInjection();
    _renderInfoblock();

    if (getSettings().showNotifications) {
        showNotification(`<i class="fa-solid fa-baby"></i> Baby added: ${p.babies[p.babies.length-1].name || 'unnamed'}`, 'success');
    }
    return p;
}

// Internal implementation note.
// Internal implementation note.
export function graduateBabies(graduatedBabies) {
    if (!Array.isArray(graduatedBabies) || graduatedBabies.length === 0) return;
    const p = getPregnancyData();
    if (!Array.isArray(p.grownChildren)) p.grownChildren = [];

    const ids = new Set(graduatedBabies.map(b => `${b.name || ''}|${b.birthRpDate || ''}|${b.sex || ''}`));

    // Internal implementation note.
    for (const baby of graduatedBabies) {
        p.grownChildren.push({
            name: baby.name || '',
            sex: baby.sex || '?',
            personality: baby.personality || [],
            appearance: baby.appearance || [],
            species: baby.species || baby.genetics?.species || 'Unknown',
            genetics: baby.genetics ? structuredClone(baby.genetics) : null,
            developmentRate: baby.developmentRate || developmentRate(getSettings()),
            fatherName: baby.fatherName || '',
            birthRpDate: baby.birthRpDate || null,
            graduatedRpDate: p.rpDate || null,
            special: baby.special || null,
            milestones: Array.isArray(baby.milestones) ? [...baby.milestones] : [],
        });
    }

    // Internal implementation note.
    p.babies = (p.babies || []).filter(b => !ids.has(`${b.name || ''}|${b.birthRpDate || ''}|${b.sex || ''}`));
    syncBabyLegacyFields(p);

    saveSettingsDebounced();
    _syncUI();
    _updatePromptInjection();
    _renderInfoblock();
}

// Internal implementation note.
// Internal implementation note.
export function checkBabyGraduation() {
    const s = getSettings();
    const p = getPregnancyData();
    if (!p.hasBaby || !Array.isArray(p.babies) || p.babies.length === 0) return [];
    if (!p.rpDate) return [];

    const maxDays = s.babyMaxAgeDays ?? 730;
    if (maxDays === 0) return []; // Never graduate automatically; manual only.
    const nowMs = new Date(p.rpDate).getTime();
    const graduates = [];

    for (const baby of p.babies) {
        if (!baby.birthRpDate) continue;
        const birthMs = new Date(baby.birthRpDate).getTime();
        if (isNaN(birthMs)) continue;
        const ageDays = (nowMs - birthMs) / 86400000;
        const measured = s.babyGraduationBasis === 'chronological' ? ageDays : ageDays * (Number(baby.developmentRate)||developmentRate(s));
        if (measured >= maxDays) {
            graduates.push(baby);
        }
    }
    return graduates;
}

// ═══════════════════════════════════════════
// Internal implementation note.
// Internal implementation note.
// ═══════════════════════════════════════════

// Internal implementation note.
export function partnerCheckConception(encounterMethods = [], context = {}) {
    const s = getSettings();
    const c = getPartnerData();
    if (!s.isEnabled || c.isPregnant) return null;
    if (!canCarry(s, 'char')) {
        return null;
    }
    if (!allowsAutomaticConception(s, 'char') || !worldAllowsAutomaticConception(s)) return null;
    const p = getPregnancyData();

    dedupeConceptionPoolExposures(c);
    const eventKey = conceptionEventKey(p.rpDate, context.position, context.eventIndex || 1);
    if (hasConceptionEvent(c, eventKey, p.rpDate)) return { duplicate: true, eventKey };

    p._stats = p._stats || { checks: 0, conceptions: 0 };
    let cycleModifier = hasOvulation(s, 'char') ? getCycleModifier(c.cycleDay || 1, cycleLength(s, 'char'), hasMenstrualCycle(s,'char') ? bleedingDays(s, 'char') : 0) : 1;

    let chance = Math.max(0, Math.min(100, Math.round(CHANCES.base * cycleModifier)));
    const heat=heatDay(s,'char',c.cycleDay||1,p.rpDate);
    const heatRules=heatSettings(s,'char');
    if (isOmegaverse(s) && heatRules.fertility==='required' && !heat?.active)chance=0;
    if (isOmegaverse(s) && heatRules.fertility==='boost' && heat?.active)chance=Math.min(100,Math.round(chance*1.5));
    chance = worldAdjustedChance(s, planningAdjustedChance(s, 'char', chance));
    const contraception = getContraception('char');
    const protection = protectionRoll(contraception, getContraceptionDetails('char'), p.rpDate, Math.random, encounterMethods, getFantasyProtection('char'));
    const contraceptionFailed = protection.methods.length > 0 && !protection.protected;
    const exposureChance = protection.protected ? 0 : chance;
    if (contraceptionFailed && s.showNotifications) showNotification(L('contraceptionFailed'), 'warning');

    const pool = exposureChance > 0
        ? addConceptionExposure(c, 'char', p, c.cycleDay || 1, exposureChance, contraceptionFailed, protection.methods, eventKey, context.position)
        : c._conceptionPool;
    const cycleChance = exposureChance > 0 ? pool.chance : (pool?.chance || 0);
    const r = exposureChance > 0 ? pool.roll : (pool?.roll ?? null);
    const success = exposureChance > 0 && r <= cycleChance;

    const savedCheck = recordConceptionCheck(c, {
        eventKey,
        rpDate: p.rpDate || null,
        position: Number.isSafeInteger(context.position) ? context.position : null,
        eventIndex: Math.max(1, Math.trunc(Number(context.eventIndex) || 1)),
        eventText: String(context.eventText || '').slice(0, 1200),
        cycleDay: c.cycleDay || 1,
        protected: !!protection.protected,
        exposureChance,
        methods: protection.methods.map(x => x.method),
        outcome: success ? 'conceived' : protection.protected ? 'protected' : exposureChance <= 0 ? 'no_chance' : 'not_conceived',
        cyclePoolChance: cycleChance,
        conceptionRoll: r,
        poolExposureCount: pool?.exposures?.length || 0,
        verifiedExposure: context.verifiedExposure === true,
    });
    if (!savedCheck) return { duplicate: true, eventKey };
    p._stats.checks++;

    if (success) {
        c.cycleDayAtConception = c.cycleDay || 1;
        c.isPregnant = true;
        clearConceptionPool(c);
    c.lossRecovery = null;
        c.pregnancyKnown = !s.hiddenPregnancy;
        c.lastTestResult = null;
        s._birthBlockedUntilChar = null;
        c.conceptionDate = p.rpDate || null;
        c._conceptionAnchored = !!p.rpDate;
        c.pregnancyWeeks = 0;
        c.datingMode=s.pregnancyDatingMode;
        c._plannedComplications = s.complicationWarningSource === 'plot_scheduled' ? rollPlannedComplications(conceptionTerm(s, 'char',c)) : [];
        c.healthStatus = 'normal';
        p._stats.conceptions++;
        const mult = roll(1000) / 10;
        c.fetusCount = mult <= (s.tripletsChance ?? 0.1) ? 3 : mult <= (s.twinsChance ?? 3) ? 2 : 1;
        c.fetusSex = [];
        for (let i = 0; i < c.fetusCount; i++) c.fetusSex.push(roll(2) === 1 ? 'M' : 'F');
        c.fetusSexRevealed = false;
        assignFetalGenomes(c);
        if (!c._secondParentManual && !c.fatherName) c.fatherName = carrierName('user');
        if (s.showNotifications) {
            showNotification(`<i class="fa-solid fa-check"></i> ${carrierName('char')} is pregnant! ${formatFetusCount(c.fetusCount)}`, 'success');
        }
    } else if (s.showNotifications) {
        if (protection.protected) {
            showNotification(`<i class="fa-solid fa-shield"></i> ${carrierName('char')}: conception check saved — protected encounter; pool unchanged`, 'info');
        } else if (exposureChance <= 0) {
            showNotification(`<i class="fa-solid fa-xmark"></i> ${carrierName('char')}: conception check saved — no biological chance this encounter`, 'info');
        } else {
            showNotification(`<i class="fa-solid fa-check"></i> ${carrierName('char')}: conception check saved — no pregnancy this time · exposure ${exposureChance}% · cycle pool ${cycleChance}% · roll ${r}`, 'info');
        }
    }

    saveSettingsDebounced();
    _syncUI();
    _updatePromptInjection();
    return { success, roll: r, chance: cycleChance, exposureChance, exposureCount: pool?.exposures?.length || 0, contraceptionFailed, protected: protection.protected };
}

// Internal implementation note.
export function partnerBirth(babyTraits, options = {}) {
    const s = getSettings();
    const p = getPregnancyData();
    const c = getPartnerData();
    const birthSource = options.source || 'tag';
    if (!canTriggerBirth(c, s, birthSource)) return false;
    if(birthSource==='manual' && !s._historyScanInProgress){
        const {_history,_undoSnapshot,_turnBaseline,_manualDeliveryBackup,...before}=p;
        p._manualDeliveryBackup=structuredClone(before);
    }

    const count = c.fetusCount || 1;
    const sexes = c.fetusSex?.length ? [...c.fetusSex] : ['?'];
    const inheritedFetalGenomes=newbornGenomesFor(c,c.fetusCount||1);
    const birthRpDate = resolveBirthRpDate(c, p, s, birthSource);
    const motherName = carrierName('char');
    const fatherName = c._secondParentManual ? c.fatherName : c.fatherName || carrierName('user');

    // Internal implementation note.
    c.isPregnant = false;
    c.conceptionDate = null;
    c.pregnancyWeeks = 0;
    c.fetusCount = 1;
    c.fetusSex = [];
    c.fetusGenetics=[];
    c.fetusSexRevealed = false;
    c.complications = [];
    c._plannedComplications = [];
    c._dynamic = {};

    // Internal implementation note.
    if (!Array.isArray(p.babies)) p.babies = [];
    const newbornGenomes = inheritedFetalGenomes;
    const newbornLooks = newbornGenomes.map(babyAppearance);
    const startIdx = p.babies.length;
    for (let i = 0; i < count; i++) {
        p.babies.push({
            name: '', sex: sexes[i] || '?', health: 'normal', mood: 'calm', sleep: 'Sleeping',
            diaperClean: true, teething: false, colicky: false, feedingType: '',
            milestones: [], personality: [], appearance: newbornLooks[i],
            species: newbornGenomes[i].species, genetics: newbornGenomes[i],
            fatherName, motherName, bornBy: 'char',
            birthRpDate, age: 'newborn',
        });
    }
    syncBabyLegacyFields(p);
    c.postpartum = { startRpDate: birthRpDate, lactating: null, feeding: 'unknown', cycleResumed: false };
    c.pregnancyKnown = false;
    c.lastTestResult = null;

    // Internal implementation note.
    try {
        if (!s._historyScanInProgress) {
            const ctx = typeof SillyTavern?.getContext === 'function' ? SillyTavern.getContext() : window;
            const chatLen = ctx?.chat?.length || 0;
            s._conceptionBlockedUntilChar = chatLen + 12;
            s._birthBlockedUntilChar = chatLen + 12;
        }
    } catch (e) { reportError('[Reproductive] handled exception:', e); }

    saveSettingsDebounced();
    _syncUI();
    _updatePromptInjection();

    // Internal implementation note.
    const modelTraits = babyTraits?.babies && Array.isArray(babyTraits.babies) ? babyTraits.babies : [];
    const dialogBabies = [];
    for (let i = 0; i < count; i++) {
        const mt = modelTraits[i] || {};
        dialogBabies.push({
            sex: sexes[i] || '?',
            name: mt.name || mt.\u0438\u043c\u044f || '',
            fatherName: c._secondParentManual ? fatherName : fatherName || mt.fatherName || mt.father || '',
            personality: Array.isArray(mt.personality) ? mt.personality : null,
            species: p.babies[startIdx + i].species,
            appearance: mergeBabyAppearance(p.babies[startIdx + i].appearance, mt.appearance),
            special: mt.special !== undefined ? mt.special : undefined,
        });
    }
    const applyPartnerNewbornTraits = (names, traitsData) => {
        for (let i = 0; i < count; i++) {
            const baby = p.babies[startIdx + i];
            if (!baby) continue;
            if (names[i]) baby.name = names[i];
            const tr = traitsData[i] || {};
            if (Array.isArray(tr.personality) && tr.personality.length) baby.personality = tr.personality;
            if (Array.isArray(tr.appearance) && tr.appearance.length) baby.appearance = tr.appearance;
            if (tr.special) baby.special = tr.special;
            if (tr.fatherName) baby.fatherName = tr.fatherName;
            if (tr.species !== undefined) { baby.species=tr.species; baby.genetics={...baby.genetics,species:tr.species}; }
            if (['M','F','?'].includes(tr.sex))baby.sex=tr.sex;
        }
        if (p.babies[0]?.name) p.babyName = p.babies[0].name;
        saveSettingsDebounced();
        _syncUI();
        _updatePromptInjection();
        syncBabyLegacyFields(p);
        _renderInfoblock();
    };
    if (options.silent) {
        const names = dialogBabies.map(b => b.name || '');
        const traits = dialogBabies.map(b => ({
            personality: Array.isArray(b.personality) ? b.personality : [],
            appearance: Array.isArray(b.appearance) ? b.appearance : [],
            special: b.special,
            fatherName: b.fatherName,
        }));
        applyPartnerNewbornTraits(names, traits);
    } else {
        showBirthDialog(dialogBabies, applyPartnerNewbornTraits);
    }

    if (!options.silent && s.showNotifications) showNotification(`<i class="fa-solid fa-baby"></i> ${motherName} gave birth!`, 'success');
    return true;
}

// Internal implementation note.
export function startPartnerPregnancy(conceptionDateISO, fetusCount, fetusSex = null, secondParent = undefined) {
    const s = getSettings();
    const c = getPartnerData();
    const p = getPregnancyData();
    if (!allowsManualConception(s, 'char')) return false;
    s._conceptionBlockedUntilChar = null;
    s._birthBlockedUntilChar = null;
    const count = Math.max(1, Math.min(4, parseInt(fetusCount) || 1));
    if (secondParent !== undefined) {
        c.fatherName = String(secondParent).trim().slice(0, 80);
        c._secondParentManual = true;
    }
    c.cycleDayAtConception = c.cycleDay || 1;
    c.isPregnant = true;
    clearConceptionPool(c);
    c.lossRecovery = null;
    c.datingMode=s.pregnancyDatingMode;
    c.conceptionDate = conceptionDateISO;
    c._conceptionAnchored = true;
    c._userSetWeeksAt = Date.now();
    c.fetusCount = count;
    c.healthStatus = 'normal';
    c.complications = [];
    c._plannedComplications = [];
    c.fetusSex = (Array.isArray(fetusSex) && fetusSex.length === count)
        ? [...fetusSex]
        : Array.from({ length: count }, () => (roll(2) === 1 ? 'M' : 'F'));
    c.fetusSexRevealed = false;
    assignFetalGenomes(c);
    if (!c._secondParentManual && !c.fatherName) c.fatherName = carrierName('user');
    c.pregnancyWeeks = p.rpDate ? calculateWeeksFromDates(c.conceptionDate, p.rpDate, 0).weeks : 0;

    refreshSnap();
    saveSettingsDebounced();
    _syncUI();
    _updatePromptInjection();
    if (getSettings().showNotifications) {
        showNotification(`<i class="fa-solid fa-check"></i> ${carrierName('char')}: pregnancy at ${c.pregnancyWeeks} weeks`, 'success');
    }
    return c;
}

// Internal implementation note.
export function resetPartnerPregnancy() {
    const c = getPartnerData();
    if (c.isPregnant) createUndoCheckpoint('Reset character pregnancy');
    c.isPregnant = false;
    c.conceptionDate = null;
    c.pregnancyWeeks = 0;
    c.fetusCount = 1;
    c.fetusSex = [];
    c.fetusGenetics=[];
    c.fetusSexRevealed = false;
    c.complications = [];
    c._plannedComplications = [];
    c.healthStatus = 'normal';
    c._dynamic = {};
    c._userSetWeeksAt = Date.now();
    refreshSnap();
    saveSettingsDebounced();
    _syncUI();
    _updatePromptInjection();
}

// ═══════════════════════════════════════════
// Internal implementation note.
// ═══════════════════════════════════════════

// Internal implementation note.
export function daysSinceConception(carrier, root) {
    if (!carrier?.conceptionDate || !root?.rpDate) return 0;
    const ms = new Date(root.rpDate).getTime() - new Date(carrier.conceptionDate).getTime();
    return isNaN(ms) ? 0 : Math.max(0, Math.floor(ms / 86400000));
}

// Internal implementation note.
export function pregnancyIsKnown(carrier, s) {
    if (!carrier?.isPregnant) return false;
    if (s?.hiddenPregnancy === false) return true;
    if (carrier.pregnancyKnown || ['positive', 'faint'].includes(carrier.lastTestResult)) return true;
    return isObvious(carrier.pregnancyWeeks || 0, Math.max(1, Math.ceil(conceptionTerm(s, carrier === getPartnerData() ? 'char' : 'user',carrier) * ((s?.obviousAtWeek || 12) / 40))));
}

// Internal implementation note.
export function takePregnancyTest(who = 'user') {
    const s = getSettings();
    const p = getPregnancyData();
    const c = who === 'char' ? getPartnerData() : p;

    const days = daysSinceConception(c, p);
    const result = rollTest(!!c.isPregnant, days);

    c.lastTestResult = result;
    c.testTakenAt = p.rpDate || null;
    if (result !== 'negative') c.pregnancyKnown = true;

    if (s.showNotifications) {
        const nm = who === 'char' ? carrierName('char') + ': ' : '';
        if (result === 'positive') {
            showNotification(`<i class="fa-solid fa-vial-circle-check"></i> ${nm}positive test — two clear lines`, 'success');
        } else if (result === 'faint') {
            showNotification(`<i class="fa-solid fa-vial"></i> ${nm}faint second line — positive`, 'success');
        } else {
            showNotification(`<i class="fa-solid fa-vial"></i> ${nm}negative test${c.isPregnant ? ' — possibly too early' : ''}`, 'info');
        }
    }

    refreshSnap();
    saveSettingsDebounced();
    _syncUI();
    _updatePromptInjection();
    return result;
}

// Internal implementation note.
export function revealPregnancy(who = 'user') {
    const c = who === 'char' ? getPartnerData() : getPregnancyData();
    if (!c.isPregnant) return false;
    c.pregnancyKnown = true;
    c.lastTestResult = 'positive';
    refreshSnap();
    saveSettingsDebounced();
    _syncUI();
    _updatePromptInjection();
    return true;
}

// ═══════════════════════════════════════════
// Internal implementation note.
// ═══════════════════════════════════════════

// Internal implementation note.
export function getPostpartum(carrier, root) {
    // A real new pregnancy may coexist with past birth history, but should not
    // simultaneously show a current postpartum menstrual status.
    if (carrier?.isPregnant || carrier?.lossRecovery) return null;
    const pp = carrier?.postpartum;
    if (!pp?.startRpDate || !root?.rpDate) return null;
    const now = new Date(root.rpDate), birth = new Date(pp.startRpDate);
    if (!Number.isFinite(now.getTime()) || !Number.isFinite(birth.getTime())) return null;
    // RP calendar days, not elapsed 24-hour blocks (matches processDateTag).
    const calendarDay = d => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000;
    const days = calendarDay(now) - calendarDay(birth);
    if (days < 0) return null;
    const who=carrier===getPartnerData()?'char':'user';
    const suffix=who==='char'?'Char':'User';
    const s=getSettings();
    const mode=s['postpartumReturnMode'+suffix] || 'estimated';
    const feeding=pp.feeding || (pp.lactating===true?'breastfeeding':pp.lactating===false?'formula':'unknown');
    const defaultDays=feeding==='breastfeeding'?180:feeding==='mixed'?90:feeding==='formula'?45:null;
    const returnDays=mode==='manual'?null:mode==='custom'?Number(s['postpartumReturnDays'+suffix]):defaultDays;
    const st = postpartumState(days, pp.lactating===true ? true : pp.lactating===false ? false : null, returnDays);
    // A manual-only recovery remains paused however much RP time elapses.
    // Postpartum history is retained instead of disappearing after two RP years.
    const returned = !!pp.cycleResumed || st.cycleReturned;
    return { ...st, feeding, returnMode:mode, returnDays, cycleReturned:returned,
        fertilityMul:returned?1:st.fertilityMul, lactating:pp.lactating===true && st.lactating };
}

// Internal implementation note.
// Materialize an automatic return exactly once. A multi-day RP skip starts a
// new cycle at its scheduled return day, not at the old pre-pregnancy day.
export function reconcilePostpartumReturn(who = 'user', root = getPregnancyData()) {
    if (!['user','char'].includes(who)) return false;
    const c = who === 'char' ? getPartnerData() : root;
    const pp = c?.postpartum;
    if (!pp || pp.cycleResumed || c.isPregnant || c.lossRecovery) return false;
    const status = getPostpartum(c, root);
    if (!status?.cycleReturned || !Number.isFinite(status.returnDays) || status.returnDays < 1) return false;
    const birth = new Date(pp.startRpDate), now = new Date(root.rpDate);
    if (!Number.isFinite(birth.getTime()) || !Number.isFinite(now.getTime())) return false;
    const calendarDay = d => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000;
    const returnAt = calendarDay(birth) + status.returnDays;
    const elapsed = calendarDay(now) - returnAt;
    if (elapsed < 0) return false;
    pp.cycleResumed = true;
    pp.cycleReturnRpDate = new Date(returnAt * 86400000).toISOString();
    pp.cycleReturnSource = status.returnMode;
    c.cycleDay = advanceCycle(1, elapsed, cycleLength(getSettings(), who)).day;
    c._cycleShift = 0;
    c._dynamic = {};
    saveSettingsDebounced();
    if (getSettings().showNotifications)
        showNotification(`<i class="fa-solid fa-droplet"></i> ${carrierName(who)}: postpartum menstrual cycle resumed (Day ${c.cycleDay})`, 'info');
    return true;
}

export function setLactating(who, value) {
    const c = who === 'char' ? getPartnerData() : getPregnancyData();
    if (!c.postpartum) return false;
    c.postpartum.lactating = !!value;
    c.postpartum.feeding = value ? 'breastfeeding':'formula';
    saveSettingsDebounced();
    _syncUI();
    _updatePromptInjection();
    return true;
}

// ═══════════════════════════════════════════
// Internal implementation note.
// ═══════════════════════════════════════════

// Internal implementation note.
export function monthsTrying(p) {
    if (!p?._tryingSince || !p?.rpDate) return 0;
    const ms = new Date(p.rpDate).getTime() - new Date(p._tryingSince).getTime();
    return isNaN(ms) ? 0 : Math.max(0, Math.floor(ms / (30 * 86400000)));
}

// Internal implementation note.
export function setTrying(value) {
    const s = getSettings();
    const p = getPregnancyData();
    s.tryingToConceive = !!value;
    if (value && !p._tryingSince) p._tryingSince = p.rpDate || new Date().toISOString();
    if (!value) p._tryingSince = null;
    saveSettingsDebounced();
    _syncUI();
    _updatePromptInjection();
}

// Internal implementation note.
// Internal implementation note.
export function inheritedLooks(p) {
    try {
        const root = getPregnancyData();
        const other = p === root ? getPartnerData() : root;
        const expectedName = carrierName(p === root ? 'char' : 'user');
        const otherLooks = p?.fatherLooks || (p?.fatherName === expectedName ? other?.motherLooks : null);
        const res = inheritLooks(p?.motherLooks, otherLooks);
        const out = [];
        if (res.eyes) out.push(`${res.eyes} eyes`);
        if (res.hair) out.push(`${res.hair} hair`);
        return out;
    } catch (e) {
        return [];
    }
}

// Internal implementation note.
export function setParentLooks(which, looks) {
    const p = getPregnancyData();
    const key = which === 'father' ? 'fatherLooks' : 'motherLooks';
    p[key] = { eyes: looks?.eyes || '', hair: looks?.hair || '' };
    saveSettingsDebounced();
    _syncUI();
    return p[key];
}

// Keep already inherited colours; model details may add other established traits.
export function mergeBabyAppearance(inherited, proposed) {
    const base = Array.isArray(inherited) ? inherited : [];
    const details = Array.isArray(proposed) ? proposed.filter(x => typeof x === 'string').map(x => x.trim().slice(0, 160)).filter(Boolean) : [];
    const hair = base.some(x => /\u0432\u043e\u043b\u043e\u0441|hair/i.test(x));
    const eyes = base.some(x => /\u0433\u043b\u0430\u0437|eyes?/i.test(x));
    return [...new Set([...base, ...details.filter(x => !(hair && /\u0432\u043e\u043b\u043e\u0441|\u0440\u044b\u0436|\u0431\u043b\u043e\u043d|\u0431\u0440\u044e\u043d\u0435\u0442|hair|redhead|blond|brunet/i.test(x)) && !(eyes && /\u0433\u043b\u0430\u0437|eyes?/i.test(x)))])].slice(0, 8);
}

// Explicit test undo, deliberately separate from removing a child from tracking.
export function undoManualDelivery() {
    const p=getPregnancyData();
    if(!p._manualDeliveryBackup)return false;
    const previous=structuredClone(p._manualDeliveryBackup);
    const preservedHistory=p._history;
    Object.keys(p).forEach(k=>delete p[k]);
    Object.assign(p,previous);
    if(preservedHistory)p._history=preservedHistory;
    delete p._manualDeliveryBackup;
    syncBabyLegacyFields(p);refreshSnap();saveSettingsDebounced();
    _syncUI();_updatePromptInjection();_renderInfoblock();
    return true;
}
export function clearPostpartum(who='user') {
    const c=who==='char'?getPartnerData():getPregnancyData();
    if(!c.postpartum)return false;
    c.postpartum=null;
    c._dynamic={};
    refreshSnap();saveSettingsDebounced();_syncUI();_updatePromptInjection();_renderInfoblock();
    return true;
}
export function setPostpartumFeeding(who, mode) {
    if(!['unknown','breastfeeding','mixed','formula'].includes(mode))return false;
    const c=who==='char'?getPartnerData():getPregnancyData();
    if(!c.postpartum)return false;
    c.postpartum.feeding=mode;
    c.postpartum.lactating=mode==='unknown'?null:(mode==='breastfeeding'||mode==='mixed');
    refreshSnap();saveSettingsDebounced();_syncUI();_updatePromptInjection();_renderInfoblock();
    return true;
}
export function resumePostpartumCycle(who='user', source='manual') {
    if (!['user','char'].includes(who)) return false;
    const root=getPregnancyData(), c=who==='char'?getPartnerData():root;
    if(!c.postpartum || c.postpartum.cycleResumed || c.isPregnant) return false;
    c.postpartum.cycleResumed=true;
    c.postpartum.cycleReturnRpDate=root.rpDate || null;
    c.postpartum.cycleReturnSource=source==='story'?'story':'manual';
    c.cycleDay=1;
    c._cycleShift=0;
    c._dynamic={};
    saveSettingsDebounced();
    // Scan-time story events must preserve the pre-turn rollback snapshot.
    if (source !== 'story') {
        refreshSnap();_syncUI();_updatePromptInjection();_renderInfoblock();
    }
    return true;
}
