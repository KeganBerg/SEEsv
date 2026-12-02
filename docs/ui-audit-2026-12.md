# ZIP Code Filler: UI audit (December 2026)

Audited page: https://keganberg.github.io/SEEsv/ (main at 84b5038), in the typed-address flow, the CSV flow, light and dark themes, at 1280px and 375px widths.

Method: the Impeccable skill's `audit` playbook (five dimensions scored 0 to 4, findings ranked P0 to P3) and its craft-floor and Operate-mode guidance, checked against WCAG 2.2 AA, the WAI-ARIA Authoring Practices tabs pattern, and the GOV.UK Design System guidance on error messages. Checks were run in headless Chromium with Playwright: screenshots, computed contrast ratios, target sizes, and scripted keyboard focus. Impeccable's own `detect` CLI could not be run in this environment, so the integrity checks were done by reading the code.

## Health score

| # | Dimension | Before | After | Key finding |
|---|---|---|---|---|
| 1 | Accessibility | 2 | 3 | Focus was lost after almost every action; empty inputs had no visible boundary |
| 2 | Performance | 3 | 4 | 888 KB ZIP list only started loading on the first click |
| 3 | Theming | 3 | 4 | Tokens and dark mode were solid; browser surfaces (checkboxes, selection, focus) were unthemed |
| 4 | Responsive | 2 | 3 | On phones the typed rows and the ZIP column scrolled off-screen |
| 5 | Implementation integrity | 3 | 4 | A header class leaked 40px of padding into step 1; mislabelled ARIA roles |
| | **Total** | **13/20 (Acceptable)** | **18/20 (Excellent)** | |

**Integrity verdict: pass.** The page is a focused, product-specific tool: one job, plain language, a restrained palette with clear status colors that pass contrast in both themes. The problems were mechanical, not a design direction issue, so this was a refinement pass that keeps the existing look.

## Findings and what changed

### P1: Major (WCAG AA failures or real difficulty)

1. **Picking a ZIP or a filter threw keyboard focus to the top of the page.** `render()` rebuilt the table and filter buttons on every change, so the focused element was destroyed. With the "Needs attention" filter on, a row you just fixed vanished under you. (WCAG 2.4.3 Focus Order.)
   *Fixed:* render remembers the focused control and restores it; rows picked from a list stay visible in "Needs attention".
2. **Focus was lost after "Get ZIP codes" / "Fill ZIP codes".** The button was disabled while loading, which drops focus to the page body, and results appeared without being announced.
   *Fixed:* the button uses `aria-busy` instead of `disabled`; focus moves to the "Review and download" heading, and a live summary announces "1 row has a ZIP. 2 rows need your attention."
3. **Empty address fields were invisible.** Inputs had a transparent border until hover, so blank rows looked like plain table cells (WCAG 1.4.11 Non-text Contrast needs 3:1 for a field's boundary).
   *Fixed:* new `--field` token gives every input a 3.2:1 (light) / 3.5:1 (dark) border, plus placeholders.
4. **On phones, the typed-address table scrolled sideways** and hid the remove buttons; in results, the ZIP column (the actual answer) was off-screen to the right. (WCAG 1.4.10 Reflow.)
   *Fixed:* under 560px each typed address becomes a two-line block (street on top, city and state below). Results now show Row, ZIP, Status first, then the address columns.
5. **Mode switcher used `role="tab"` without the rest of the tabs pattern:** no `aria-controls`, no `tabpanel`, no arrow keys. The row filters also used `role="tab"`, but they are toggles, not tabs.
   *Fixed:* full APG tabs pattern on the mode switch (roving tabindex, arrow/Home/End keys, labelled tab panels). Filters are now a labelled button group with `aria-pressed`.
6. **Errors weren't recoverable in place.** A failed ZIP list load used a blocking `alert()`; upload errors replaced the file name with no styling; the empty-form message gave no visual weight and didn't move focus.
   *Fixed:* errors show inline next to the button that caused them, in the error color, with a recovery hint ("Check your connection and try again"); an empty submit moves focus to the first field.

### P2: Minor

7. **Stray 40px gap under "Enter the addresses".** The header's `.top` class also matched the hint's `.hint.top`. *Fixed:* header renamed to `.masthead`.
8. **Input labels were "street", "city", "state" on every row**, so a screen reader heard identical labels 5+ times; the remove buttons were all "Remove row". *Fixed:* "Street, row 3", "Remove row 3", updated when rows are added or removed. Removing a row keeps focus in the table.
9. **Row numbers disagreed.** In typed mode the preview showed row 1 but the ZIP dropdown was labelled "row 2". *Fixed:* one `rowLabel()` helper for both.
10. **Download came before review.** Options and the Download button sat above the table, and nothing said that some rows were still blank. *Fixed:* order is now summary, filters, table, street lookup, download options, Download, with a note like "2 rows will have a blank or unchecked ZIP in the file."
11. **Status pills duplicated the filter buttons.** Two rows of near-identical pills. *Fixed:* one row of filters that carry counts, plus a sentence summary.
12. **The ZIP list (888 KB) loaded only on the first click.** *Fixed:* it prefetches when the browser is idle, and the load is shared so it never fetches twice.
13. **"Excel-safe ZIPs" writes `="01880"`**, which is right for Excel but wrong for databases and mail-merge tools, and the option didn't say so. *Fixed:* the hint now says to turn it off for those.
14. **"How it works" said "when you pick a Street column"**, which doesn't apply to typed mode. *Fixed:* "when a row has a street address".

### P3: Polish

15. Focus ring, checkbox color, text selection and caret now use the accent token instead of browser defaults; checkboxes are 18px.
16. The "✕" text glyph is now an SVG icon with a 32px target and a red hover state.
17. Smooth scrolling respects `prefers-reduced-motion`.
18. Download options are a real `<fieldset>` with a visible legend; table headers have `scope` and the results table has a caption.

## What was already good

- Plain, specific copy that names the job and explains the Excel leading-zero trap.
- Design tokens for every color, with a dark theme whose status colors all pass 4.5:1 (measured 6.6 to 8.1:1).
- Light-theme text contrast passes everywhere (muted text 5.9:1, status tags 4.7 to 5.8:1, primary button 6.8:1).
- Paste-from-spreadsheet support and Enter-to-move-down in the entry table.
- Status messages already used `role="status"`; landmarks (`header`, `main`) and the heading order were correct.

## Not changed (worth deciding later)

- No undo for "Clear all". It's quick to retype a few rows, but an undo toast would be kinder for long pastes.
- The Census street lookup could not be tested from this environment (census.gov is blocked here), only its UI states.
- State inputs aren't validated until you click "Get ZIP codes". Inline validation (e.g. "ZZ isn't a US state") would catch typos sooner.

## Sources

- Impeccable skill, `audit` and `craft-floor` references: https://github.com/pbakaus/impeccable
- WCAG 2.2, what's new (2.4.11, 2.5.8): https://www.w3.org/WAI/standards-guidelines/wcag/new-in-22/
- Understanding SC 2.5.8 Target Size (Minimum): https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum
- WAI-ARIA APG Tabs pattern: https://www.w3.org/WAI/ARIA/apg/patterns/tabs/
- GOV.UK Design System, error message: https://design-system.service.gov.uk/components/error-message
- GOV.UK Design System, recover from validation errors: https://design-system.service.gov.uk/patterns/validation
