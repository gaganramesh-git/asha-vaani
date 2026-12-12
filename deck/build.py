"""Builds deck.html from the slide text below. Print it to PDF with headless Chrome (see bottom)."""
import html, pathlib

SLIDES = [
 ("ASHA Vaani: speak the visit once, get a checked register entry", [
  "A voice-first visit register for India's 10.4 lakh+ ASHA health workers.",
  "She speaks a home visit in everyday Hindi-English. The app fills in the record.",
  "BP, Hb and weight are read back for confirmation, and she corrects a mistake by voice.",
  "Danger signs are flagged by fixed rules in our code, never by an AI model.",
  "A running monthly visit count helps her check her incentive claims.",
  "We used the Wispr Flow dictation app while building this.",
  "Try it: https://gaganramesh-git.github.io/asha-vaani/",
  "Code: https://github.com/gaganramesh-git/asha-vaani",
  "Theme: Healthcare access."], ""),
 ("The problem: going digital often means recording visits twice", [
  "ASHAs go door to door tracking pregnancies, newborns, immunisation and TB. We assume many find typing hard; we still need to check this with ASHAs.",
  "One worker's account: “Now we do everything twice — once online, and again on paper” (New Lines, 2026).",
  "Most front-line workers spend their own money on phones and data (New Lines, 2026).",
  "Writing up visits later means relying on memory for numbers such as BP.",
  "Part of her pay is linked to the work she does. A 2014 study in Khunti, Jharkhand found incentive payments delayed 3 months on average, in many cases 6 months to a year.",
  "A danger sign noted on paper may be acted on late."], "Sources: New Lines, 31 Mar 2026; Columbia Global Centers study, Sept 2014 (one district)."),
 ("The solution: speak it, hear it back, fix it by voice", [
  "1. She speaks: “Sunita Devi, BP ek sau chalis by nabbe.”",
  "2. Two patients share that name, so the app asks: “Ward teen wali ya ward paanch wali?”",
  "3. It reads the number back: “BP ek sau chalis by nabbe. Sahi hai?”",
  "4. She corrects it: “Nahi, upar wala ek sau pachas.” Only that number changes. 140 is crossed out, 150 is shown, 90 stays.",
  "5. A red alert shows for danger signs: in pregnancy, an upper BP of 140 or more or a lower BP of 90 or more; Hb below 7; newborn under 2.5 kg; or a symptom she says, such as bleeding or fits. “Aaj hi ANM ko refer karein.”",
  "6. A plain “haan” saves it. She can ask “Kal kiske paas jaana hai?” for tomorrow's follow-ups.",
  "If the mic fails, a text box runs the same flow."], ""),
 ("What works today, and what our own testing taught us", [
  "Working prototype: starts with one Docker command and no keys. Also live in the browser, with a How to use page in Hindi, English and Kannada. 134 automated tests and 32 browser checks.",
  "Our first real voice tests failed usefully. Chrome heard “BP 140 by 90” as “pe one ninety”, and the app dropped it.",
  "Now a number that sounds like a lost BP makes the app ask again. It does not guess.",
  "A separate safety review found cases where another patient's numbers, or a value she had rejected, could be saved. Each became a test and was fixed.",
  "The app asks again when a value is missing, impossible or given two ways, and needs a plain “haan” to save.",
  "A new patient's ward and pregnancy are asked, never guessed. In our tests, refused medicine and another person's reading are kept out of her record.",
  "New for the finale: overdue homes come first; a missing BP or baby weight is asked for once; a danger sign goes to the ANM by WhatsApp or SMS and is tracked until she sees the patient; the month's visits print as a claim sheet.",
  "Not yet tested: ASHA workers, noisy homes, strong dialects and low-cost phones."], ""),
 ("Who it is for, and how many", [
  "Primary users: ASHAs. India has 10.40 lakh+ (Government factsheet, 2026).",
  "Each serves about 1,000 rural people. The national average was 979 in 2020-21.",
  "Also helped: ANMs, who should hear about danger signs sooner, and the families being visited.",
  "First pilot: one block in Karnataka, about 150 ASHAs serving about 1.5 lakh people and 2,400 births a year (estimates).",
  "How we estimated: 150 ASHAs × 1,000 people × Karnataka's birth rate of 16.2 per 1,000 (SRS 2021, whole state).",
  "Languages today: Hindi-English, English, and a first Kannada version that a native speaker is checking. Kannada must be field-tested before this pilot."], "Sources: IANS on Government factsheet, 20 Sep 2026; NHSRC Annual ASHA Update 2020-21; South First, 12 May 2025 (SRS 2021)."),
 ("What already exists, and how we differ", [
  "Today's default: paper registers, plus official apps filled in by typing.",
  "Sakhi: a solo developer's Hindi voice-to-form tool for ASHAs, with danger flags. Its author says it is not deployed, and its voice step needs a workstation.",
  "ASHABot (Microsoft Research and Khushi Baby): answers ASHAs' questions. It is not a visit register.",
  "Our focus: no special hardware, since it runs in the browser. Hear the number back, then change just that number by voice before saving.",
  "Not our claim: that we are the first to turn ASHAs' speech into records."], "Sources: Sakhi author's article, dev.to; Microsoft Research on ASHABot. Not an exhaustive search."),
 ("What it depends on, and what if it stops or gets costly", [
  "Speech to text today: Chrome's built-in recognition. No charge to us, no key, needs internet. Audio is processed on Google's servers.",
  "Wispr Flow API (separate from the dictation app we built with): an optional connection is written but untested, as API access needs approval. Billed by usage. The app picks it at start-up only if a key is set.",
  "Understanding the sentence: our own rule-based code. No AI model and no paid service.",
  "Danger flags: fixed thresholds in our code. Spoken replies: the device's own Hindi voice, with the text always on screen.",
  "If it stops: the text box runs the whole flow, and the speech part can be swapped without touching the rest.",
  "If it gets costly: Google's paid speech is about $0.016 a minute. Our estimate: 5 one-minute visits a day for 25 days is about $2 per ASHA a month, or $300 for 150 ASHAs.",
  "Next options to test: Bhashini (Government of India, Hindi speech to text; API use is for proof of concept, production needs a paid plan) and Chrome's on-device recognition.",
  "Privacy: visit records stay in the browser on her device. Speech audio does leave it. Real use would need consent and stronger storage."], "Sources: MDN; Twilio, 2020; Wispr Flow and Bhashini API docs; Google Cloud pricing page."),
 ("Launch plan: one block first, then district by district", [
  "Before launch: field-test the Kannada, test with 5 to 10 ASHAs, and get the danger thresholds checked by a medical officer.",
  "Step 1: sign-off from the block health officer, agreeing what can replace a handwritten entry. A printable register page is planned for this.",
  "Step 2: train ASHAs at their monthly meetings through ASHA facilitators.",
  "Step 3: run for 3 months and measure against our targets. Use only with ASHAs' consent.",
  "Step 4: expand district by district, then to other languages.",
  "Growth: each block's results are the case for the next. Designed for the browser on a phone she already has; we still need to test it there."], ""),
 ("How we will know it works: targets for a 3-month pilot", [
  "Time: under 1 minute to record a visit, against a baseline measured in week one.",
  "Timeliness: 90% or more of visits recorded the same day.",
  "Safety: 100% of rule-matching danger signs flagged; 90% or more of flagged pregnancies referred within 24 hours.",
  "Accuracy: under 2% of fields wrong when ANMs audit a sample.",
  "Adoption: 70% or more of ASHAs still using it weekly after 8 weeks.",
  "Income: 95% or more of logged visits appear in incentive claims.",
  "These are our targets, not results."], ""),
 ("Risks, limits and what comes next", [
  "Biggest risk: supervisors still demand paper and the official app, so this becomes a third register. That is why block sign-off comes first.",
  "Trust: ASHAs in Haryana protested an app with location tracking in 2021. ASHA Vaani does not track location.",
  "Speech is weaker with noise and strong dialects, and can drop a word without a trace. Read-back reduces this but does not remove it.",
  "Flags only catch what she says aloud. They support her judgement and never replace it.",
  "Next: fuller Kannada, offline voice drafts, a printable register page, accounts with a supervisor view, and sync with government systems."], "Source: New Lines, 31 Mar 2026."),
]
CSS = """
@page { size: 1280px 720px; margin: 0 }
* { box-sizing: border-box } body { margin: 0; font: 22px/1.36 'Avenir Next', Avenir, 'Helvetica Neue', Arial, sans-serif; color: #10201a }
section { width: 1280px; height: 720px; padding: 52px 72px 44px; page-break-after: always; display: flex; flex-direction: column; background: #fff; overflow: hidden }
section:last-child { page-break-after: auto }
h1 { margin: 0 0 24px; font-size: 38px; line-height: 1.16; letter-spacing: -.01em; color: #0b6e4f; max-width: 1136px }
ul { margin: 0; padding: 0; list-style: none; display: flex; flex-direction: column; gap: 11px }
li { padding-left: 26px; position: relative; max-width: 1110px } li::before { content: ''; position: absolute; left: 0; top: .52em; width: 10px; height: 3px; background: #14398a }
.dense { font-size: 21px } .dense ul { gap: 9px } section:not(.dense):not(.cover) { font-size: 25px } section:not(.dense):not(.cover) ul { gap: 15px } li.num { padding-left: 0 } li.num::before { display: none }
footer { margin-top: auto; padding-top: 12px; border-top: 1px solid #c3d3cc; font-size: 14px; color: #43544d; display: flex; justify-content: space-between; gap: 30px }
.cover { background: #0b6e4f; color: #fff; justify-content: center } .cover h1 { color: #fff; font-size: 58px; max-width: 1000px } .cover li::before { background: #ffe58a } .cover footer { color: #dcefe7; border-color: #4f9b81; margin-top: 40px }
"""
e = html.escape
body = ""
for n, (title, points, src) in enumerate(SLIDES, 1):
    body += f'<section class="{"cover" if n == 1 else "dense" if sum(map(len, points)) > 720 else ""}"><h1>{e(title)}</h1><ul>' + "".join(f'<li class="{"num" if p[:1].isdigit() and p[1:2] == "." else ""}">{e(p)}</li>' for p in points) + f"</ul><footer><span>{e(src)}</span><span>ASHA Vaani, {n} of {len(SLIDES)}</span></footer></section>"
pathlib.Path(__file__).with_name("deck.html").write_text(f'<!doctype html><html lang="en"><meta charset="utf-8"><title>ASHA Vaani pitch deck</title><style>{CSS}</style><body>{body}</body></html>')
