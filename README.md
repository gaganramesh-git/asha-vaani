# ASHA Vaani

A voice-first visit register for India's ASHA health workers. She speaks a home visit in her own mix of Hindi and English; the app turns it into a record, reads the numbers back, takes corrections by voice, and flags danger signs.

Built for **India Runs on Voice** (Scaler × Wispr Flow), Healthcare access.

**Live demo:** https://gaganramesh-git.github.io/asha-vaani/ (use Chrome and allow the mic)

## Run it

```bash
docker compose up
```

Open **http://localhost:3000** in **Chrome**. No keys and no `.env` file are needed. (Without Docker: `node server.js`, Node 20 or newer.)

- **Voice** uses Chrome's speech recognition, which needs a mic and an internet connection. Open the app on `localhost`; browsers block the mic on plain-http network addresses.
- **No mic, or another browser?** On **करके देखें (Test it)**, open **डेमो / बिना माइक (Demo and typing)**, then type in the box or click a sample sentence. They run through exactly the same engine. The drawer opens by itself when the browser has a voice limitation. The screen opens in Hindi because it is made for ASHA workers; the **English** button switches the screen, the spoken replies and the language the mic listens for.
- **Port 3000 busy?** Change `"3000:3000"` to `"3001:3000"` in `docker-compose.yml`.

## Try this (2 minutes)

The app opens on **How to use**. Press **करके देखें (Test it)**, then open **डेमो / बिना माइक (Demo and typing)**. Press **Reset demo data** first if the app has been used before.

1. Say or click: *"Sunita Devi, saat mahine pregnant, BP 140 by 90 tha, iron tablets diye, next check-up Tuesday."* Two patients share the name, so it asks which ward.
2. *"teen"*: it shows the record, warns about high BP, and reads the BP back.
3. *"Nahi, BP 150 tha"*: only the upper number changes.
4. *"haan"*: saved, and this month's visit count goes up.
5. *"Rekha ka baby, vajan 2.2 kilo"*: low-birth-weight referral. Say *"cancel"* or *"haan"*.
6. *"Kal kiske paas jaana hai?"* and *"Is mahine kitna kaam hua?"*

All patients are made up.

## How it works

```
mic ─► speech provider ─► handle(state, sentence) ─► { reply, record card, flags } ─► screen + Hindi voice
        │                        │
        │                        ├─ language.js  Devanagari and spoken numbers ("ek sau chalis" → 140)
        │                        ├─ extract.js   rule-based field extraction; unsaid values stay empty
        │                        ├─ core.js      conversation: which patient, read-back, corrections, save
        │                        └─ rules.js     fixed danger thresholds
        └─ Wispr Flow API if WISPR_API_KEY is set, otherwise the browser's recogniser
```

- **No paid AI in the core.** Extraction and danger rules are our own code and give the same result every time.
- **Swappable speech.** With a key, the server proxies audio to the Wispr Flow API and passes patient names as dictionary context. The key stays on the server. Without one, the screen says "Wispr key not set". The Wispr path is written from Wispr's public API docs and **has not been tested against the live API**, because API access requires approval.
- **If you set a Wispr key,** change the port line in `docker-compose.yml` to `"127.0.0.1:3000:3000"`. The transcribe endpoint has no login; it only checks the page's origin and limits requests to 20 a minute, which does not stop a script on your network from using your key.
- **Fonts** load from Google Fonts without blocking the page; offline, system fonts are used.
- **Safety.** The app asks again instead of guessing when a number is missing, unclear or given twice; questions impossible values; is built to stop another patient's details entering an open record; saves only after a plain "haan"; and reads numbers back first. Name and number recognition is rule-based and can still be wrong, so the read-back matters. Flags: pregnancy BP ≥140 or ≥90; Hb < 7 g/dL; newborn weight < 2.5 kg. They support the worker's judgement and are not a diagnosis. Check thresholds against current MoHFW guidance before any real use.

## Test it

```bash
npm test               # acceptance evals + regression tests
npm run fresh-check    # clean copy → docker compose up → check the page (needs Docker running)
```

The same evals run in the browser at http://localhost:3000/test.html. `capture.html` records raw recogniser transcripts as test data.

## Known limits

- A prototype with sample data in the browser's local storage; no accounts, sync or connection to government systems.
- Rule-based parsing covers the visit phrasings above and close variants, not free conversation.
- Browser speech recognition is weaker with noise and strong dialects. Kannada-English is only partly covered, and replies are in Hindi or English.
