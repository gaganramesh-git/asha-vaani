# Slide 1 — ASHA Vaani
Headline: Speak the visit once. Get a checked register entry.
- A voice-first visit register for India's 10.4 lakh+ ASHA health workers
- She speaks a home-visit summary in everyday Hindi-English; the app fills the register fields
- Every number is read back aloud, and any field can be corrected by voice
- Danger signs are flagged by fixed medical rules, not AI
- A running count of her visits, so incentive claims aren't missed
- Built hands-free with Wispr Flow for India Runs on Voice (Scaler × Wispr Flow)

# Slide 2 — The problem
Headline: Going digital doubled ASHAs' paperwork
- 10.4 lakh+ ASHAs go door to door tracking pregnancies, newborns, immunisation and TB
- Many now record each visit twice: once in an app, again in a paper register
- Most pay for their own phones and mobile data
- Entries are often written up later, from memory, and numbers slip
- Much of her pay is incentives for recorded work; a 2014 Jharkhand study found payments took 3 months on average, often 6 months to a year. A missed entry is missed income
- A high BP noted on paper can reach the ANM days late

# Slide 3 — The solution (how it works)
Headline: Speak once at the doorstep; get a checked record
- She taps the mic: "Sunita Devi, saat mahine pregnant, BP 140 by 90, iron tablets diye, next check-up Tuesday"
- Two Sunitas in her area? The app asks: "Ward teen wali Sunita ya ward paanch wali?"
- It reads each number back alone: "BP ek sau chalis by nabbe. Sahi hai?" She fixes one field by voice: "Nahi, BP 150 tha"
- Fixed rules flag danger: pregnant with BP 140/90 or above, Hb below 7, newborn under 2.5 kg. Red alert: "Aaj hi ANM ko refer karein"
- On save: "Is mahine aapke 12 visit ho gaye." Ask "Kal kiske paas jaana hai?" to hear tomorrow's follow-ups
- No mic, noisy street, or not Chrome? A text box runs the same flow

# Slide 4 — Who it's for and how many
Headline: 10.4 lakh+ ASHAs in India; we start with one block of about 150
- Users: ASHAs, women chosen from the village they serve; many are not comfortable typing
- India has 10.40 lakh+ ASHAs (Government factsheet, 2026), up from 6.9 lakh in 2010
- Each covers about 1,000 rural people (national average 979, 2020-21)
- Pilot: one Kannada-English block in Karnataka, about 150 ASHAs, 1.5 lakh people and 2,400 births a year (estimates: 1,000-per-ASHA norm × Karnataka birth rate of 16.2 per 1,000, SRS 2021)
- Also served: ANMs, who receive referrals sooner, and block health officers, who get same-day records

# Slide 5 — What it depends on (and what if it gets costly or stops)
Headline: Only speech-to-text sits outside our code, and it's swappable
- Speech-to-text: the Wispr Flow API when a key is set (approved access, billed by usage); otherwise Chrome's built-in recognition (free, processed on Google's servers, needs internet)
- Understanding the sentence: our own rule-based code, running in the browser. No AI model, no paid API, same result every time
- Danger flags: fixed thresholds in our code; AI never decides them
- Data: stays on her phone (browser storage). No server holds patient records
- If speech gets costly or stops, the app switches provider by itself: Wispr, then Chrome. Next options: Bhashini (Government of India, Hindi speech-to-text; free for proofs of concept, paid for production) or Chrome's on-device recognition
- If every speech service fails, the text box still runs the whole flow. The core never depends on a paid service

# Slide 6 — Launch plan
Headline: One block, three months, then district by district
- Step 1: sign-off from the block health officer. Our output matches the register format, or prints the register page, so ASHAs never write twice
- Step 2: train ASHAs at their monthly cluster meetings, through ASHA facilitators
- Step 3: run for 3 months and measure against the targets on the next slide
- Step 4: expand district by district in Karnataka, then to other language pairs (Kannada voice replies next)
- No licence or hardware cost to start: it runs in the browser on the phone she already has

# Slide 7 — How we'll know it works (metrics)
Headline: Targets for a 3-month pilot
- Under 1 minute to record a visit
- 90% or more of visits recorded the same day
- 100% of rule-matching danger signs flagged; 90% or more of flagged pregnancies referred within 24 hours
- Under 2% field errors in ANM audits
- 70% or more of ASHAs still using it weekly after 8 weeks
- 95% or more of logged visits appear in incentive claims

# Slide 8 — Risks, limits, and what's next
Headline: The biggest risk is becoming a third register
- Risk: supervisors keep demanding paper and the official app, so ASHA Vaani becomes one more place to record. Fix: block-level sign-off before launch, plus a printable register page
- Tools forced on ASHAs get rejected: over 20,000 ASHAs in Haryana protested a location-tracking app in 2021. We pilot only with their consent, and data stays on their phone
- Limits: speech recognition is weaker on strong dialects and in noise, so every number is read back; flags only catch what she says aloud. They support her judgement and never replace it
- Next: offline voice drafts, Kannada voice replies, AI for free-form speech (rules still decide danger), sync with government apps (ANMOL/RCH), logins
- Built with Wispr Flow: we built this hands-free, dictating with Wispr Flow
