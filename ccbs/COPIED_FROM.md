# ccbs/: a copy of the Custom Character Builder System

Copied from `CAPFlyingFun/Custom-Character-Builder-System`, branch `main`, commit `523fc8c`
(2026-12-10, v0.9.93), for TOTL: Legacy v0.3.56 (Phase 5: the live body of a pregnant woman).

What was copied, unchanged: `src/`, `package.json`, `tsconfig.json`, `README.md`. Not copied: `assets-archive/`,
`docs/`, `scripts/`, `tests/`, `tools/`.

v0.3.57: the `public/` files a pregnant Mary's live body reads are copied too, from the same commit, unchanged, into
TOTL's `public/ccbs/` (12 files, about 29 MB: the files the builder asked for while her live body opened), as Galaxy
Defenders copies Char_B's. TOTL serves them itself (`./ccbs/`), so they always match this code and play offline. When
the code is updated, copy that list again from the same commit (and any new file it asks for).

Rules (as PocketForge's ccbs/ and Galaxy Defenders' Char_B):

- The builder repo is the source of truth. Nothing in this folder is edited by hand.
- TOTL reads it through the `@ccbs` alias (vite.config.ts, tsconfig.json). The builder's asset loader is pointed at TOTL's
  copy (./ccbs/) as the file is read (vite.config.ts `ccbs()`); the file on disk is not changed.
- To update: copy the same paths again from the builder's newest approved `main`, change the commit and date here, and
  check a pregnant character in TOTL (the CCBS files kept on the device are fetched again when this version changes).
