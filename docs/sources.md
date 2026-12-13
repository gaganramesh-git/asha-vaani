# Sources — ASHA Vaani deck

Checked 30 Nov 2026. Sources behind the pitch deck. Numbers we worked out ourselves are labelled `(estimate)`.

| Fact as used in the deck | Number | Source link | Data year |
|---|---|---|---|
| ASHAs in India | 10.40 lakh+ | https://www.newkerala.com/news/a/over-1040-lakh-ashas-1058-lakh-anganwadi-workers-427.htm (IANS, citing a Government of India factsheet, 20 Sep 2026) | 2026 |
| Growth in ASHAs in position | 6.9 lakh (2010) → 9.8 lakh (2020) | https://www.nhsrcindia.org/sites/default/files/2022-07/Annual%20ASHA%20Update%202020-21.pdf (NHSRC Annual ASHA Update, Chapter 2 summary) | 2010–2020 |
| Selection norm: about 1 ASHA per 1,000 rural people | 1 : 1,000 | Same NHSRC report, section "Population density per ASHA": "majority of the states have one ASHA for 1,000 population or less". Also: https://rsdebate.nic.in/bitstream/123456789/759230/1/PQ_267_18032025_U2044_p400_p403.pdf (Rajya Sabha reply, 18 Mar 2025 — link now redirects, see notes) | 2020-21 / 2025 |
| Actual rural coverage | 1 ASHA per 979 people (national average) | Same NHSRC report: "about one ASHA per 979 population" (NCP projection for 2020-21) | 2020-21 |
| Karnataka crude birth rate | 16.2 per 1,000 people | https://thesouthfirst.com/news/south-indias-fertility-rates-plummet-below-replacement-levels-new-data-shows (South First, 12 May 2025, reporting SRS 2021) | 2021 |
| ASHAs record the same visit twice (app + paper) | qualitative | https://newlinesmag.com/reportage/indias-digital-health-push-is-overworking-its-front-line-women/ (New Lines, 31 Mar 2026): "Now we do everything twice — once online, and again on paper" | 2026 |
| ASHAs pay for their own phones and data | qualitative | Same New Lines article: "Most front-line workers spend their own money on phones and internet data plans" | 2026 |
| Haryana ASHAs protested a location-tracking app | 20,000+ | Same New Lines article: "over 20,000 ASHAs protested", June 2021, app "MDM360 Shield" with a location tracker | 2021 |
| Incentive payment delay (Khunti, Jharkhand) | average 3 months; often 6 months to 1 year | https://globalcenters.columbia.edu/sites/default/files/content/Mumbai/Publications/Sahhiya%20(ASHA)%20Incentivization-Khunti%20Jharkhand.pdf (Columbia Global Centers, study Sept 2014): "Average delay is 3 months and in many cases it is greater than 6 months to 1 year" | 2014 |
| Chrome speech recognition sends audio to Google's servers; needs internet | — | https://www.twilio.com/en-us/blog/speech-recognition-browser-web-speech-api (Twilio, 9 Feb 2020): "Chrome currently takes the audio and sends it to Google's servers". General statement (current): https://developer.mozilla.org/docs/Web/API/Web_Speech_API/Using_the_Web_Speech_API — "your audio might be sent to a server-based recognition service" | 2020 / current |
| Browser on-device speech option exists | `processLocally = true` (needs a one-time language pack) | https://developer.mozilla.org/docs/Web/API/Web_Speech_API/Using_the_Web_Speech_API | current |
| Wispr Flow API is approved access only | — | https://api-docs.wisprflow.ai/quickstart: "Flow API is only available by exclusive access"; organisation must be approved | 2026 |
| Wispr Flow API is usage-billed | — | https://api-docs.wisprflow.ai/ (Usage & billing page): "All models are charged based on usage tokens" | 2026 |
| Wispr Flow API custom vocabulary | `context.dictionary_context` (list of names/words) | https://api-docs.wisprflow.ai/ (Request schema page) | 2026 |
| Hackathon gives participants Wispr Flow Pro, not API keys | 1 month Flow Pro (Round 1) | https://hackos.scaler.com/wispr/ | 2026 |
| Bhashini offers Hindi speech-to-text (ASR) to developers | language code `hi`; ASR-only pipelines | https://bhashini.gitbook.io/bhashini-apis/ | current |
| Bhashini access: register, get API key + User ID | up to 5 keys per integrator | https://bhashini.gitbook.io/bhashini-apis/pre-requisites-and-onboarding (register at https://bhashini.gov.in/ulca/user/register) | current |
| Bhashini cost: proof-of-concept use; paid plans for production | — | https://bhashini.gitbook.io/bhashini-apis/: "Usage of these APIs shall be for the purposes of PoC only" | current |
| Existing voice-to-form tool for ASHAs (Sakhi), not deployed | — | https://dev.to/tushar9802/building-sakhi-hindi-voice-to-form-for-indias-asha-workers-solo-in-six-weeks-2685 | checked 30 Nov 2026 |
| ASHABot answers ASHAs' questions | — | https://www.microsoft.com/en-us/research/?p=1141120 | checked 30 Nov 2026 |
| Google paid speech to text, base rate | about $0.016 per minute | https://cloud.google.com/speech-to-text/pricing/ | checked 30 Nov 2026 |
| Paid speech cost per ASHA | about $2 a month | (estimate) 5 one-minute visits a day × 25 days × $0.016 | — |
| Pilot block size | ≈150 ASHAs | (estimate) — a typical rural block, our assumption | — |
| Pilot population | ≈1.5 lakh people | (estimate) 150 ASHAs × 1,000-per-ASHA norm | — |
| Pilot births per year | ≈2,400 | (estimate) 1.5 lakh × 16.2 / 1,000 (Karnataka state-wide rate; rural rate may differ) | — |
| Newborn home visits (HBNC) | days 3, 7, 14, 21, 28, 42 | https://hbnc-hbyc.mohfw.gov.in/about/hbnc | current |

## Danger symptoms said in words (`public/symptoms.js`, checked 12 Dec 2026)

| Symptom | Source |
|---|---|
| Mother: bleeding, headache, blurred vision, swelling of face or hands, fever (100.4 F or more), belly pain, trouble breathing, baby moving less, fluid leaking, dizziness or fainting, chest pain or fast-beating heart | CDC, Urgent Maternal Warning Signs (15 May 2024): https://www.cdc.gov/hearher/maternal-warning-signs/index.html |
| Fits | WHO, Pre-eclampsia ("eclampsia (seizures)"): https://www.who.int/news-room/fact-sheets/detail/pre-eclampsia ; WHO newborn page below ("fits or convulsions") |
| Newborn: feeding problems, reduced activity, difficult breathing, fever, fits, feels cold | WHO, Newborn mortality (14 Mar 2024): https://www.who.int/news-room/fact-sheets/detail/newborn-mortality |
| Newborn: yellow skin | NOT FULLY VERIFIED: seen only in a search summary of the Health Ministry's ASHA job aid; the file itself did not open |
| Cough with blood | WHO, Tuberculosis: https://www.who.int/news-room/fact-sheets/detail/tuberculosis |
| High BP after delivery, up to 6 weeks; 140/90 | CDC: https://www.cdc.gov/high-blood-pressure/about/high-blood-pressure-during-pregnancy.html |

- The Health Ministry's MCP card and ASHA modules did not open or were too large to read, so these are CDC and WHO lists. A medical officer should check them against Indian guidance.
- We flag any headache or belly pain in pregnancy unless she says "mild"; CDC and WHO say "severe". This errs towards referring.
- Swelling elsewhere, vomiting, a plain cough, pale skin, anaemia without an Hb number, loose motions, itching or rash, weakness, back or body pain, burning urine, no appetite, weight loss, night sweats, a cold, and anything in her own words are written down and read back, but are not flagged as danger signs: the lists above do not name them as urgent. The app asks whether to refer to the ANM, and the ASHA decides.

## Verification notes (read before using a number)

- **Karnataka birth rate is 16.2, not 16.5.** The South First article says 16.2 (SRS 2021). Our earlier brief said 16.5; that number is not in the source. Births estimate changed from ≈2,500 to ≈2,400.
- **Incentive delay:** the brief said "up to 6–7 months". The study actually says average 3 months, and often 6 months to 1 year. It is a small 2014 study of one district — always say "2014 Jharkhand study".
- **Haryana protest:** the source is a union leader quoted in New Lines. The same article says Haryana has "over 20,000 ASHA workers", so "20,000+" may be the whole workforce. Say "ASHA unions in Haryana" if asked.
- **Rajya Sabha PDF** redirected to a generic sansad.in page on 30 Nov 2026 and could not be read. The 1:1,000 norm is therefore cited from the NHSRC report, which is readable.
- **Chrome → Google servers:** Google's own blog doesn't state it; the clearest statement is Twilio (2020). MDN (current) says it depends on the browser. Chrome now also has an on-device option, which is a future fallback for us.
- **Wispr API and Hindi:** the docs say "100+ languages" but don't list Hindi by name. Don't claim Wispr API supports Hindi.
- **Bhashini:** free use is stated only as "PoC". Pricing for production is not published. No endpoint or Hindi pipeline ID tested.
