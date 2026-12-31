# Reproductive System — expanded, per-chat, story-aware edition (v3.24.10)

An independently modified SillyTavern extension based on [Pregnancy and Menstruation by delidgi](https://github.com/delidgi/Pregnancy-and-menstruation). Original author and copyright notices remain preserved; see `LICENSE` (AGPL-3.0). This modification was developed in November 2026 and is not an official release by the original developer.

## v3.24.10 — ten-record rolling AI prompt window per carrier

- The AI's private conception receipt includes at most the ten newest detailed saved-check records for each carrier independently.
- When a carrier has more than ten records, the prompt states how many older completed records are omitted and confirms they remain saved, remain part of duplicate protection/UI history, and are not pending.
- The full per-chat conception ledger, UI history/counters, duplicate-protection data, and cycle probability pool are not truncated or deleted. Only the prompt's rendered detail is limited.
- User and partner histories are capped independently, so one carrier cannot consume the other carrier's ten-record allowance.
- Adds boundary tests for 1, 10, 11, 12, and 13 checks, independent carrier windows, and preservation of the original arrays.

Regression tests: `node --experimental-default-type=module --test tests/*.test.mjs`. This prompt-size-only change does not modify cycle, fertility, contraception, pregnancy, scanner, notification, or per-chat storage behavior.

---

## v3.24.9 — per-ejaculation checks (not per encounter)

- Removes the incorrect requirement for a separate sexual round, rest, break, or new encounter before another conception check. The unit is each distinct completed internal ejaculation. Multiple ejaculations in the same encounter, assistant reply, and RP day each receive an individual marker and check.
- Each marker is matched to its own adjacent prose segment. One ejaculation's prose segment cannot be reused to validate an additional marker in the same reply; an aftermath-only segment does not create another check.
- The AI prompt explicitly says ten distinct completed ejaculations require ten markers and ten checks, including separately described semen pulses/releases.
- The saved per-carrier receipt, UI check ledger, blue accepted-check notification, and existing per-cycle probability formula are preserved.
- Adds regression cases for three distinct ejaculations in one reply, duplicate aftermath markers, and a new ejaculation without a rest/new-round phrase.

Regression tests: `node --experimental-default-type=module --test tests/*.test.mjs`. This release is automatically tested; a live SillyTavern model run still needs verification in the user's installation.

## v3.24.8 — legacy-ledger validation boundary correction (superseded by v3.24.9)

- Legacy/unverified conception records remain visible in the UI and authoritative AI receipt as completed historical checks.
- The exact user screenshot wording (“a thick, hot rope of cum … coating her womb”) passes the fresh-deposition validator.
- v3.24.9 removes the prior same-encounter/new-round restriction introduced in this release.

## v3.24.7 — conception-check ledger, UI, and notification integration

- The saved per-carrier conception-check ledger is refreshed into the extension-owned **IN-CHAT SYSTEM prompt** during SillyTavern's generation-interceptor stage, before prompt construction. The AI receives completed records, outcomes, cycle days, exposure/pool information, and an explicit zero-pending-check statement on every generation.
- Previous processed conception markers in prompt history are replaced with private completion receipts, so the model can see that the earlier ejaculation was already processed rather than treating a stripped marker as an unchecked event.
- The UI counter now reports saved check calls and shows an expandable per-carrier history with RP time, cycle day, exposure chance, cycle-pool chance, roll, and outcome. It does not infer physical encounters from chat-message positions.
- Each accepted check is saved before the counter is incremented. An accepted non-pregnancy check triggers the existing blue informational notification; a successful conception keeps the existing success notification. Duplicate/rejected markers do not increment the counter or issue a second check notification.
- Third-person natural prose is supported, including the documented “come … painting her insides” wording. Additional negative tests cover hypothetical/future statements, clinical samples, residual semen, and non-vaginal/location descriptions.
- A later RP timestamp alone is not evidence of a new exposure. A genuinely new completed ejaculation is a new check even during the same encounter/round/day; each accepted marker is mapped to its own adjacent prose segment and reprocessing the same marker for the same message/event ordinal is idempotent.
- The established per-cycle pooled conception formula, luteal/ovulation modifiers, contraception calculations, menstrual progression, and automatic pregnancy behavior are unchanged.

Regression tests: `node --experimental-default-type=module --test tests/*.test.mjs`. All automated unit/integration tests and JavaScript syntax checks are run before packaging. SillyTavern prompt injection follows the documented `generate_interceptor` → prompt-build → `IN_CHAT` injection order; actual behavior with the user's selected model still requires a live prompt-itemization check.

---

## v3.24.6 — AI-visible conception check history

- The saved per-carrier conception-check ledger is included in the extension-owned **IN-CHAT SYSTEM prompt** on every generation.
- The receipt lists completed checks, RP time, carrier, cycle day, outcome, exposure chance, and current cycle-pool state. It explicitly states that all listed checks are already completed, pending checks are zero, and the aggregate UI counter counts check-function calls rather than physical ejaculations.
- Previously processed markers in prompt history are replaced with plain-language completion receipts. The AI can see proof beside the earlier message as well as the authoritative current ledger.
- The existing probability formula and saved pregnancy/cycle state are unchanged.

Regression tests: `node --experimental-default-type=module --test tests/*.test.mjs`. SillyTavern prompt delivery is checked against the documented generation-interceptor and extension-prompt lifecycle; a live model response still requires verification in the user's own setup.

---

## v3.24.0 — Universal fantasy rules (per chat)

The v3.23.0 Pregnancy Planning Mode remains intact. This release adds optional **world-specific** reproductive compatibility and one **custom fantasy contraceptive** for each tracked carrier, alongside existing modern/historical methods. No species, herb, potion or spell has a predefined biological effect. Old chats default to unrestricted conception with no active fantasy method.

**Universal fantasy world controls:** Choose Unrestricted (unchanged), Limited (0–100% of existing fertility chance), Requires magic (only when the user confirms the condition is met), Naturally incompatible (blocks automatic conception), or Plot-only (manual pregnancy). These apply to the current pairing in this chat, never globally. Descriptive fields record established conception and offspring/development lore; adult height and species labels do not imply newborn size, complications, or fertility. Existing pregnancies remain untouched. Manual pregnancy still obeys the independent Temporary Lock.

**Fantasy contraception:** Enter a world-specific method name, category (herbal/alchemical/enchanted object/spell/ritual/custom), and **fictional effectiveness 0–100%**. Choose one encounter, RP hours/days/weeks, until removed/dispelled, until a confirmed story event, or indefinite until ended. Timed methods require an actual roleplay timestamp; they become ineffective on expiry without using real-world clock time. The current method is combined as another protection check in the original **per-cycle pooled conception calculation**, not a replacement pregnancy calculation. Non-fantasy contraception and its backup methods still work.

**Manual and automatic events:** Configure and activate/stop methods using the controls. Automatic tracking only accepts an explicit named, completed action plus a hidden `FANTASY_CONTRACEPTION` event marker; discussion, purchasing, speculation, memories and tags without matching narrative do not activate protection. Manual changes override earlier RP events; replay across edited/deleted/swiped messages reconstructs later activation state. One-encounter markers apply only to the qualifying message. Explicit removal/dispel/ending deactivates ongoing methods. Conditional ending requires confirmation rather than being guessed.

**Safety and compatibility:** All settings are saved in the current chat's native metadata and separate for Me/Bot where relevant. No old chats are retroactively scanned for fantasy protection events on installation. Species lore is user-authored, not inferred from names. This is fantasy RP gameplay logic, not real-life contraception advice.

Regression tests: `node --experimental-default-type=module --test tests/*.test.mjs`. The GitHub workflow performs JS syntax and regression checks. **SillyTavern browser testing is still required** before treating this as a fully validated release.

---

## v3.23.0 — Pregnancy Planning Mode (per chat and carrier)

Open **Reproductive System → Pregnancy planning — per chat (OOC)**. Controls are separate for **Me** and **Bot**, and appear only for currently tracked carriers. No changes are made to existing chat settings on installation; existing chats default to **Natural** until explicitly changed.

- **Natural:** the existing per-cycle pooled conception calculation runs unchanged.
- **Reduced:** choose a relative conception chance from 1–100% (default **25% of the original chance**, not 25 percentage points or an independent pregnancy roll). The factor is applied to each encounter's fertility-adjusted exposure **before** the established cycle pool and contraception calculation. It works independently for each carrier.
- **Plot-controlled:** disables automatic conception checks, automatic pregnancy-week recognition and AI pregnancy-state tags. Pregnancy may still be explicitly started through **Manual pregnancy / baby**.
- **Temporary lock:** prevents *all new pregnancies*, including manual starts, until the player selects another mode. Existing pregnancy and babies remain untouched. This is an out-of-character story control, **not** an implied magical contraceptive, medical infertility, or a limitation on narrative intimacy.

The mode and reduction percentage are saved **per chat**. Changing them clears only that carrier's pending conception pool, never their menstrual cycle, RP time, pregnancy, fetus details, existing conception date, hidden knowledge, or the other carrier's state. A per-chat historical scan cutoff prevents earlier intimate scenes from being reinterpreted as new conceptions after re-enabling automatic conception. The model prompt receives a short private story rule and is told not to create pregnancy outcomes or technical tags while automatic conception is disabled. Already established pregnancies still advance normally.

**For an early-RP cat demi-human × giant couple:** set **Me → Temporary lock** now. When you're ready for a hybrid pregnancy, select **Plot-controlled** and use **Manual pregnancy / baby**, or select **Natural** / **Reduced** to resume automatic conception. This does not automatically change genetics, species compatibility, or fetal size.

**Scope:** this release implements pregnancy-planning controls only. Fantasy herbal remedies, magical potions, charms, and spells remain a separately planned contraception feature; no real-world contraceptive effectiveness is claimed.

Regression checks:
```sh
node --experimental-default-type=module --test tests/pregnancy-planning.test.mjs
```
Tests cover Me/Bot independence, all automatic start routes, manual approval and lock, reduced probability through the same conception pool, preserved pregnancy dating, and historical rescan protections. Browser testing inside SillyTavern is still required.

---

## What's new

- **16 primary contraception choices:** None; external condom; birth control pill; IUD; implant; injection; patch; ring; internal condom; diaphragm; cervical cap; spermicide; withdrawal; fertility awareness/rhythm; historical membrane condom; historical sponge/barrier.
- **Optional second barrier/behavioral method** for each carrier in each chat (for example pill + condom, IUD + condom, implant + condom). The extension forbids the internal + external condom combination. It never adds the effectiveness percentages together.
- **Pill use details:** regular use, one missed active *combined* pill, or two or more missed active pills. The latter flags pill protection as unreliable for the gameplay calculation; a backup method still works. Restoring adherence requires a confirmed RP event or manually changing the control. Only combined pills are represented by these particular rules; progestin-only pills follow different instructions.
- **Implant state and expiry:** active / not inserted / removed / manually expired. Optional "Replace by (RP)" date; the extension compares against the current *roleplay* date, not your phone clock. When a new implant is inserted through a completed RP scene that has an RP_DATE tag, it calculates a default replacement date five years later. You can manually change that date for your fictional world, brand, or historical time period. Without RP time, the calendar cannot auto-expire anything.
- **Automatically respond to explicit scene actions:** new IUD/implant placement, device removal, starting/stopping a method, adding a second method, missed active pills, returning to adherence, and implant expiry can change tracker settings automatically. The AI is asked to emit hidden, structured confirmation markers only when the event has actually happened. A conservative English phrase detector also recognizes completed actions for ongoing methods and encounter-only methods; it does **not** guarantee detection of every phrasing or every LLM's output. If needed, change the dropdown manually.
- **Glowing contraception notifications:** completed RP changes now use the same top-of-screen glowing notification style as pregnancy and menstrual events. Includes starting/stopping methods, missed pills, adding/removing backup methods, implant expiry, and encounter-only barrier use. Manual contraception selection and status changes also show confirmation. Notices respect the global Notifications toggle, do not appear for old events when switching chats, and are deduplicated when SillyTavern processes a message more than once.
- **Reversible scene changes:** the extension replays method changes from the chat transcript so edited, swiped, and deleted RP events do not leave an outdated contraception setting. User-selected manual settings override older events, but newly narrated events can still change the method. Older RP messages are not retroactively interpreted when this version is first installed.
- **Per-chat story settings:** primary and secondary contraception for both user and character; pregnancy length (1–999 weeks); pregnancy carrier; Track Me/Bot/Both; hidden pregnancy; menstruation enabled; universe; Omegaverse designations; baby-tracking duration; cycle realism; trying for a baby; twins/triplets probabilities; configured visibility threshold; and conception/birth lockout flags. Generic appearance, language and notifications stay global.
- **Fantasy pregnancy compatibility:** removes 42-week limits in manual pregnancy tools and pregnancy text recognition. For non-40-week pregnancies, developer milestones and bump visibility scale with configured duration, rather than assuming human weeks. The gestational biology is a fictional approximation; a 4-week vampire pregnancy is not medically realistic human development.

## v3.20: Complete biology, mixed-species inheritance, and Omegaverse cycle update (November 2026)

This is a **single integrated update** covering all ten agreed requirements, not a replacement or removal of the working v3.17–v3.19 contraception system. Please back up chats, extension settings, and the previously working extension before updating. Install/update from a **GitHub repository URL in SillyTavern Extensions**; do not install a duplicate extension with the same manifest.

### Independent Me / Bot biology and Omegaverse

- Each tracked character has separately configurable **biological sex (informational), pregnancy capability, ovulatory cycle, and menstrual bleeding**. Biological sex and Alpha/Beta/Omega designation are independent; no designation automatically decides who can carry or bleed. Existing chats use their former carrier/menstruation defaults until changed. The existing per-chat *Menstruation enabled* checkbox is a master off switch; the per-character **Menstruates** checkboxes choose the individuals when the master is on.
- Per-character **heat/rut schedules**, with *linked to fertile window*, *independent from the menstrual/ovulation cycle*, or *off*. Independently configured cycles use a story-date anchor, frequency (1–365 days), duration, and a selectable simulated fertility effect (*none, boost, or conception only during heat*). Female Omegas can menstruate **and** have heat, or have only heat, as desired; male Omegas and female Alphas are equally configurable. These are fictional roleplay rules, not medicine.
- Me-only, Bot-only and Both tracking hides controls for untracked characters. The legacy **Pregnancy carriers** selector also sets the two independent carry flags; changing an individual carry checkbox updates the legacy selection to match. Appearance settings remain global.
- **Short fantasy cycles:** ovulation and fertile-window calculations avoid a nonsensical fertile window placed inside simulated menstrual bleeding. Cycle notification checks account for RP dates skipping over one or multiple phase boundaries, with notices deduplicated within a time jump. A cycle of 7–365 days and bleeding of 0–30 days remain available (bleeding is capped by cycle length). 
- **Safer story-aware contraception ownership:** hidden event markers identify the exact recipient, and ambiguous natural-language descriptions no longer silently assign an implant, IUD or injection to the wrong person. An appointment scheduled for later is not a completed procedure. All previously supported methods, combinations, renewals, glowing notifications and message-removal rollback remain.

### Pregnancy dates, storage and baby development

- **Pregnancy dating convention** is selectable per chat: legacy weeks *since conception* or conventional **gestational weeks** (approximately two weeks ahead). New pregnancies capture their chosen convention; already-saved pregnancies without a convention retain conception-based dating, without shifting conception dates. The UI displays weeks using that pregnancy's stored convention, while due dates and actual duration use weeks since conception internally. For very short fantasy pregnancies, conception dating is the natural option.
- v3.19's native **per-chat pregnancy, baby and menstrual records** and snapshot rollback remain. Imported chats keep pregnancy state only if the import preserves chat metadata (or a matching legacy ID is available for migration). Duplication creates independent copies; manual pregnancy is suitable for testing per-chat state, while only message-triggered events can test event rollback.
- A baby's **chronological age** remains the time since birth; **developmental age** can use a per-child rate (0.25×–10×, falling back to the per-chat default). The *Baby tracking until* setting can use chronological or developmental age. Milestones and simulated care adjust using the same per-child rate. When children graduate from baby tracking, their names, species, inherited traits, birth dates and developmental rates stay saved in the graduated child record.

### Universal fictional baby inheritance and sex controls

- **No species whitelist or presets.** Parent A (Me) and Parent B (Bot) can be Human, Orc, Elf, Angel, Devil, Mermaid, Siren, a custom original species, or any other name. If both species are known and differ, the child's default is a named hybrid; if a species is missing, it stays unknown instead of defaulting to Human.
- Enter **parent profile traits** per chat: species, hair, eyes, skin/undertone, face, height in centimeters, physical/supernatural traits and abilities. You may paste **explicitly labeled** details and import them with the *Extract labeled fields* button. The extension does **not** reliably infer species or appearance from unlabeled card prose; check and edit the profile yourself.
- When pregnancy starts, each fetus receives its own generated, permanently stored **fictional inheritance**. Siblings, twins and triplets can inherit different combinations. The outcome carries forward into the baby record at birth. This is a simplified random roleplay generator, **not real genetics**; it deliberately does not invent traits missing from both parents. Overrides let you select a different species, hybrid name, appearance, or abilities without rerolling established facts.
- Baby sex remains an independent **M/F random roll** by default. Manual pregnancy can choose all boys, all girls, or enter **one sex per fetus** (`M,F,?` for example). Saved pregnancies allow further per-fetus overrides; existing babies have individual sex and genetics editors. `?` means unknown; it is not silently treated as male. AI story-reveal handling and manual overrides are distinct from physical inheritance.

### Suggested live tests before replacing a working setup

1. Open two temporary chats: set Me to female Omega with independent heat plus menstruation; set Bot to male Omega without bleeding. Check that heat dates and biology remain independent when switching chats.
2. Use a 7-day cycle with 5 bleeding days and a 35-day cycle with 7 bleeding days; check phase labels and story-date jumps. Cycle predictions are gameplay estimates.
3. Set both parent profiles to **Orc** and **Elf**; use *Manual pregnancy* to make twins (`M,F`), deliver manually, and inspect/edit the two babies. Verify species/traits persist after reopening, duplication, and graduation.
4. Select gestational dating for a **new** human pregnancy and check the displayed weeks and due date. Reopen an existing legacy pregnancy and verify it has not shifted.
5. Repeat the previously successful implant/IUD/pill/injection tests, including color-coded notifications and deleting or regenerating a triggering RP message. Confirm the correct recipient is updated.

**Important limitations:** No full SillyTavern browser/device integration test has been completed in this package. Custom ancestry is fiction-first and depends on accurate parent profiles. Physical contraception effectiveness, reproductive hormone patterns and age-related milestones are simplified roleplay mechanics, not clinical advice. Only the `M`/`F`/`?` sex values are modeled, and a completed AI-generated contraceptive event may need a manual correction if a model fails to emit an explicit tag.

## v3.19: Per-chat pregnancy record persistence and migration (November 2026)

- **Pregnancy, baby and menstrual history are saved in native per-chat metadata** (`reproductiveSystem_pregnancyData_v1`), matching the independently stored contraception system. The old global `chatPregnancyData` collection is now read-only migration input.
- **Existing records are copied, not removed:** when a chat is first opened, the extension searches its legacy chat identifiers, deep-copies any matching pregnancy and baby data, and saves the independent copy in that chat's metadata. Do not delete old settings until your migrated chats have been inspected.
- **Chat duplication and imports** copy the pregnancy record as chat-local metadata, rather than sharing a mutable global record based on a chat ID. Later changes in each chat can diverge. An imported legacy chat with no metadata will only recover a record when it matches a legacy identifier.
- **Message rollback stays snapshot-based** and is intentionally distinct from contraception's event ledger. It handles AI-generated pregnancy/conception/birth events; manual pregnancy and baby changes are preserved as user overrides whenever possible. An unrelated deleted message should not erase a deliberately configured pregnancy.
- All existing pregnancy, baby, cycle, and contraception interfaces remain. The normal global settings save is still used for global presentation controls. Pregnancy state now also triggers a per-chat metadata save at normal mutation save points.

### How to test without waiting for conception

1. Back up your chat files and extension settings. Update this extension via the same GitHub repository.
2. Open an **existing** test chat, set a pregnancy manually, and note the weeks and fetus count. Switch to a second chat and confirm it is independent.
3. Return to the first chat and reload SillyTavern. Its pregnancy should still be there.
4. **Duplicate** that test chat. Both copies may initially contain the same pregnancy (that's how duplication works), but editing the pregnancy weeks or baby name in one must not alter the other.
5. Export and import a copy of the test chat. Check that pregnancy data survived; note that imported chat formats which discard SillyTavern chat metadata cannot preserve the metadata-backed state.
6. In a separate temporary chat, trigger a pregnancy through a reproducible RP event or explicit conception/pregnancy tag, then delete or regenerate that triggering message. The resulting RP-driven pregnancy should reverse. Manual pregnancies are *not* a valid substitute for testing message-event rollback.

**Compatibility:** Installing the previous version after v3.19 will not reflect new pregnancy changes saved only in metadata. Keep backups. No existing global data is deleted. This version has passed local automated tests but still requires a live SillyTavern check, especially for chats imported from another device.

## v3.18: Cycle, fantasy biology and historical care update (November 2026)

The following features **extend v3.17**; all existing contraception IDs, pregnancies, babies, and the message-event rollback system remain in place.

- **Separate cycle lengths for Me and Bot, per chat.** Each carrier can have a custom 7–365-day cycle (default 28). Ovulation/estimated fertile days, conception modifiers, phase names, Omegaverse heat/rut labels, day advancement, manual day controls and prompts use the configured length. These calendar estimates are fictional and do not predict real fertility.
- **Separate menstrual bleeding durations for Me and Bot, per chat.** Choose 0–30 days (default 5; internally capped at cycle length). Flow simulation and hygiene reminders use the selected duration. Menstruation enabled/disabled remains a separate per-chat setting.
- **Historical menstrual supplies.** Alongside pads, tampons and cups, the Me/Bot controls now include *reusable menstrual cloth*, *sanitary belt with cloth* (appropriate to later historical periods), *menstrual sponge*, and *None*. They work with the existing simulated hygiene-duration / change reminder system. Availability and hygiene practices varied by era; these are RP options, not safety recommendations.
- **Contraception-aware cycle descriptions.** Active hormonal implants, injections, pills, patches and rings display ovulation as possibly suppressed rather than certain. Bleeding patterns may change; IUD effects depend on type. Pregnancy calculations still use the legacy simplified effectiveness roll, not clinical probabilities.
- **Separate gestation for both carriers.** Me and Bot each have their own 1–999-week pregnancy length. Due-date display, safe birth triggers, pregnancy progress, visibility, complication timing and notifications use the selected term. Fantasy pregnancies receive proportional 25%, 50%, 75% progress notifications instead of inappropriate human-week milestones.
- **Renewal dates for injection / patch / ring.** Completed RP start events with an `RP_DATE` tag can calculate a simplified due date (injection 91 days, patch 7 days, vaginal ring 21 days). Edit either carrier's due date manually. The extension marks protection inactive **after** the due date in *story time* and provides a one-time warning as time advances. For missing RP dates, it does not invent a date; reapplication/renewal requires a confirmed event or manual correction. Implant replacement still supports its own existing date control.
- **Pill adherence remains event-based.** Explicitly missed combined pills affect the tracker. Merely advancing RP time without an established dosing history does **not** silently invent missed doses; a last-confirmed date can indicate that adherence hasn't been established recently.
- **Custom baby developmental speed.** A per-chat multiplier of 0.25×–10× (default 1×) scales developmental milestones, growth-stage labels and modeled care needs, while *chronological age and birth timestamps remain unchanged*. It does not automatically rewrite already-recorded achievements. This is fictional worldbuilding, not pediatric guidance.
- **Conception counters are now per chat.** Check and conception totals shown in the settings represent the current chat's data and participate in the extension's existing state snapshots. Legacy global totals are left untouched for compatibility, but no longer drive the counter display. Existing historical per-chat counts cannot be retroactively reconstructed from old global totals.
- **Baby tracking until: Never** continues to work as a true manual-only option (`0`), rather than accidentally falling back to two years.

### First-time tests for v3.18

1. In two temporary chats, set different Me/character cycle lengths (for example 35 and 21 days), advance RP time, switch away and back, and check that the days and phases persist independently.
2. Set Me pregnancy to 4 weeks and Bot pregnancy to 52 weeks; verify the due dates and progress display are different.
3. Select reusable cloth for a historical scene, then switch to another chat and verify its sanitary kit is unchanged.
4. Try a confirmed contraceptive shot or vaginal ring insertion with an RP_DATE tag, then advance RP time past the configured next renewal and check the status and warning.
5. Preserve the v3.17 checks: implant/IUD/pill/shot RP starts, deletion rollback, second methods and glowing notifications.

**Compatibility caution:** This release passed JavaScript syntax checks and isolated simulation tests, but has **not** been executed in the user's own SillyTavern installation. Back up your current working extension and chat data, and test with a temporary chat before promoting to your public GitHub repository.

## Roleplay event detection

If the AI narrates a **completed** gynecologist visit that installs an IUD for `{{user}}`, it should append (invisibly in chat):

```html
<!-- [CONTRACEPTION_EVENT:{"who":"user","action":"start","method":"iud"}] -->
```

To remove the same IUD:

```html
<!-- [CONTRACEPTION_EVENT:{"who":"user","action":"stop","method":"iud"}] -->
```

Allowed `who` values: `user`, `char`.

| Action | Meaning |
|---|---|
| `start` with method | Completed method start/insertion, replaces primary method |
| `use` with method | Single-encounter barrier/behavioral protection for the current message only |
| `stop` with method | Completed stop/removal (no change if that method isn't selected) |
| `add` with method | Add optional second barrier/behavioral method |
| `remove_backup` | Remove selected second method |
| `miss_one` | Confirmed one missed active combined pill |
| `miss_multiple` | Confirmed two or more missed active combined pills |
| `resume_pills` | Confirmed normal adherence resumed |
| `expire_implant` | Explicitly expired implant |

For implant insertion, `"method":"implant"` can also include `"expires":"2031-11-04"` to specify an exact story replacement date. Otherwise, if the same message contains a valid `RP_DATE`, a five-year gameplay default is used. Natural-language fallback is deliberately limited and cannot identify every subject or procedure reliably.

**No automatic change** for an appointment tomorrow, an IUD merely discussed, a character thinking about getting an implant, a flashback, or an OOC test. An event's actual completed result should be present in the current scene. If the model invents or omits a marker, verify the UI and correct it manually.


## Story-aware detection for all contraception methods

Every primary method supports `start` and `stop` via explicit hidden event markers. The ongoing methods (IUD, implant, pill, shot, patch and vaginal ring) also have conservative English-language detection for clear completed actions, such as a shot being administered or a ring actually inserted. Missed combined-pill actions can also be detected from explicit scenes. Detection is not guaranteed in every language or model output.

**One-time methods:** external/internal condoms, withdrawal, diaphragm, cervical cap, spermicide, fertility awareness, historical condoms and sponges can use `action=use`, which applies for **that message's conception check only** and never changes the persistent dropdown. For example:

```html
<!-- [CONTRACEPTION_EVENT:{"who":"user","action":"use","method":"internal_condom"}] -->
```

The event is only counted when a conception check occurs in the same message. If the encounter continues across several messages, the AI should repeat the scene-use marker in the check message, or you can select the method manually. `start` and `add` remain available for persistent selection (e.g. routinely relying on condoms as backup). Discarded/swiped messages no longer influence persistent changes; a one-time use is never saved as a permanent method. Neither the prompt nor the fallback can guarantee correct understanding of ambiguous roleplay narration; verify tracker changes after important events.

## v3.21 — integrated consistency release

- Independent heat/rut timing uses a dedicated story-date anchor and recurring day counter. It no longer borrows the menstrual cycle day. The first available RP date initializes a blank anchor; before any RP date it displays an unanchored/waiting state. Heat-only conception restrictions apply in Omegaverse, never in Normal mode.
- Pregnancy capability, menstruation, ovulation and heat/rut remain independently configurable for Me and Bot. The old global "menstruation enabled" checkbox is hidden; saved legacy values remain compatible until an explicit per-character choice is made.
- Parent profiles read known traits from the active SillyTavern persona description and current character card. Stored manual profile values win. Extraction is conservative: ambiguous/unlabeled facts remain unknown; no AI/API request is needed. Parent A and B remain available under Track: Me.
- In-progress fetal records can fill missing information after parental traits become available. Known traits and born baby records are **not** regenerated. Automatic and manual births share the same baby genome model.
- The secondary biological parent is recorded from explicit RP evidence/tags or manual entry. The extension does not assume that the current chatbot is necessarily the biological parent.
- Birth dialogs include a labeled baby-name field and readable light-theme typography. The independent baby editor hides when no active baby exists. Birth info and each child's saved sex/species/appearance remain independent.
- Postpartum recovery no longer assumes breastfeeding at birth. When feeding is unknown, menstrual return remains unconfirmed until explicitly established. Per-carrier feeding, estimated/custom/manual cycle-return controls are available; historical pregnancy records are retained.
- Removing a child from active tracking deliberately retains genuine postpartum recovery. **Undo manual delivery** restores the full pre-birth snapshot (including pregnancy and cycle state), even after child tracking was cleared. Explicitly clearing postpartum is a separate action.
- Both pregnancy-length controls use 1–999 week numeric fields and appear only for relevant tracked pregnancy-capable characters. Normal-cycle and postpartum UI no longer present stale cycle days as currently active.

**Compatibility:** Chat options and pregnancy/baby data retain their existing v3.20 metadata keys. This upgrade does not intentionally delete legacy saves. Back up important chats before updating. Contraception scene detection and missed-dose handling remain simplified narrative simulations, not validated real-world risk calculations.

**Limitations:** Free-form appearance parsing cannot guarantee recognition of every persona/card style; edit a missing field manually if needed. New pregnancy dating options do not rewrite existing conception dates. Automatic paternity requires explicit story evidence. A real SillyTavern installation should still be monitored for errors after upgrading, though routine manual test suites are not required.

## Install from GitHub (recommended)

You can install this extension **directly from its GitHub repository URL**. You do not need to download, extract, or copy a ZIP file to install it.

1. Open **SillyTavern** and select **Extensions**.
2. Choose **Install Extension**.
3. Paste the GitHub URL for **this modified extension**
4. Choose a branch if necessary and select whether to install for **the current user** or **all users**.
5. Click **Install**. SillyTavern downloads and loads the extension automatically.
6. Refresh SillyTavern if needed. Open **Extensions** to check that the Reproductive System settings appear.

**First-time test:** Open a temporary RP chat with Notifications enabled, perform a clearly completed contraceptive event (such as an IUD insertion or vaginal ring insertion), and verify that the corresponding dropdown changes **and a glowing confirmation appears**. Test a second chat to confirm that its contraception and pregnancy settings stay independent. Event detection depends on the AI's output and is not guaranteed for every phrasing.

### Updating an existing installation

- If this extension was already installed **from this same GitHub repository**, use the update control under **Extensions → Manage Extensions** when an update is available, then refresh SillyTavern.
- If you are switching from the **original extension or a different repository**, back up your chats/settings and remove the old copy through SillyTavern's extension management before installing this one. **Do not run two copies of the Reproductive System extension at the same time.** Updating an existing clone does not automatically change its repository to a different fork.
- You do not need to manually replace extension folders for ordinary GitHub-based installations and updates.

### For the GitHub repository owner

Place the extension **files at the root of the GitHub repository**: `manifest.json`, `index.js`, `style.css`, `README.md`, and the other JavaScript files must be visible at the top level. If distributing the files from the development ZIP, upload the **contents** of its `Reproductive-system-main` folder, not the folder itself and not the ZIP file. SillyTavern's Git URL installer expects to find `manifest.json` in the installed repository's root.

The roleplay event timeline initializes at the current end of each pre-existing chat, avoiding reinterpretation of old scenes on first install. If a roleplay date is missing, set an implant replacement date manually.

## Data boundaries

- Native SillyTavern `chatMetadata` persists independent contraception and options for every chat; no filename/ID-based shared contraception map.
- Metadata keys: `reproductiveSystem_contraception_v2`, `reproductiveSystem_chatOptions_v1`, `reproductiveSystem_contraceptionDetails_v1`, `reproductiveSystem_contraceptionTimeline_v1`.
- Pregnancy / baby / menstrual data now use `reproductiveSystem_pregnancyData_v1` in per-chat metadata. Old global pregnancy records remain as read-only migration backups; no old keys are deleted.
- Display/notification/UI preferences remain global.

## Gameplay / medical limitations

This is a **fictional RP simulation**, not a validated contraceptive model. The original extension uses contraception effectiveness percentages as event-level dice rolls even though real typical-use failure rates are usually expressed over **one year**. This update improves the implementation of combinations but does *not* convert those estimates into clinically accurate per-encounter pregnancy odds.

Different pill formulations have different missed-dose instructions; this simplified model uses rules for *combined* oral contraceptives only. A complete pill calendar and actual medication intake history are **not** simulated. Implant expiry is based on narrative RP time and a default contemporary Nexplanon-style five-year schedule; other implants and eras may differ. The AI may miss a scene event, so always verify the displayed status. No second hormonal method is supported in the optional second-method dropdown.

Relevant background: [CDC U.S. Selected Practice Recommendations](https://www.cdc.gov/mmwr/volumes/73/rr/rr7303a1.htm) and [FDA Nexplanon 2026 labeling](https://www.accessdata.fda.gov/drugsatfda_docs/label/2026/021529s027lbl.pdf).

## License

Derived from the original project by delidgi. Distributed under **GNU Affero General Public License v3.0 (AGPL-3.0)**, with the original license and attribution retained. Modifications: expanded contraception methods, independent chat settings, AI/scene event processing, configurable reproductive cycles, fantasy gestation and baby development, historical hygiene options, and updated instructions (November 2026).

## v3.21.4 — Menstrual hygiene from RP or manual controls

- Completed changes of pads, tampons, menstrual cups, reusable cloth, sanitary belts and menstrual sponges update the tracked character's hygiene item and last-change time in RP time. Removing protection without replacement can select None.
- Clear completed narrative actions are recognized automatically; an optional hidden HYGIENE_EVENT marker can clarify the actor but cannot create an event without corresponding action in the narration. Plans, denials and unrelated objects do not count.
- Existing quick-bar hygiene controls remain. Me and Bot now also have individual hygiene product selectors and **Changed** buttons in their biology settings.
- Auto-updates apply only to a character actively menstruating. Regeneration, edits to the latest reply, and message deletion use the existing per-chat reproductive snapshots. Manual changes are committed to the current snapshot.
- Last-change timers are tied to the story's RP_DATE; no device time is invented. If there is no recorded RP time, the product changes but elapsed-hours calculations remain unknown.
- Parser regression tests cover 29 representative narration cases and the manual integration is covered by source-level checks. Live SillyTavern verification is still needed.


## v3.22.0 — Plot-driven pregnancy complications and confirmed loss

**Default:** no random miscarriage. Pregnancy warnings happen only after a scene establishes a diagnosis and includes a validated hidden marker. A pregnancy scare, cramping, bleeding, hospital visit, recalled loss, or any marker by itself never ends a pregnancy.

### Per-chat controls

Open **Manual pregnancy / baby → Pregnancy complications / recovery**. The **Warning source** setting is per chat:
- **Plot-confirmed only (default):** no randomized warnings or treatment outcomes.
- **Plot + scheduled warnings:** opt in to the legacy planned-complication schedule; these warnings never automatically trigger loss.
- **Manual warnings only:** all new warnings require a manual action.

The same panel provides **Warning**, **Care received**, **Monitoring**, **Resolved**, **Confirm miscarriage**, **Confirm stillbirth**, **Confirm partial loss** (requires an explicitly selected fetus), and **Confirm menstrual cycle returned**. Select the carrier using the existing User/Character selector. Manual changes use existing undo checkpoints and refresh regeneration snapshots. Notifications may be turned off per chat.

### Supported RP event markers

All markers must be supported by actual scene narration, be attributed to the carrier, and pass the strict scanner guards. Neither a hidden marker alone nor narrative keywords alone can cause loss.

- `<!-- [PREG_EVENT:USER:WARNING:THREATENED_MISCARRIAGE] -->` — confirmed clinical warning, not actual miscarriage. Substitute `CHAR` for the character carrier.
- `<!-- [PREG_EVENT:USER:CARE:THREATENED_MISCARRIAGE] -->` — completed medical care; does not automatically cure the condition.
- `<!-- [PREG_EVENT:USER:ONGOING:THREATENED_MISCARRIAGE] -->` — medically confirmed continued monitoring.
- `<!-- [PREG_EVENT:USER:RESOLVED:THREATENED_MISCARRIAGE] -->` — confirmed resolution while pregnancy continues.
- `<!-- [MISCARRIAGE] -->` or `<!-- [MISCARRIAGE:CHAR] -->` — strictly confirmed pregnancy loss, not a risk, scare, plan, flashback, or event involving someone else.
- `<!-- [PREG_LOSS:USER:2] -->` — confirmed loss of specifically the *second* fetus, with evidence of an ongoing surviving pregnancy. Explicit index 1–4 is required, no fetus is guessed.
- `<!-- [STILLBIRTH] -->` / `<!-- [STILLBIRTH:CHAR] -->` — explicitly confirmed stillbirth (no living baby created).
- `<!-- [ABORTION] -->` / `<!-- [ABORTION:CHAR] -->` — completed termination only; historical mentions, fears and planning cannot trigger it.

Supported diagnosis codes: `THREATENED_MISCARRIAGE`, `LOW_PROGESTERONE`, `CERVICAL_INSUFFICIENCY`, `PLACENTA_PREVIA`, `PREECLAMPSIA`, `ANEMIA`, `GESTATIONAL_DIABETES`, `OTHER`.

Pregnancy-loss outcomes are stored separately from existing baby and childbirth records. Complete losses start an independent **loss recovery** record with manual bleeding status and cycle-return controls. This state is not childbirth postpartum and does not automatically count bleeding as menstruation. Existing baby records and unrelated carriers are left unchanged. Independent Omegaverse heat/rut settings remain separate from menstrual tracking.

### False-positive safeguards and tests

The scanner rejects the absence of explicit tags, vague symptoms, hypotheticals, negated events, flashbacks, unrelated people, the wrong carrier, mixed full/partial loss events, missing twin identity, and conflicting complete-loss outcomes. When both carriers are tracked, the affected carrier must be explicitly identifiable in the same confirmation sentence. A qualifying event is checkpointed with the existing per-chat history/snapshot system for regeneration and edits.

Run the new regression suite:

```sh
node --experimental-default-type=module --test tests/pregnancy-event-guards.test.mjs
```

**Safety notes:** This is a fictional RP state tracker, not a diagnostic or prevention model. It does not simulate real miscarriage risks or imply that medical care guarantees prevention of pregnancy loss. The parser favors missed triggers over false-positive termination; manual actions are provided as fallbacks. Existing chat data is retained and missing new fields are initialized without deleting old records.

## v3.22.1 — False pregnancy-warning repair (November 2026)

**Existing pregnancies are not reset or re-dated by this update.** Obstetric gestational weeks, hidden-pregnancy knowledge, conception timestamps, parent and fetal records, and unrelated couples remain unchanged. Previously saved warnings remain until explicitly corrected.

- **Plot warning validation:** An RP marker is still required, but new plot warnings also require a positive clinical diagnosis naming the correct patient. Possible risks, other patients, hypothesized or recalled diagnoses, and markers inside reasoning or code do not establish a complication.
- **Source audit:** New complication warnings record whether they came from a manual action or an RP message, plus the message position when known. Older records are displayed as older records rather than assigned an invented origin.
- **Correct false warning:** Open **Manual pregnancy / baby → Pregnancy complications / recovery**. Under **Incorrect saved complication**, select the active record, then press **Remove incorrect complication** and confirm. This removes only the mistaken warning and recalculates health from the remaining active conditions. It never ends or re-dates the pregnancy.
- **Rescan protection:** Per-chat correction exclusions stop past RP messages from recreating a removed false warning during a full history rescan. Later genuinely diagnosed conditions can still be added, and manual conditions remain available. A correction audit entry is kept.
- **Safer manual selection:** The manual complication dropdown begins at **Select a complication first**; actions cannot default silently to threatened miscarriage.
- **Prompt cleanup:** When no active complications remain, the prompt says `Complications=none confirmed`, so previous speculative warnings are not treated as current diagnoses. Old chat messages themselves are not rewritten.

Regression tests: `node --experimental-default-type=module --test tests/pregnancy-event-guards.test.mjs tests/pregnancy-complication-corrections.test.mjs`

Automated tests cover parsing, false-positive rejection, manual correction, per-carrier isolation, obstetric-date preservation, and rescan suppression. Live SillyTavern validation is still needed for legacy chat metadata.


## v3.22.2 — Scene-based pregnancy day counter

The Cycle infoblock advances its **display-only** scene-day counter by full days elapsed since conception, regardless of whether the character knows about pregnancy. Menstrual state remains frozen during pregnancy, and the pregnancy timeline continues to derive from RP dates. For a November 15 midnight conception and a frozen Day 8, November 16 08:24 displays **Day 9/28 · scene-based status**. The cycle card no longer shows menstrual hygiene, delayed menstruation, or trying-to-conceive indicators during pregnancy. No pregnancy scanner, RP date parser, or cycle state mutation logic was changed.


## v3.22.3 — Restore missed trailing RP_DATE during final render

When the model's final RP_DATE tag arrives after the first streaming message scan, the final character-message renderer now rereads the explicit RP_DATE from the fully saved message. Previously the final render reprocessed RP_STATUS but read RP_DATE only when synthesizing a new tag. Repeated final events remain idempotent, and rendering earlier history cannot rewind the current RP date. Gwen's pregnancy awareness and the frozen underlying menstrual cycle are unchanged.


## v3.22.4 — RP calendar-day display and restart reconciliation

Pregnant scene-day badges now use **RP calendar-day transitions**, not completed 24-hour periods since the conception timestamp. The frozen menstrual day is not changed; the same calculation is used in the infoblock and settings summary. On chat load/startup, an existing tracked chat now reconciles its saved RP clock against the most recent explicit `RP_DATE` tag (up to the last 64 messages), without regenerating a reply, replaying reproductive events, or revealing pregnancy. Repeated dates are deduplicated; older dated messages never rewind the saved clock during the reconciliation. Same-day date edits are persisted and repainted. Pregnancy calculation and gestational weeks use their existing logic.


## v3.22.5 — Save manual pregnancy scene day safely

Fixes the quick Cycle day editor falsely showing success while `setManualCycleDay` silently returned false for pregnant carriers. During pregnancy, an explicit manual correction now persists a **separate per-chat scene-day display anchor**, with the latest saved RP_DATE used to avoid a stale timestamp. It never changes the frozen menstrual day, pregnancy discovery, conception date, fetuses, weeks, or fertility state. The scene-day anchor continues advancing with later RP calendar dates and applies only to the same conception. The quick panel labels the field **Scene-based day**, uses the live scene number as its initial value, updates the infoblock immediately, and no longer reports success when a save fails.


## v3.22.6 — Player-facing explanation for paused pregnancy cycles

During pregnancy, the menstrual cycle stays frozen at the stored day, with a clear **Cycle paused (pregnancy)** infoblock badge and a player-facing explanation even if the RP character has not discovered the pregnancy. The existing `pregnancyIsKnown()` branch switches to the Pregnancy card on in-story discovery. The quick panel replaces the unavailable manual day setter with the pause explanation; any failed manual setter shows a warning instead of false success. RP time and gestational weeks continue advancing, distinct from the menstrual cycle. The injected LLM prompt clarifies the same rule and keeps pregnancy knowledge private until established in the RP.

The experimental scene-day counter, manual scene-day override and redundant RP-date synchronization added in v3.22.2–v3.22.5 have been superseded and their code removed; original event/date handling has been restored. Existing per-chat pregnancy records and awareness, conception date, fetus details, loss, postpartum and other state are not reset or migrated. Old `_pregnancySceneDayManual` metadata remains inert and untouched. Conception probabilities, contraception rules, Omegaverse, and miscarriage behavior are unchanged.
