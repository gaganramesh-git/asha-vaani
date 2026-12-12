# Finale build: goal, evals and the loop

Finale: Sunday 13 Dec 2026, Bengaluru. Build window: Thu 10 Dec to Sat 12 Dec, code freeze Saturday evening.

## Goal

ASHA Vaani tracks the visit from voice to action. An ASHA worker can see who is overdue, is asked for a missing vital sign, can send a referral to the ANM, can print a monthly summary for her claim, and can speak in Kannada. Every existing safety promise still holds: no guessed vital is saved, numbers are read back, only a plain yes saves.

The goal is reached only when `npm run goal` prints `GOAL REACHED`.

## Scope (decided)

| # | Work | Done when |
|---|---|---|
| B1 | Missed follow-ups stay listed | An overdue follow-up stays until a later visit for that patient is saved |
| B2 | Two open tabs stay in step | A visit saved in one tab appears in the other without a reload; neither overwrites the other |
| B3 | A failed save is never silent | If the browser cannot store the visit, the screen says so in the current language |
| 1 | ANM handoff | A flagged visit offers a WhatsApp and an SMS message with the patient, the reading and the danger sign; the visit moves from "refer" to "referred" to "ANM saw her", by tap or by voice |
| 2 | Missed-visit tracker | "Homes to visit" lists overdue first (days late), then today, then tomorrow, grouped by ward; it can be asked by voice |
| 3 | Visit-type prompts | A pregnant patient with no BP spoken is asked for BP; a newborn with no weight spoken is asked for weight; "not taken" skips it; it is asked once |
| 4 | Claim sheet | A printable monthly summary counts visits by type, danger signs found, referrals made and ANM follow-through. No payment amounts are invented |
| 7 | Kannada core | Kannada script is understood for names, BP, Hb, weight, months, yes/no, cancel, skip and tomorrow's visits; the main questions and warnings are shown and spoken in Kannada |

Added on Saturday 12 Dec: swapped BP is asked again, a high-risk list, next-visit suggestions, and FHIR export (`test/finale-extras.test.js`, plus three browser checks in G5).

Not in scope before Sunday: accounts and sync (#9 goes on the roadmap slide), Wispr API, offline mode, AI fallback.

## Constraints

- `public/evals.js` and `public/rules.js` are frozen. Danger thresholds do not change.
- No new dependencies. No secrets. No server-side storage of patient data.
- Sample patients and sample visits are made up.
- Kannada wording is a first draft until a native speaker checks it (gate G9 below).

## Evals (the harness)

`npm run goal` runs each gate and prints PASS or FAIL. Gates G1 to G8 are automatic. G9 is a person.

| Gate | What it checks |
|---|---|
| G1 | Every unit test passes (`node --test`) |
| G2 | The frozen files are unchanged and all 16 frozen evals pass |
| G3 | English phrase probe: at least 239 of 244 understood, and every safety phrase passes |
| G4 | Bug fixes B1 to B3 behave as listed (unit tests plus browser checks) |
| G5 | Features 1 to 4 behave as listed (unit tests plus browser checks) |
| G6 | Kannada phrase eval: every phrase in `test/kannada.test.js` passes |
| G7 | Browser smoke test in headless Chrome: Hindi, English and Kannada flows, no console errors, no sideways scroll at 360 px |
| G8 | Fresh Docker start: `docker compose up` on a clean copy shows the app on port 3000 with no keys (run with `--docker`) |
| G9 | A native Kannada speaker says the Kannada phrases and reads the Kannada screens; anything wrong becomes a new phrase in G6 |

## The loop

1. Run `npm run goal`.
2. Take the first failing gate. Read its failure. Fix the cause, never the eval.
3. Run `npm run goal` again.
4. Stop when it prints `GOAL REACHED`, or after 3 rounds with no new gate passing: then stop and report what is blocking.

Rules for the loop: never edit a frozen file, never weaken an eval to make it pass, never commit or push without the team lead's approval, and keep AI tool names out of commits and files.
