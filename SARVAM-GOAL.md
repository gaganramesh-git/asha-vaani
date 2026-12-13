# Goal: Sarvam speech with a switch, and no errors

## The goal

An ASHA can choose, from a switch at the top of the page, between **Sarvam** (cloud speech
recognition through our server) and **Phone** (the browser's own speech recognition, as today).
With Sarvam chosen, any Sarvam problem falls back to phone speech, and with no phone speech to
typing, so a visit is never lost. The switch always names the engine actually in use. Everything
that worked before still works, and no check anywhere reports an error.

Run it: `npm run goal:sarvam` (one pass) or `npm run goal:sarvam:loop` (re-runs on every change,
stops when everything passes).

## Decisions

- Sarvam replaces Wispr Flow, which the team cannot use. The key stays on the server
  (`SARVAM_API_KEY`); the page only learns whether Sarvam is ready.
- Same relay as before: `POST /api/transcribe`, same-origin JSON only, 20 a minute, 1.5 MB cap.
  The server sends Sarvam a 16 kHz WAV (`file`) and the page's language as `language_code`
  (`hi-IN`, `en-IN`, `kn-IN`). Sarvam's own default model is used unless `SARVAM_MODEL` is set.
- Every Sarvam failure becomes one reason the page understands: `no-key`, `no-credit`,
  `bad-key`, `busy`, `bad-audio`, `upstream`, `timeout`, `unreachable`.
- An empty transcript is silence, not a Sarvam failure: she is asked to speak again, and
  Sarvam stays on.
- After a Sarvam failure the phone's speech is used for 2 minutes, then Sarvam is tried again.
  Pressing the switch again tries Sarvam at once.
- The switch defaults to Sarvam when the server has a key, otherwise Phone, and remembers her
  choice. With no server (the static demo), no HTTPS, no microphone access or no signal, Sarvam
  is greyed out or skipped, and the label says why.
- Development has no Sarvam key: a fake Sarvam built from Sarvam's published API stands in.

## Evals

| Id | Eval |
| --- | --- |
| S01 | Every test that existed before this feature still passes |
| S02 | `/api/config` says whether Sarvam is ready and never reveals the key |
| S03 | The relay sends Sarvam the audio as multipart with the key header and the right language, and returns the transcript |
| S04 | Without a key the relay answers `no-key` and never calls Sarvam |
| S05 | Each Sarvam failure (402, 403, 429, 400, 5xx, slow, unreachable) maps to its one reason; an empty transcript is silence |
| S06 | The key never appears in a response or a log line |
| S07 | Cross-origin, non-JSON, oversized or audio-less requests are refused, and the per-minute cap holds |
| S08 | The engine choice: Sarvam when chosen and ready; phone with a reason when Sarvam cannot work or just failed; typing when there is no voice at all |
| S09 | The switch remembers the choice, and its label names the engine in use in Hindi, English and Kannada |
| S10 | Sarvam's native-script transcripts (Devanagari, Kannada) give the same visit as Roman text |
| S11 | In headless Chrome with a fake Sarvam: a spoken visit comes back through Sarvam; out of credit, the page falls back with the visit intact; no page errors |
| S12 | The team's finale goal (7 gates) and the accounts goal (17 evals) both still pass |
| S13 | `/api/speak` sends Sarvam's text-to-speech the reply with the key header and the right language, returns the audio, refuses bad requests, maps failures to reasons and never shows the key |
| S14 | A reply is read by the phone's own voice for that language when it has one, otherwise by Sarvam's voice, otherwise it stays on screen with a note; stopping cancels it and the next step runs once |
| S15 | Every kind of reply is spoken in the page's language: Kannada replies in Kannada script and English replies in English, with no Hindi words left in |
