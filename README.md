# ASHA Vaani

A voice-first visit register for India's ASHA health workers. She speaks a home visit in Hindi-English, English or Kannada; the app turns it into a record, reads the numbers back, takes corrections by voice, and flags danger signs. It then keeps the visit moving: overdue homes come first, a danger sign goes to the ANM by WhatsApp or SMS and is tracked until she has seen the patient, and the month's visits print as a claim sheet.

Built for **India Runs on Voice** (Scaler × Wispr Flow), Healthcare access.

**Live demo:** https://gaganramesh-git.github.io/asha-vaani/ (use Chrome and allow the mic)

## Run it

```bash
docker compose up
```

Open **http://localhost:3000** in **Chrome**. No keys and no `.env` file are needed. (Without Docker: `node server.js`, Node 22.13 or newer.)

- **Voice** uses Chrome's speech recognition, which needs a mic and an internet connection. Open the app on `localhost`; browsers block the mic on plain-http network addresses.
- **No mic, or another browser?** On **करके देखें (Test it)**, open **डेमो / बिना माइक (Demo and typing)**, then type in the box or click a sample sentence. They run through exactly the same engine. The drawer opens by itself when the browser has a voice limitation. The screen opens in Hindi because it is made for ASHA workers; the **English** and **ಕನ್ನಡ** buttons switch the screen, the spoken replies and the language the mic listens for.
- **Port 3000 busy?** Change `"3000:3000"` to `"3001:3000"` in `docker-compose.yml`.

## Try this (2 minutes)

The app opens on **How to use**. Press **करके देखें (Test it)**, then open **डेमो / बिना माइक (Demo and typing)**. Press **Reset demo data** first if the app has been used before.

1. Say or click: *"Sunita Devi, saat mahine pregnant, BP 140 by 90 tha, iron tablets diye, next check-up Tuesday."* Two patients share the name, so it asks which ward.
2. *"teen"*: it shows the record, warns about high BP, and reads the BP back.
3. *"Nahi, BP 150 tha"*: only the upper number changes.
4. *"haan"*: saved, and this month's visit count goes up.
5. *"Rekha ka baby, vajan 2.2 kilo"*: low-birth-weight referral. Say *"cancel"* or *"haan"*.
6. *"Kal kiske paas jaana hai?"* and *"Is mahine kitna kaam hua?"*
7. *"Pooja ko iron diya"*: Pooja is pregnant and no BP was said, so it asks for it once. Answer *"BP 120 by 80"* or *"nahi liya"*.
8. Open **Visit entry**: under a flagged visit, **WhatsApp** and **SMS** prepare the message for the ANM; then **Mark referred** and **ANM saw her**. The same buttons are in **High-risk patients** on the main page.
9. *"Rekha ka baby 5 din ka hai, vajan 2.8 kilo"*, then *"haan"*: after saving it suggests the next newborn visit. Say *"haan"* or *"nahi"*.
10. *"Khatra kisko hai?"*: everyone with a danger sign, those still to be referred first.
11. *"Pooja ka BP 80 by 120"*: the numbers are the wrong way round, so it asks again.
12. Press **Monthly report**, or say *"nanna monthly report ready maadu"* / *"meri monthly report dikhao"*: the month's counts open on the main page, ready to print.
13. *"Pooja BP 120 by 80 and she is bleeding"*: a red warning, even though the numbers are normal.
14. *"Rekha BP 150 by 100"*: only her baby is on the list, so the app offers to add the mother instead of writing it on the baby.
15. Press **ಕನ್ನಡ** and say or type *"ಪೂಜಾ ಬಿಪಿ 150 ಬೈ 95, ಐರನ್ ಕೊಟ್ಟೆ"*.

The app starts with a few made-up past visits, so the overdue list, a waiting referral and the claim sheet have something to show. **Reset demo data** brings them back.

All patients are made up.

## How it works

```
mic ─► speech provider ─► handle(state, sentence) ─► { reply, record card, flags } ─► screen + Hindi voice
        │                        │
        │                        ├─ language.js  Devanagari and spoken numbers ("ek sau chalis" → 140)
        │                        ├─ extract.js   rule-based field extraction; unsaid values stay empty
        │                        ├─ core.js      conversation: which patient, read-back, corrections, save
        │                        ├─ rules.js     fixed danger thresholds
        │                        └─ symptoms.js  fixed list of danger symptoms said in words
        └─ Sarvam speech-to-text if SARVAM_API_KEY is set (switchable to the phone's recogniser), otherwise the browser's recogniser
```

- **No paid AI in the core.** Extraction and danger rules are our own code and give the same result every time.
- **Swappable speech.** A switch at the top picks **Sarvam** or **Phone**. With `SARVAM_API_KEY` set, the server relays her recording to Sarvam's speech-to-text in the page's language (hi-IN, en-IN or kn-IN); the key stays on the server. If Sarvam fails (no credit, bad key, busy, slow, no signal), the screen says why, asks her to say it again and the phone's own recogniser listens for the next 2 minutes; pressing the switch tries Sarvam again. Without a key, Sarvam is greyed out and the phone's recogniser is used. The Sarvam path is written from Sarvam's published API and tested against a stand-in (`npm run goal:sarvam`, see `SARVAM-GOAL.md`), **not yet against the live API**.
- **If you set a Sarvam key,** change the port line in `docker-compose.yml` to `"127.0.0.1:3000:3000"`. The transcribe endpoint has no login; it only checks the page's origin and limits requests to 20 a minute, which does not stop a script on your network from using your key.
- **Fonts** load from Google Fonts without blocking the page; offline, system fonts are used.
- **Safety.** The app asks again instead of guessing when a number is missing, unclear or given twice; questions impossible values; is built to stop another patient's details entering an open record; saves only after a plain "haan"; and reads numbers back first. Name and number recognition is rule-based and can still be wrong, so the read-back matters. Flags: pregnancy BP ≥140 or ≥90; Hb < 7 g/dL; newborn weight < 2.5 kg; BP ≥140 or ≥90 in a mother who has delivered; and a fixed list of spoken danger symptoms (bleeding, fits, fever, not feeding and others in `public/symptoms.js`, sources in `docs/sources.md`). "No bleeding" is understood as no. They support the worker's judgement and are not a diagnosis. Check thresholds against current MoHFW guidance before any real use.

## Connecting to other health systems

**Monthly report → Export for health systems (FHIR)** saves every visit as an HL7 FHIR R4 bundle: patients, home visits, BP, Hb and weight with LOINC and UCUM codes, medicines, vaccines, ANM referrals and next visits. Facts that were not recorded are left out, and the file is tagged as test data. It has not been run through the official FHIR validator or tried with a government system.

**Next-visit dates.** Newborn: days 3, 7, 14, 21, 28 and 42, from the Health Ministry's home-based newborn care programme (https://hbnc-hbyc.mohfw.gov.in/about/hbnc). Pregnancy: visit windows opening at weeks 14, 28 and 36, taken from secondary sources that quote the ministry, so a medical officer should confirm them. Nothing is suggested when a danger sign was found or when the baby's age or the month of pregnancy was not said.

## Test it

```bash
npm test               # acceptance evals + regression tests
npm run goal           # every gate: unit tests, frozen evals, English and Kannada phrase evals, headless-Chrome checks
npm run goal -- --docker   # the same, plus a fresh Docker start
npm run fresh-check    # clean copy → docker compose up → check the page (needs Docker running)
```

The same evals run in the browser at http://localhost:3000/test.html. `capture.html` records raw recogniser transcripts as test data.

## Accounts and sync

When the server is running, an ASHA can log in and see the same register on every phone, and her ANM gets a page showing her ASHAs' visits and the danger signs still waiting for a referral. Without a server (the GitHub Pages demo) the app works exactly as before, on one phone.

```bash
npm run demo-accounts   # one demo ANM and two demo ASHAs (passwords in scripts/demo-accounts.js)
npm start
```

- **ASHA:** on the register, press **लॉग इन / Log in** at the top right. Visits are saved on the phone first and sent in the background. With no signal they wait, and the header shows how many are waiting.
- **ANM:** open http://localhost:3000/supervisor.html. Sign up there, add your ASHAs, and give each one her username and password. The page is read-only and shows only your own ASHAs.
- **Data:** one SQLite file in `data/` (`/data` in Docker, kept in a volume). Passwords are hashed with scrypt; sessions are HttpOnly, SameSite=Strict cookies that last 30 days.
- **Conflicts:** the newer copy of a record wins. A referral, once marked, stays marked.

The goal and its 17 evals are in [GOAL.md](GOAL.md):

```bash
npm run goal        # one pass: a pass/fail line per eval, exits 0 only when all pass
npm run goal:loop   # re-runs on every file change until all evals pass
```

## Known limits

- A prototype with sample data; no connection to government systems. With accounts on, visit records leave the phone for this server: real use needs consent, HTTPS (set `COOKIE_SECURE=1` behind it) and proper hosting.
- A new account starts with the same made-up sample patients, so the demo has people to talk about.
- Rule-based parsing covers the visit phrasings above and close variants, not free conversation.
- Browser speech recognition is weaker with noise and strong dialects.
- Kannada is a first version: the words and screens are being checked by a native speaker, and Chrome's Kannada recognition has not yet been tried in the field.
- WhatsApp and SMS messages are prepared on her own phone; the app sends nothing itself. The claim sheet shows counts only, not payment amounts.
