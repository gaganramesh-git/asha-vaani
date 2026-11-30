# Windows test report — 30 Nov 2026, 5:30 pm IST
Machine: Windows 11 Home Single Language (10.0.26300), Docker Desktop 4.100.1 (Engine 29.9.3, Compose v5.7.1), Chrome 158.0.8127.89, Edge 158.0.4370.45, Firefox 160.0.1
Code tested: `main` at c12fad8, fresh `git clone` from https://github.com/gaganramesh-git/asha-vaani into `%TEMP%\asha-test`

| Check | Result | Notes |
|---|---|---|
| git clone works | PASS | Public repo, cloned without signing in |
| docker compose up --build starts without errors | PASS | Built and started in 63 s. No warnings or errors. Log: "ASHA Vaani running at http://localhost:3000" |
| localhost:3000 shows ASHA Vaani (not a default page) | PASS | Page has `<h1>ASHA Vaani</h1>`. Screenshot: main-screen.png |
| Starts with no .env file and no keys | PASS | No `.env` in the clone. `/api/config` → `{"wispr":false}`. Badge: "Wispr key not set: using browser speech" |
| Chrome: mic permission prompt appears | TO DO | Needs a person at the mic. See "Still to do" |
| Chrome: Sunita flow — asks which Sunita | PASS (typed) | Real Chrome 158, typed in the demo box: "ward teen wali ya ward paanch wali Sunita?" |
| Chrome: BP read back number by number | PASS (typed) | "बीपी एक सौ पचास बाय नब्बे. सही है?" |
| Chrome: "Nahi, BP 150 tha" changes only BP | PASS (typed) | 140 crossed out → 150, 90 unchanged. Screenshot: correction.png |
| Chrome: red danger banner shows | PASS | "बीपी ज़्यादा है: आज ही ANM को रेफ़र करें". Screenshot: danger-banner.png |
| Chrome: "Kal kiske paas jaana hai?" answers | PASS | "कल आपको जाना है: सुनीता देवी, वार्ड तीन; मीना, वार्ड चार." |
| Edge: "use Chrome" message + text box works | PASS (message) | Yellow note "Voice works best in Chrome. If the mic does not respond, type in the box below." and the typing box opens by itself. Screenshot: edge.png. Typed flow not driven in Edge (same engine as Chrome) |
| Firefox: "use Chrome" message + text box works | PASS (message) | Same note and open typing box. Firefox 160 now has speech recognition, so it gets the "works best in Chrome" note, not "no speech recognition". Screenshot: firefox.png. Typed flow not driven in Firefox |
| /test.html: evals passing | 16 / 16 | Template said x/13; the app now has 16 evals. Screenshot: test-page.png |

Extra checks:
- `npm test` on Windows (Node 24.18.0): 46 / 46 pass.
- Save → "सेव हो गया. इस महीने आपके 1 विज़िट हो गए." PASS.
- No console errors or warnings in Chrome.
- Files are LF (`.gitattributes` forces it), so the container is fine when cloned on Windows.
- `docker compose down --rmi local` cleans up with no errors.

Screenshots: docs/screenshots/main-screen.png, danger-banner.png, correction.png, test-page.png, edge.png, firefox.png

Problems found (exact error text):
- None in the code. No changes were needed for Windows.
- Windows setup note for the README (optional): on a fresh PC, Docker Desktop failed with `Virtual Machine Platform not enabled. No virtualization available` until that Windows feature was turned on (`wsl --install --no-distribution`, then restart). Judges will already have Docker working, so this only matters for teammates.

Still to do (needs a person):
- Speak the Sunita flow into the mic in Chrome (permission prompt, pause handling, tap to finish).
- Type the Sunita sentence in Edge and Firefox to confirm the red banner appears there too.
