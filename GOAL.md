# Goal: accounts and sync

ASHAs log in, see the same register on every phone, and keep working with no signal. Their ANM (supervisor) logs in to a page that shows only her own ASHAs' visits and the danger flags still waiting for a referral. Without a server (the GitHub Pages demo) the app works exactly as before.

The goal is reached when `npm run goal` reports every eval below as passing. `npm run goal:loop` re-runs the evals each time a file changes and exits once all of them pass.

## Decisions

- **Local first.** A visit is saved to the phone the moment she says "haan". Sync runs afterwards and never blocks a save. Changes made offline wait on the phone and are sent when the server can be reached.
- **Who sees what.** An ASHA reads and writes only her own patients and visits. An ANM creates ASHA accounts and reads only her own ASHAs' records. An ANM never edits a record.
- **Conflicts.** Every record has a client-made id and an `updatedAt`. The server keeps the newer copy and returns the winner. Visits are confirmed facts: the only later change is `referred`, which can go from false to true but never back.
- **Storage.** `node:sqlite`, which is built into Node 22.13+. No new dependencies.
- **Security.** Passwords hashed with scrypt. Sessions are random tokens in an HttpOnly, SameSite=Strict cookie, stored hashed on the server, and they expire after 30 days. Every POST must come from the app's own origin. Repeated failed logins are rate-limited.
- **Out of scope.** Password reset, editing a saved visit, field-level merging, sync with government systems, and moving anonymous demo data into an account.

## Evals

| Id | Eval |
|---|---|
| G01 | Every test that existed before this feature still passes |
| G02 | `/api/config` reports accounts. The client stays local-only when the config is missing or says no accounts |
| G03 | An ANM signs up and logs in. A wrong password is refused. No password is stored in plain text |
| G04 | The session cookie is HttpOnly and SameSite=Strict. Logout ends the session. Without a session, protected endpoints answer 401 |
| G05 | An ANM creates an ASHA account and that ASHA can log in. An ASHA cannot create accounts. Duplicate usernames and weak passwords are refused |
| G06 | A visit saved on phone A appears unchanged on phone B after both sync |
| G07 | Sending the same record twice stores it once. Seed patients synced from two phones stay one set |
| G08 | The newer copy wins. A stale copy never overwrites, and the server sends back the winner. `referred` never goes back to false |
| G09 | One ASHA never sees another's records, even when the record ids are the same. Roles are enforced on every endpoint |
| G10 | The supervisor page lists only the ANM's own ASHAs, with their open danger flags. Another ANM sees none of them |
| G11 | With the server down, saves stay on the phone and are queued. Once the server is back, they are sent exactly once and both sides agree |
| G12 | A new patient or visit gets an id that cannot clash with one from another phone |
| G13 | Accounts and records survive a server restart |
| G14 | Malformed, oversized or cross-origin requests are refused |
| G15 | The sixth failed login in a row for one username answers 429 |
| G16 | An expired session is refused |
| G17 | The register page has a login and a sync status, the supervisor page is served, and every module they load exists |
