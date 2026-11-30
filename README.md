# MISMO Business Glossary

Two related things live in this repository:

- **`index.html`** — the public glossary browse page (redesigned Sept 2026, in the Summit HQ
  look). Since 13 Nov 2026 its code is `src/glossary.js` and `src/glossary.css`, built into the files that both
  this page and mismo.org's Glossary page load (see `docs/embed.md`); at go-live this page forwards to
  www.mismo.org/glossary. Search, an A–Z index, and a "Narrow the list" panel with a drop-down and a
  definition for each classification (term type, focus area, source). Under the search it
  shows the latest version's stage and date, which the console sets when a version is
  published (`meta.stage`: `final` or `comment-period`, `meta.published`, and the version
  number in `meta.label`, e.g. `2026.01`). Links to terms are `#slug`, as before.
- **`console/index.html`** — the management console. An admin tool that replaces the
  current CSV-with-an-`Action`-column upload process with real validation, staged
  review, vocabulary governance, and a draft/release cycle. Redesigned Sept 2026 in the
  Summit HQ layout: a sections rail, the terms list with the editor beside it, and pages
  instead of pop-ups. Publishing asks for the version number (2026.01), whether it is out
  for a 30-Day Comment Period or Final, and the Version History wording, which the publisher
  approves. The Versions page downloads each version's change-set, its whole glossary as a
  CSV, and its Excel release workbook (Comment or Final, named
  `Business Glossary Release_MM.DD.YY_Final.xlsx` / `_Comment.xlsx`), and logs each workbook
  made. The workbook is rebuilt from the files the version published, in the layout of the
  2026.01 workbook: Disclaimer Language, Cover, Table of Contents, Version History (one
  colour per version), Change Detail (what changed in that publish),
  Clean Glossary, Term Type, Source Attribution and Focus Area.
- **`console-classic/index.html`** — the previous console, kept for its guided tour and
  recovery tools (revert to baseline, load an official export). The new console's data
  layer is copied from it unchanged, so both share one local store and one draft file.

This is a **standalone project**. It is not part of the MISMO Initiative Hub and does
not share that project's data or design system.

## Status

| Piece | State |
| --- | --- |
| Public page | Reads `data/glossary.json` and renders all 8,397 terms. Search, A–Z jump, faceted filtering, shareable permalinks. |
| Console | Working. Carries the full 8,397-term baseline embedded in the file. |
| Data files | Extracted and validated. `data/glossary.json` holds all 8,397 terms. |
| Hosting | Live on GitHub Pages. Moving to AWS at **glossary.mismo.org** — see `docs/deployment.md`. |
| Editing | The console reads and writes this repository. Publishing commits `data/glossary.json`; the draft saves daily to `.console/draft.json`. See `docs/console.md`. |

## Layout

```
index.html              standalone public page: mounts the built glossary
embed.js                the loader mismo.org's Glossary page loads (stable address)
src/
  glossary.js           the public glossary's code
  glossary.css          its styles (scoped to #mm-glossary when built)
data/
  glossary.json         all 8,397 terms, one per line
  reference.json        focus area / term type / source descriptions
console/
  index.html            management console
console-classic/
  index.html            the previous console, same draft as console/
console-next/
  index.html            forwards the Sept 2026 preview address to console/
.console/
  draft.json            work in progress, saved daily by the console
docs/
  console.md            running the console, one-time setup, recovery
  saving-pattern.md     how saving works, written for reuse elsewhere
  saving-pattern-immediate.md  the same, for an editor that publishes on save
  data-notes.md         data shape, known quirks, verified counts
  encoding.md           damaged characters, repair rules, platform test
  embed.md              the glossary on mismo.org: what the website loads, the rules, the checks
  deployment.md         hosting plan and what AWS needs to provision
tools/
  build-embed.py        builds embed.js's app files and version.json from src/
  check-embed.py        the glossary on a stand-in for mismo.org's Glossary page
  embed-test-page.html  that stand-in
  extract-data.py       regenerates data/ from a console export
  encoding-canary.csv   change-set for testing what the platform preserves
  check-encoding.py     checks a platform export against the canary
.github/workflows/
  deploy.yml            publishes on push to main
```

## Working locally

Everything is static, with no dependencies. The public page has one build step, which the deploy runs on every
push: `python3 tools/build-embed.py` writes the files `index.html` and mismo.org load (`version.json` and
`app-*.js`/`.css`, ignored by git). Run it before opening the public page locally.

The console opens directly from disk: double-click `console/index.html`. It embeds its
own baseline precisely so it works over `file://`, where `fetch()` is blocked.

The public page needs a local server, since `fetch()` does not work from `file://`:

```bash
python3 tools/build-embed.py && python3 -m http.server 8000
# then open http://localhost:8000
```

The test copy (CN-008): push to the `test` branch and it publishes at resources.mismo.org/glossary/test/ (the public page and the console), marked by `tools/mark-test-copy.py` so nothing saves there. When it looks right, publish in one step with `git push origin test:main`; roll back with a revert on main.

The console's Back button check (CN-033): `node tools/check-back.mjs` (headless Chromium; `BACK_JS=<path>` uses a local copy of /assets/back.js). It also fails if the page safety list refuses anything the console loads.

## Console storage

The console's working draft lives in **IndexedDB, scoped per origin**. A draft built up
at `file:///C:/Users/you/Downloads/` will **not** appear at `http://localhost:8000/` or
at a hosted URL — different origin, empty database.

Connecting the repository is what makes this safe: the draft is committed daily, so a
new machine or a new URL can pick it up with **Load from repository**. Before the
repository is connected, or to move an unsaved draft, use **Download backup** then
**Restore from backup**.

The console now needs to be served over HTTP rather than opened from disk, since it
reads `data/glossary.json` from the repository. It still carries an embedded baseline
as a fallback for working offline.

## Known work items

1. **27 terms carry damaged characters**, six of them in the term name. The console
   now detects and proposes a correction for every one; they still need approving,
   and the data regenerating afterwards. Before restoring any stripped symbols to
   the glossary, run the platform test in `docs/encoding.md` — the pipeline that
   caused this damage may still be causing it.
2. **`Data Governance &amp; Management CoP (DGM)`** — an HTML entity in the source
   data means this source does not match its own description, so those 11 terms
   cannot be filtered by source at all. Fix in the console, then re-export. See
   `docs/data-notes.md`.
3. **Every term shows "None recorded" for AKA and Related.** The baseline export has
   no column for them, so the fields are empty for all 8,397 terms. The relationship
   display works; there is simply nothing to display yet. Populating it is console
   work.
4. **Decide whether the console is hosted at all.** It has no authentication and
   contains the entire glossary. See `docs/deployment.md`.
5. **Term Type: single-value or multi-value?** Built as pipe-delimited multi-value to
   match the other two fields, but MISMO's published Term Type page states every term
   gets one and only one. Currently no row in the data uses more than one, so a revert
   is cheap. Unresolved.
6. ~~**AKA and Related have no column in the upload format.**~~ Resolved. Exports and
   change-sets now carry `Also Known As (AKA)` and `Related Terms`, written as term
   names rather than IDs so they are readable in a spreadsheet, and resolved back to
   IDs on import. Names are unique across the glossary, which is what makes that safe.
7. **Which names should carry a trademark symbol.** Needs the list of registered
   marks and the house rule for how often to mark them. See the scope note at the end
   of `docs/encoding.md`.
8. **Fonts load from Google Fonts.** If MISMO would rather not depend on a third-party
   CDN, self-host Libre Franklin. The page already falls back to `system-ui` if the
   request is blocked.

## How the public page handles 8,397 terms

Worth knowing before editing `index.html`, since several choices exist only because of
scale:

- **Rows render 60 at a time** as the reader scrolls. Building all 8,397 at once blocks
  the main thread long enough to be felt on every keystroke.
- **The rendered window is anchored.** Jumping to P renders 60 rows starting at P
  rather than the 5,200 that precede it, and the list says how many are above with a
  way back. Measured: an anchored jump is ~80ms; rendering through was ~1.6s.
- **Term bodies are built on first expand**, not up front — most are never opened.
- **Expanding mutates one row** instead of re-rendering the list, so scroll position
  and other open rows survive.
- **Reverse AKA/Related links are indexed once at load.** Computing them per row was
  quadratic.
- **Search is debounced 140ms.**
- **Permalinks are hashes** (`#escrow-analysis`), not paths, so the same file works on
  GitHub Pages, on S3 behind CloudFront, and from localhost with no rewrite rule
  configured anywhere. Slugs keep parenthetical text, because dropping it collided
  `Abatement (Rental)` with `Abatement (Tax)` — verified zero collisions across all
  8,397 terms.
