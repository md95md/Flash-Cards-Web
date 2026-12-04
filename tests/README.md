# Browser tests

Checks the app against bad input (empty, whitespace-only, invisible characters, digits, over-long text,
broken / hostile JSON imports) and the study flow (hint, "don't know"). It runs the real `src/` code with
`firebase.js` replaced by `stub-firebase.js`, so no account or network is needed.

```powershell
python -m http.server 5173 --directory .
```

Open <http://localhost:5173/tests/harness.html>. The report appears in the panel at the bottom right and ends
with `DONE – all passed` (or the number of failures). The run takes about 40 seconds (51 checks).
