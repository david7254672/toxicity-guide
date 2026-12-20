# Toxicity app handoff

Written 19 December 2026, from a design conversation with Claude.

## The idea

In clinic, David sees a patient on a BC Cancer protocol who has a side effect. The app should tell him, in a few taps:

1. How to grade it
2. What to do with each drug in the protocol
3. How to manage it
4. Where each piece of advice came from

BC Cancer protocols cover few toxicities in detail, so the app adds other guidelines. Taste change is the test case: the protocol says nothing about it, but the app should still help.

## Decided

| Topic | Decision |
|---|---|
| App | Its own app, separate from Hem-Onc Calc |
| Why separate | David writes protocols and assesses toxicities at different times |
| Shared content | Both apps use the same protocol base |
| Links | Either app may open a page in the other |
| Dosing | BC Cancer rules where they exist |
| Grading and management | Any good guideline, not only BC Cancer |
| No rule found | The app says so and shows "Your call" |
| Use | Personal, for now |
| Links between apps | Not needed (David, 19 Dec 2026). Leave the calculator alone; it is in daily use |
| Entry points | Both: open by protocol, and search by symptom |
| Priority | Quick management answers for common problems |
| PDFs | Fetch from the BC Cancer site; it works. The calculator's copies can be older (LUAVPPPMB there is Feb 2026, the site has Nov 2026) |
| Hosting | A public GitHub repository is fine; David won't share the link (19 Dec 2026). Suggested a new repo, not the calculator's |
| Grading | CTCAE v6.0, showing the v5 grade where it differs (19 Dec 2026) |
| Coverage | Go broad, well past the first set (taste, diarrhea, nausea, fatigue, rash, neuropathy) |

## Proposed, not yet confirmed by David

- Fill the missing toxicities before adding more protocols.

## Sharing the protocol base

Suggested design. Look at the calculator's code first, then confirm it with David.

- Hem-Onc Calc stays the owner of `protocols.js` (protocol codes, drugs, doses, cycle length).
- The toxicity app holds a read-only copy, refreshed by a small sync script that records the date and reports what changed.
- Toxicity rules live in this app, keyed by the same protocol code. The calculator never needs to know about them.
- A check fails if a toxicity rule names a protocol code or drug that is missing from the shared base.
- When BC Cancer revises a protocol, its toxicity rules go back to "needs recheck".

This keeps one place to edit protocols, and neither app can break the other.

## Links between the apps

- From the calculator: a "Toxicities" link on a protocol opens this app at that protocol, for example `?protocol=LUAVPPPMB`.
- From this app: a "Doses" link opens the same protocol in the calculator.
- Pass only the protocol code. Never pass patient details, weight, labs or grades.
- If a code is not found, show the protocol list with a short message.
- Test on David's iPhone. A link from one Home Screen web app may open in the browser instead of the other installed app.

## How the data is split

| File | Holds |
|---|---|
| `data/protocol-rules.json` | Rules specific to one protocol |
| `data/class-rules.json` | Rules shared by a drug class, such as SCIMMUNE for checkpoint inhibitors |
| `data/toxicities.json` | Grading and management, independent of protocol |
| `data/drugs.json` | Side effects and incidence for each drug |
| `data/sources.json` | Titles and links |
| `data/prototype-cases.json` | What the prototype shows for each grade, 35 cases |

To build a result: take the protocol's drugs, apply the class rules, then the protocol rules, then add management from the toxicity file.

Status values: `unchecked` (has a source, not verified), `needs_source` (general knowledge), `interpretation` (worded by Claude, not by the source), `no_rule`.

The split was made by script from the prototype. A few management lines in the low counts, renal, mucositis and rash entries are still specific to LUAVPPPMB and should move to the protocol file.

## Accuracy: read this before building on the data

**Nothing here has been checked against the original PDFs.** The values came from automated extracts of web pages. Re-extract all of them.

Look hardest at these:

1. **Grade 2 neuropathy and grade 2 hearing loss** show "Consider change" for cisplatin. That wording is Claude's. The protocol only advises caution, and says cisplatin may need to stop if neuropathy is functionally important.
2. **Rash, grade 3 to 4.** SCIMMUNE says "withhold or discontinue" pembrolizumab. Its skin section gives steroids at 0.5 to 1 mg/kg/day, but its general advice for severe reactions gives 1 to 2 mg/kg/day.
3. **Pembrolizumab is missing** from the drug list for low counts, renal function, mucositis and grade 3 to 4 hearing loss. Decide what to show.
4. **Mucositis** rules name cisplatin and pemetrexed only. Check what applies with carboplatin.
5. **Hepatitis with liver metastases** has separate criteria that the prototype only mentions.
6. **CTCAE version.** Check which version, if any, the BC Cancer documents cite. In v6.0 an ANC of 0.5 to 1.0 is grade 2. In v5 it was grade 3. Dose by the protocol's ANC cutoffs, not by grade.
7. **Likely causes** are partly general knowledge.
8. **SCNAUSEA** is linked but was not opened.
9. **Pemetrexed** incidence is from Cancer Care Ontario, because the BC Cancer monograph link failed.
10. **Cisplatin** side effects came from an old search extract.

## Not covered yet

- Treatment advice for mucositis
- Constipation, dry mouth, joint pain, eye symptoms, swelling, endocrine, nephritis, infusion reactions
- Carboplatin side effects
- Every protocol other than LUAVPPPMB

## Status, 20 Dec 2026

- First working version for LUAVPPPMB: `index.html`, `app.js`, `engine.js`, `app.css`, `sw.js` (offline), data in `data/`.
- LUAVPPPMB and SCIMMUNE were re-read from the PDFs on the BC Cancer site (see `review/01-LUAVPPPMB-SCIMMUNE-check.md`). Every line carries a source page.
- David asked (19 Dec 2026) that Claude settle unclear or conflicting readings and flag them, rather than ask item by item. These show as "Claude's choice" in the app, with the reason.
- Re-read pass (20 Dec 2026): every remaining line now has a page or locator. CTCAE grades re-read from the v6.0 PDF, with the v5.0 spreadsheet used to note where v5 differs. COSTaRS and the Ontario Health dysgeusia PDF refused automated downloads, so their lines were replaced with BC Cancer sources: the nursing symptom guidelines (fatigue, anorexia, oral mucositis, neuropathy, nausea) and the Oncology Nutrition taste guideline (Aug 2005), plus SCNAUSEA. Unsourced steps for hearing loss (switch, stop, audiology) are now shown as "No rule found". Only the abstract of the ASCO neuropathy guideline has been read.
- Protocols added (20 Dec 2026), each read from the current BC Cancer PDF: BRAJACT (rev 1 Jun 2026), GIAJFFOX and GIFOLFOX (rev 1 May 2026), GIAJCAP (rev 1 Nov 2025). New pages: ANC and platelets on day 1 (for protocols with separate tables), hand-foot syndrome, joint or muscle pain, chest pain or heart symptoms. The engine now supports general rules for a grade range, count tables that take the worst band, and notes for lab pages a protocol has no table for.
- Live (20 Dec 2026): https://david7254672.github.io/toxicity-guide/ from the public repo david7254672/toxicity-guide. Source PDFs and `.claude/` are not in the repo. After changing app files, bump `VERSION` in `sw.js` so phones pick up the update.
- Tests: open `tests.html` through a local server.
- To run: `python3 -m http.server 8765` in this folder, then open http://localhost:8765. Claude's preview serves a copy from its scratch folder, because macOS blocks its Python from reading the Desktop.
- Old `class-rules.json` and `protocol-rules.json` were replaced by the new format. The originals are in `toxicity-app-handoff.zip` on the Desktop.

## Build order

1. Look at Hem-Onc Calc: the shape of `protocols.js`, the extraction skill, and how it works offline.
2. Agree the shared base and the data format with David.
3. Re-extract LUAVPPPMB and SCIMMUNE from the PDFs. Give David a short table to check: value, source page, and any difference from the prototype.
4. Build the app for that one protocol, with tests.
5. Add the links between the two apps.
6. Fill the missing toxicities.
7. Extend the calculator's extraction skill to pull dose modifications, then add David's common protocols.

## Tests to include

- Turn `prototype-cases.json` into tests only after David has checked each expected answer.
- Boundaries: CrCl 59.9, 60, 45 and 44.9. ANC 1.49 and 1.5. Platelets 99 and 100.
- Every rule has a valid source and a status.
- Every drug in a protocol appears in every result, even if only as "no rule".
- A protocol link with a valid, unknown or missing code.
- Offline use after the first load.

## Questions for David

1. Where will it live? A GitHub Pages site is normally public.
2. CTCAE v6.0 with v5 shown alongside: yes or no?
3. Which 5 to 10 protocols come first?
4. Start from the protocol or from the symptom?

## The prototype

Open `prototype/prototype.html` in any browser. Use it for the layout and flow. Its code is a design mockup, so build the real app fresh.
