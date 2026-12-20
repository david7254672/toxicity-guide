# Toxicity app

A personal clinical reference for David, a hematologist-oncologist in BC. Pick a BC Cancer protocol, pick a toxicity, pick a grade. See what to do with each drug and how to manage it. Read HANDOFF.md before planning.

## Rules that always apply

- Never invent a dose rule, cutoff, grade definition or management step. If no source gives one, say so in the app and leave the decision to David.
- BC Cancer rules come first for dosing. Use other guidelines for grading and management.
- Every rule and management line carries a source ID from `data/sources.json` and a status.
- Read values from the actual PDF, and record the page and revision date. Do not work from web summaries or memory.
- Where sources are ambiguous or conflict, Claude picks the best reading and flags it in the app as "Claude's choice", with the reason (David, 19 Dec 2026). Don't send David item-by-item decisions. This never covers making up a rule: where no source gives one, it stays "Your call".
- Only David marks content as checked. Never set that flag yourself.
- Show unchecked content with a visible label.
- No patient data anywhere: no names, no identifiers, no saved entries, nothing in URLs, logs or storage.
- This is a separate app from Hem-Onc Calc. Do not change the calculator unless David asks for that specific change.
- Do not publish or push to a public site until David says where it should live.
- Design for a phone first: large touch targets, readable text, usable offline.
