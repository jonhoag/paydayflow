# PaydayFlow UI style guide

Written by Claude and Gemini together from the code at main a581e13; approved by Jon 2026-12-19 with the decisions in section 11. Visual version: `docs/style-examples.html` (open it from a checkout; it loads `../tailwind.css`). Invented names only (Amelia, Kim).

**Every new or changed screen follows this guide.** If something new does not fit, change the guide in the same PR (and say so in the reviews), rather than inventing a one-off look.

How to read it: sections 1-8 say what the app does and the rule. **Section 9 is "Rules for new code"**: where the app mostly agrees with itself, the default for anything new. Existing code that breaks a default is listed in "Known exceptions" for a later tidy-up; do not copy it. Section 11 records Jon's decisions.

Short names: `idx` = index.html, `app` = app.js. Line numbers are approximate and drift; search for the name. Classes are Tailwind and **pre-built**: a class no site file uses is not in `tailwind.css`. Run `node build-css.js` after adding one (for example `dark:hover:text-slate-200` is not built today).

## 1. Principles

1. **Plain words, UK spelling.** Short sentences, no jargon ("Money in", "Money out", "Still owed"). Straight quotes; the ellipsis is the single character `…`, never `...`.
2. **Money first.** The figure is the biggest thing in a row or sheet, `tabular-nums`, never wraps.
3. **Calm.** No badges, counters or red dots. Status is the colour of an icon (sync button), a plain line of words, or an Undo toast. Only failures are red.
4. **Nothing jumps when a choice changes.** A choice may change colour, never size or position: same border and weight on and off, equal-width columns, reserved lines (`#whoLine` keeps 44px, invisible not hidden). `tests/ui/steady-buttons.test.js` measures this. A row that scrolls sideways stays where it was scrolled to, and a list keeps its order while you type. What a choice opens must not stay hidden below the Save button: bring it into sight (`showSplitBox`: `scrollIntoView` with `block: 'nearest'` and `scrollMotion()`).
5. **One look per job.** One pick-one look, one primary button, one toast, one row shape. Reuse the constant; do not restyle.
6. **Ask before surprising.** A destructive or large change asks one plain question first, in one sentence.
7. **Forgiving.** Deletes and corrections offer Undo for 9 s rather than a confirm sheet where possible.

## 2. Colour

Neutrals are Tailwind **slate**. Brand = **emerald**. **Rose** = errors, destructive, and money out only where it is a warning. **Amber** = careful / temporary (What if, waiting to send, the over-£100 question). Nothing else, bar the one-off bill's icon; a monthly bill's is slate (`billKindTone`).

| Job | Light | Dark | Where |
|---|---|---|---|
| Page | `bg-[#F4F7FA]` | `dark:bg-[#0B0F19]` | body |
| Card / sheet / header | `bg-white` (header `/95` + blur) | `dark:bg-slate-900` | sheets, header |
| Inset panel / field (on a sheet) | `bg-slate-50 border-slate-200` | `dark:bg-slate-800 dark:border-slate-700` | fields, panels |
| Input **inside** an inset panel | `bg-white` | `dark:bg-slate-900` | `#personalMine`, so it stands out from the panel |
| Pick-one track | `bg-slate-100` | `dark:bg-slate-800` | `PICKED` comment |
| Body text | `text-slate-800` | `dark:text-slate-100` | body |
| Titles, strong | `text-slate-900` | `dark:text-white` | h3 |
| Secondary text, labels, captions | `text-slate-500` | `dark:text-slate-400` | labels |
| Quiet-but-readable note | `text-slate-700` | `dark:text-slate-200` | sheet notes |
| Divider | `border-slate-100` rows, `border-slate-200` panels | `dark:border-slate-800/70`, `dark:border-slate-700` | lists |
| Money in / link | `text-emerald-600` | `dark:text-emerald-400` | `moneyTone` |
| Money out (plain, lists) | `text-slate-900` | `dark:text-white` | `moneyTone`: not red on Activity and Bills |
| Money out as warning ("you owe", Owed net) | `text-rose-600` | `dark:text-rose-400` | `amtTone` |
| Error line under a box | `text-rose-700` | `dark:text-rose-400` | `…Err` paragraphs |
| Picked option | `bg-emerald-500/15 ring-1 ring-inset ring-emerald-500/70 text-emerald-800` | `dark:text-emerald-300` | `PICKED` |
| Not picked | `text-slate-600` | `dark:text-slate-400` | `UNPICKED` |
| Primary button | `bg-emerald-500 hover:bg-emerald-400 text-slate-950` | same | one per sheet |
| Destructive tint | `bg-rose-500/10 text-rose-700` | `dark:text-rose-400` | Delete |
| Destructive solid (final confirm only) | `bg-rose-600 text-white` | same | Delete anyway |
| Caution (`CAREFUL`; `CAREFUL_BOX` keeps the words' own colours) | `bg-amber-500/10 border border-amber-500/60 text-amber-700` | `dark:text-amber-300` | question box, waiting banner, What if chip, badge and hint, Moving to Marcus box |
| Hero ("Money Left") | `bg-emerald-50 border-emerald-200 text-emerald-950` | `dark:bg-[#0E1E1A] dark:border-emerald-900 dark:text-emerald-50` | home |
| Parts of a month's money (`MONEY_PARTS`: Spending's bars, strip and keys) | saved `bg-emerald-500`, cards `bg-slate-500`, mortgage and bills `bg-slate-300` | saved same, cards `dark:bg-slate-400`, mortgage and bills `dark:bg-slate-600` | always in that order, saved at the bottom or left |

Rules:
- **Solid green is for action buttons only** (Save, Pay, Create month, the bottom-bar plus). A chosen option in a pick-one row is soft `PICKED`, never solid (a test asserts it). Inside a sheet with a primary button, a chosen big card uses the outline `PICK_ON`, so the button stays the one solid green thing.
- Every light colour has its `dark:` pair. The screen tests run both schemes.
- Money direction: green = in, plain strong text = out in lists, rose only where out is a warning. No third scheme.
- Bank/card marks (`ACCOUNT_CARDS`) and person avatars (`PERSON_COLOURS`) have fixed colours of their own. Do not reuse them for UI.

## 3. Type

Font **Inter**, self-hosted, 400-700; fallback `system-ui`.

| Use | Classes |
|---|---|
| Sheet title | `text-sm font-bold text-slate-900 dark:text-white` |
| Field label | `text-xs font-medium text-slate-500 dark:text-slate-400 block mb-1` |
| Body / list rows | `text-sm` (names `font-medium`, figures `font-semibold`) |
| Caption, hints, small buttons | `text-xs` (the most used size) |
| Row sub-line (Activity day) | `text-[11px] leading-[14px] font-medium text-slate-500` |
| Card-sheet explanation | `text-[13px] leading-snug` |
| Amount box / big balance in a sheet | `text-[28px] leading-9 tabular-nums font-bold` |
| Hero figure | `text-4xl font-semibold tracking-tight tabular-nums` |
| Tile figure | `kpi-figure` (clamp 16-20px) `font-semibold tracking-tight` |
| Section caps label | `text-xs font-semibold uppercase tracking-wider` |

- **Every £ figure is `tabular-nums`**, plus `whitespace-nowrap` beside a label.
- **Labels must not wrap at 344px.** Pick-one and sheet buttons carry `whitespace-nowrap`; a long variable label (a name) goes in its own `truncate` / `min-w-0` span, with a shorter wording tried first (the Half label).
- Row names: `truncate` on a `min-w-0` flex child. Notes may wrap (`leading-snug`), never inside a button.
- Weights: 700 titles, buttons, amount box; 600 figures, picked chips, small links; 500 names, labels; 400 otherwise. No 800/900, no italics.

## 4. Spacing, radius, touch targets

- **Touch target 44px minimum** on phones. `min-h-[44px]`, or the `.hit` class, which adds an invisible 44x44 area round a smaller control. Where 44px would reach a neighbour use `hit-36` / `hit-32`. Two controls stacked closer than that (the Owed links, when they wrap) use `min-h-[44px]` instead. `hitAreas` (tests/lib/ui.js) fails a button under 44x44 or one covered by a neighbour.
- **Desktop may be smaller** (11(f)): controls that only show at `lg:` with a mouse may be 32-36px. Anything a phone also shows keeps 44px.
- **`.hit` is clipped by `overflow-hidden` / `overflow-x-auto` parents** (its invisible area is a pseudo-element). Pad the parent (as `.chip-row` does) or the extra area is cut off.
- **Radius.** Sheet `rounded-t-3xl sm:rounded-2xl`; cards, fields, big buttons, tracks `rounded-xl`; options in a track, rows, icon buttons `rounded-lg`; pills and tick circles `rounded-full`. `rounded-md` only on tiny inline chips.
- **Borders.** 1px; `border-slate-200 dark:border-slate-700` on fields and panels; `dark:border-slate-800` on sheets and cards sitting on slate-900. Text-box focus: `focus:outline-none focus:border-emerald-500` (no ring).
- **Widths tested:** 344 (hard floor: nothing wraps or clips), 400, 411 (folded Fold), 720/749 (unfolded), 1280. Phone = under 1024px (`lg:` is desktop); `sm:` (640px) turns a bottom sheet into a centred one. Unfolded Fold (touch, 700-1023px, at least 7:8 wide:tall) gets a one-row hero.
- **Bottom bar:** `fixed bottom-0 lg:hidden`, bottom padding `calc(0.375rem + env(safe-area-inset-bottom))`; body has `pb-20 lg:pb-0`. Toasts sit at `bottom-24 lg:bottom-6`.
- **Sheet width** `max-w-md`, except Spending's Year side (`yr-wide`).

## 5. Components

### 5.1 Bottom sheet
Every sheet is this wrapper (copy it, do not retype):
```
<div id="xModal" class="kb-sheet hidden fixed inset-0 z-50 bg-slate-900/60 flex items-end sm:items-center justify-center p-0 sm:p-4">
  <div role="dialog" aria-modal="true" aria-labelledby="xTitle" class="bg-white dark:bg-slate-900 w-full max-w-md rounded-t-3xl sm:rounded-2xl p-5 space-y-3.5 shadow-2xl border border-slate-200 dark:border-slate-800">
    <div class="flex items-center justify-between"><h3 id="xTitle" class="text-sm font-bold text-slate-900 dark:text-white">Title</h3>
      <button type="button" data-action="closeX" aria-label="Close" class="hit w-10 h-10 -mr-2 inline-flex items-center justify-center rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 text-lg font-bold">✕</button></div>
    ...fields...
    <div class="sheet-foot"><button type="button" data-action="submitX" class="...primary...">Save</button></div>
  </div>
</div>
```
- **Header:** title left (a bank logo may come first, in `inline-flex items-center gap-2`), close `✕` right. A sheet with a tab row (Spending) puts the close at the end of that row and a `sr-only` h3.
- **Registration.** A new sheet needs: `kb-sheet`, an entry in `SHEETS` (topmost first; a test checks the two match), an open function that removes `hidden` then focuses, a close function. Back, Escape and the history step come from `SHEETS` / `closeTopSheet`; add no listeners of your own.
- **Keyboard.** `.kb-sheet.fixed` ends where the keyboard starts (`--kb`, set by `followKeyboard`); a tall sheet scrolls. Never size a sheet in `vh` yourself.
- **`.sheet-foot` must be a direct child of the dialog.** The rules `.kb-sheet > div:has(> .sheet-foot)` (no bottom padding, scroll padding so a focused box is not hidden) and `background: inherit` only work for a direct child. Put tab panels and forms above it, not round it.
- **Primary button strip:** the main button in `<div class="sheet-foot">`; it sticks to the bottom of a tall sheet. Two buttons: `sheet-foot flex gap-2`, main button `flex-1`.
- **Backdrop tap.** Read-only or small sheets with nothing to type close on a backdrop tap (`data-action="closeX" data-backdrop` on the outer div): Spending, Sign out, Not sent. **Any sheet with a box to type in never does** (Add, Edit, Bill, Start new month, Account, Refund, Pay, Name paid, Delete ask): a stray tap must not lose typed figures.
- **Stacking.** A second sheet over the first uses `z-[60]` and comes first in `SHEETS`.
- **Focus on open** (11(g)). A sheet for something new (Add, Pay, Refund, Name paid, a bank figure): focus the amount box so the keypad comes up. A sheet that edits or reviews what exists (Edit spend, Bill form for an existing bill, Start new month, Spending, Fingerprint, Sign out, Not sent): focus nothing to type, so the keypad stays down; the sheet itself takes focus: call `focusSheet(id)`, which needs `tabindex="-1"` and `outline-none` on the dialog. A question: focus the safe answer. On desktop, Tab stays in the top sheet and focus goes back to the opener on close (11(e)); that is done once from `SHEETS`, so a new sheet needs nothing more.
- **Tabs inside a sheet.** A two-way pick-one row under the title, `role="group" aria-label`, drawn with `markToggle` (5.2). Panels are `hidden` toggled with the same `space-y-3.5`; the sheet keeps its height so it does not jump.

### 5.2 Pick-one rows (segmented / toggles)
One look everywhere. **Track** (markup): `grid grid-cols-N gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl text-xs font-semibold`. Options are bare text (`UNPICKED`); the chosen one is `PICKED`.

| Constant | Use |
|---|---|
| `PICKED` / `UNPICKED` | the chosen / every other option, always |
| `TOGGLE_ON/OFF` | `min-h-[44px] rounded-lg` + above: sheet buttons, full height |
| `SEG_ON/OFF` (`_TIGHT`: `px-2`) | `hit px-3 py-1 rounded-lg` + above: small switch in a box (Owed, Spending) |
| `WHO_SEG_ON/OFF` | TOGGLE + `px-1.5 truncate`: Who's paying (three equal thirds) |
| `BILL_CHIP_ON/OFF` | `hit shrink-0 whitespace-nowrap px-2.5 py-1 rounded-lg` + above: Bills filter |
| `PICK_ON/OFF` | outline cards: a pick-one list of big rows (Paid from) |

- **`markChoice(prefix, keys, chosen, on, off)` replaces `className` wholesale.** Any class the button had in the HTML (`whitespace-nowrap`, `px-1.5`, `truncate`) is wiped on the first call. Put **every** class, layout ones included, into the `on` and `off` strings (`TOGGLE_ON + ' whitespace-nowrap'`). `on` may be a function of the key.
- **`markToggle(prefix, keys, chosen)`** = `markChoice` with `TOGGLE_ON/OFF`. Use it for a plain two- or three-way sheet toggle.
- `markChoice` also sets `aria-pressed` (buttons) or `aria-checked` (`role="radio"`). Radio group = `role="radiogroup"` + `aria-labelledby`; toggle group = `role="group"`.
- The HTML must carry the same strings as the constants before JS runs (the Apps Script page); steady-buttons.test.js compares them. Change `PICKED`, change idx, re-run it.
- Exactly one option chosen; chosen and not chosen are the same size. Add a new group's ids to `groups` in steady-buttons.test.js.

### 5.3 Buttons

| Kind | Classes |
|---|---|
| **Primary** (one per sheet, in `.sheet-foot`) | `w-full min-h-[44px] rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-sm transition` (+ `disabled:opacity-50`). Ready while the form is empty: tapped too soon it says what is missing. Dimmed only while a line on the sheet already says why, or while it is busy |
| **Secondary** | grey fill (11(c)), `SECONDARY` = `bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100 font-bold` + the size classes (`min-h-[44px] px-4 rounded-xl text-xs` or `text-sm`): Check it, Cancel, Test it now, ＋ Add bill, Change amounts. On an inset panel (`bg-slate-50 dark:bg-slate-800`), where that fill would vanish, use `SECONDARY_INSET` (`bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700`): the Half card button, Send again |
| **Outline green** (optional extra step in a card) | `w-full min-h-[44px] rounded-xl border border-emerald-500/60 text-emerald-600 dark:text-emerald-400 font-bold text-sm` |
| **Destructive** (opens a question) | `min-h-[44px] px-4 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-700 dark:text-rose-400 font-bold text-xs transition` |
| **Destructive confirm** (second step only) | `min-h-[44px] flex-1 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-sm` |
| **Pill** (small list action) | `PILL_GO` for a pill that does the thing (All paid back, Everyone paid, the search chip): `hit h-8 px-3 rounded-full text-xs font-semibold whitespace-nowrap border border-emerald-300 text-emerald-700 dark:border-emerald-800 dark:text-emerald-300`; `PILL_QUIET` for a quiet one (Undo, Details, Stop): same size, `bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200` |
| **Text link-button** | `h-9 inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 hover:underline dark:text-emerald-300` |
| **Tick** (paid / paid back) | `TICK_BTN`: 32px circle with `hit`, a check icon, `aria-label="Mark X paid"`. Solid green tick circles that only show a choice (Paid from, Owed pay sheet, the new-month checklist) are allowed: they are marks, not buttons |
| **Show all** | `w-full h-11 text-xs font-semibold text-emerald-600 dark:text-emerald-400` |

A sheet has **one** solid green button. Destructive is rose tint first, rose solid only on the "Are you sure" step. An icon-only button has `aria-label`.

**Tap again to confirm** (Not sent Remove, fingerprint device Remove and Turn off, Sign out's buttons, Replace month): the first tap turns the same button into the armed look `ARMED` (`bg-rose-600 hover:bg-rose-500 text-white`) with words "Tap again to …" (or the plain action word where the sheet already says what it does) and keeps its size and tap area; it goes back after a few seconds. Use it only where a question sheet would be heavier than the action.

### 5.4 Form fields
- **Amount first** (what you know at the till): amount box, then words, then card/who. Amount box: `w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3.5 py-2.5 text-[28px] leading-9 tabular-nums font-bold ... focus:outline-none focus:border-emerald-500`, `type="text" inputmode="decimal" autocomplete="off" enterkeyhint="next|done" placeholder="0.00"`, label "Amount (£)". The Bill form's amount box is the same; Start new month and "Your share" use a smaller `text-sm` box.
- Text box: same colours, `min-h-[44px] rounded-xl px-3 py-2 text-sm`. Money box inside an inset panel: `min-h-[44px] rounded-lg ... pl-6`, with a `£` span, **`bg-white dark:bg-slate-900`**.
- Always a `<label for>`; a group label is a `<p id>` with `aria-labelledby` on the group.
- `data-enter="<next box or button id>"`: Enter moves on or presses the button. Last box = `enterkeyhint="done"`.
- Fill it with `boxAmount(n)`, so a saved figure always shows its pence ("14.20", never "14.2"). **Parse with `parseAmount` / `checkedAmount(id, needed)`**, never `parseFloat`. Money boxes are text with a decimal keypad, never `type=number`.
- **Error line:** `<p id="<boxId>Err" class="hidden mt-1 text-xs text-rose-700 dark:text-rose-400"></p>`; call `showFieldError(id, msg)` and `clearFieldError(id)` (cleared on typing). A sheet-level problem uses a rose-tint line or the sheet's own error `<p>`.
- Disabled: `disabled:opacity-50`. Checkbox: `w-5 h-5 rounded accent-emerald-500` inside a `min-h-[44px]` label.
- **Drop-down (`<select>`):** one look, the header month box: `SELECT_BOX` in a `relative` wrapper with `SELECT_ARROW` (▼) beside it; `text-xs` inside sheets.

### 5.5 Lists and rows
- **Activity row:** one `<button type="button" data-action="openEditTxForRow">` (a `<div class="opacity-60">` while saving), `tx-row w-[calc(100%+0.75rem)] text-left py-2.5 px-1.5 -mx-1.5 min-h-[48px] rounded-lg flex items-center justify-between gap-2 text-sm`. Left: bank logo, then name (`font-medium truncate`) over the day (11px caption). Right (`shrink-0`): amount `tabular-nums font-semibold whitespace-nowrap` + `moneyTone`, then `SAVING_TAG`. `aria-label="Edit <name>, <signed amount>, <card>"`. The row is the tap target: no pencil.
- **Bills row:** `py-1 flex items-center justify-between gap-2 text-sm`; name button `min-w-0 flex-1 truncate py-2`, amount, then the tick (or `SAVING_TAG`, or nothing in What if).
- **Owed row:** group header with avatar, name, net (`amtTone`, `fmtSigned`); lines indented `pl-11`, each a name, amount and tick; `pill` in the header; the person's `link` buttons share one line under the items, wrapping only for a long name (below 400px wide the row loses its `pl-11` indent, so both fit).
- **Dividers:** `divide-y divide-slate-100 dark:divide-slate-800/70` on the page; `divide-slate-200 dark:divide-slate-700` in a bordered panel.
- **Summary panel:** `rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-4 divide-y`, rows `flex items-center justify-between gap-3 py-2.5 text-sm`, label `whitespace-nowrap`, figure `font-semibold tabular-nums whitespace-nowrap`.
- **Long lists** show a preview and "Show all N" / "Show fewer" (`showMoreBtn`).
- **Names:** `displayName()` for display, `esc()` whenever text goes into HTML; or use `textContent`.

### 5.6 Tiles and cards
- **Account tile:** `pay-tile relative text-left bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 pl-4 pr-6 py-3 min-w-0`; `text-xs font-medium` caption with the bank mark; figure `kpi-figure tabular-nums whitespace-nowrap`; a `›` cue only while it opens something. Grid `grid-cols-2 min-[720px]:grid-cols-4 gap-2.5`.
- **Hero:** emerald card, `rounded-2xl p-5`, caps label, figure, one note line.
- **Inset card in a sheet:** `rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-3.5 space-y-2.5`. Caution variant: amber border + `bg-amber-500/10`.

- **Charts (Spending):** bars, never lines or rings; months along the bottom, one letter each below 380px (`yearBarsHtml`). One figure = green bars. A month's money = one bar in the three `MONEY_PARTS` colours, 2px apart, with a key above and every figure in words in the month's card below (beside it on a wide screen): colour is never the only way to tell. The month picked is at full strength, the others faded (half; 30% for the one-figure chart). The view's one big figure is `bigFigure` (`text-3xl`).

### 5.7 Toasts
One toast on screen. Use `showToast(msg, opts)` only; never draw your own.

| Kind | Call | Look |
|---|---|---|
| **Failure** | `showToast(msg, { kind: 'error' })` | `bg-rose-600 text-white`, `role="alert"` |
| **Info** | `{ kind: 'info' }` | `bg-slate-800 border border-slate-600`, `role="status"` |
| **Undo** | `offerUndo(msg, done, onUndo)` | info + green "Undo", 9 s, `keep: true` |
| **Question with an action** | `{ kind: 'info', actionLabel, actionIcon, duration: 9000, keep: true, cut: [from,to] }` | info + action |
| **Update** | `{ kind: 'info', actionLabel: 'Reload', duration: 15000 }` | |

- **Always pass `kind`.** The code only checks for `'info'`; anything else (including no kind) is the red failure look, so a forgotten `kind` turns a "Done" into an apparent failure.
- Default 6 s; Undo/offer 9 s. `keep: true` toasts are put aside, not lost, when a newer one covers them. Messages are masked for Pub mode as drawn.
- Words: past tense for done ("Added a £2.31 correction"), "Couldn't …" then what to do for failures. One short sentence. `cut` truncates only a name inside the sentence.
- Position `bottom-24 lg:bottom-6`, `z-[100000]`, `max-w-sm w-[90%]`; message `flex-1 text-left`, action button `h-9 px-2.5` with `hit`.

### 5.8 Empty, loading, saving, notes
- **Empty list:** `emptyRow(text, pad)`: centred `text-xs text-slate-500` with a green check, for a list that is all done ("All clear"). Never had anything in it, or nothing yet: `quietRow(text)`, plain words, no check ("No bills yet"). Loading: same row, "Loading…". No match: `<p class="py-3 text-sm text-slate-500 dark:text-slate-400 text-center">`.
- **Saving tag:** `SAVING_TAG` ("saving…", lower case, `text-xs text-slate-500`) where the row's buttons will be; the row is `opacity-60` and not tappable. Never a spinner.
- **Info note in a sheet:** `px-1 text-xs font-medium text-slate-700 dark:text-slate-200 leading-snug`. Hint under a field: `mt-1 px-1 text-xs text-slate-500 dark:text-slate-400 leading-snug`. A "can't do this now" line replaces the button area: not an error, not red.
- **Waiting banner** (amber, one action): `rounded-xl px-3 py-2.5 text-xs flex items-center gap-3` + `CAREFUL`; its one button (Send now) is solid amber `bg-amber-500 hover:bg-amber-400 text-slate-950`.
- **Question box:** amber box, a `text-sm font-semibold` question, two equal 44px buttons in `grid grid-cols-2 gap-2`: grey "Check it" left, green "Yes, add it" right. Bound to the figure asked about; disappears if it changes.
- **Sync status** is the sync button's colour only; any words are red and only on failure. **What if** is amber (a pill on the hero, an amber chip, a hint line); ticks are hidden while it is on.

## 6. Words

- **Buttons start with a verb, say what happens, carry the figure when there is one:** "Add a £2.31 correction", "Save spend", "Create month", "Yes, add it". Before the figure is known: "Add a correction".
- **Say what the choice means, not the mechanism:** "Money out (−)" / "Money in (+)", "Just me", "Half with Kim", "I have" / "Overdrawn".
- **Questions** are one sentence ending "?"; the answers repeat the action: "That is £130.00 away from what PaydayFlow says. Is that right?" -> "Check it" | "Yes, add it". "Delete this spend?" -> "Cancel" | "Delete anyway".
- **Errors:** say what is wrong and what to type: "Type an amount, like 12.50". Failures: "Couldn't <do it>. <what to do>." No codes, no "Error:", no blame.
- **Names:** first names only, through `displayName`. "Send what they owe" (the name is in its `aria-label`, after the visible words); "Kim paid…" (ellipsis because it opens a sheet).
- **Money:** `fmtGBP(v)` -> `£1,234.50`; minus is the real `−` (U+2212); `fmtSigned` adds `+` for money in; whole pounds only in charts and year tables (`fmtGBP0`, `fmtWhole`); `fmtGBPReal` only for what leaves the screen (the message you send). Never build `'£' + n.toFixed(2)`: it skips Pub mode.
- **Direction words:** "Money in" / "Money out" (not credit/debit). Cards: "Pay off". People: "Owed", "paid back", "You owe Kim".
- **Dates:** `dayLabel(ts, now, absolute)`: "Today", "Yesterday", then "Tue 3 Dec" (year only if not this year); 24-hour `HH:MM`; "just now", "5 min ago" (`relTime`).
- **Punctuation:** `…` not `...`; middle dot `·` between facts on one line; "£" attached to the figure; sentence case; no exclamation marks; no emoji.

## 7. Behaviour every new control needs

1. **`data-action` + an `ACTIONS` entry.** Also `data-input` / `data-change`; values via `data-arg`, `data-row`, `data-idx`, `data-person`, `data-cat`, `data-key`, `data-id`, `data-acct`. An action name not in `ACTIONS` throws, and the screen tests fail on unknown or unused actions.
   - **No `on...=` attributes in HTML** (the CSP has no `unsafe-inline`). A listener set by code (`el.onclick = …`, `addEventListener`) is allowed, as the toast's action button does, but a new control still uses `data-action`.
   - **`data-stop`**: a button inside a clickable header or row (a section header that toggles, the menu button) needs `data-stop` so the tap does not also fire the parent's action or the page's close-on-tap.
2. **Icons.** Static markup: `<span data-icon="home" data-class="w-4 h-4"></span>`, swapped for an SVG by `hydrateIcons` at load. Code that builds HTML (`innerHTML`, template strings) calls `icon(name, cls)`. A `data-icon` span written from JS after load stays blank unless you call `hydrateIcons(root)`.
3. **Tailwind is pre-built: never build class names dynamically** (`` `grid-cols-${n}` ``, `'text-' + colour`). Write each full class out (a lookup table of whole strings is fine), then run `node build-css.js`.
4. **Pub mode.** Every £ figure goes through `fmtGBP` / `fmtSigned` / `fmtGBP0` / `fmtWhole`. **Free text (names, descriptions, bill names) goes through `onScreen()`**, because a name like "£50 cash" would show the figure. Toasts are masked as drawn. Money inputs are covered by CSS because they carry `inputmode="decimal"`: keep that attribute on every money box. A sheet that draws figures when opened must redraw in `setPub`. Test: Pub on, assert no `£\d` in the text.
5. **What if mode.** Anything that writes (ticks, paid) is hidden or inert while `whatIfMode` is on.
6. **Offline / saving.** Writes go through `mutate(label, optimistic, send)` (net.js): the row appears at once with `SAVING_TAG`, an unsaved row is not tappable, a failure rolls back with a failure toast. Only a new spend may use the outbox; anything else refuses politely when offline or while rows for that account wait (show the reason in the sheet, not a toast).
7. **Dark and light.** Every colour class has its `dark:` pair. No inline `style="color:#..."` for theme colours (exceptions below).
8. **Accessibility.** `aria-label` on icon-only buttons; `aria-pressed` / `aria-checked` via `markChoice`; `aria-labelledby` on dialogs; `aria-invalid` + `aria-describedby` via `showFieldError`; `aria-expanded` on fold buttons; a row that is a button has an `aria-label` including the figure; a button repeated down a list (Undo, All paid back, Remove) names its row or person in its `aria-label`, keeping the words on it.
9. **Focus.** On open, a sheet for something new focuses the first thing to type; an edit or review sheet focuses no box (11(g)); a question focuses the safe answer. After an error, `showFieldError` focuses the box. Never leave focus on a hidden control.
10. **Motion.** Short transitions; `prefers-reduced-motion` is honoured globally. No animation that carries meaning.
11. **No badges or counts** on icons or tabs; a count may be text in a heading line ("3 ticked").
12. **Public repo.** No real names, places, account numbers or emails in markup, tests or examples. Names come from `APP_CONFIG` through `config`. Use Amelia and Kim.

## 8. Checklist for a new UI piece

1. Copy the nearest existing piece; use the constants (`PICKED`, `TOGGLE_*`, `SEG_*`, `TICK_BTN`, `SAVING_TAG`, `emptyRow`, `showToast`, `offerUndo`).
2. Sheet: wrapper as 5.1, `SHEETS` entry, open/close, focus, direct-child `sheet-foot`, backdrop decision (anything with a box: no).
3. Buttons: `type="button"`, `data-action` + `ACTIONS` entry, 44px, `aria-label` if icon-only.
4. Money: `fmtGBP*`, `tabular-nums`, `whitespace-nowrap`, `inputmode="decimal"`; free text through `onScreen`.
5. New Tailwind classes: `node build-css.js`, commit `tailwind.css`; `node build-sw.js` after any site file change.
6. Mock-up first for any new look (Now vs concept stills); Jon picks.
7. Tests (new file in `tests/ui/`, `uiSuite(body)`): open at 344 and 411 in dark and light; `lineCounts` = 1 line per label; `hitAreas` finds nothing under 44x44; position unchanged when a choice changes; pick-one ids in steady-buttons `groups`; Pub on shows no `£` digits; toast text via `toastParts`; Back closes the sheet. Prove each new test fails when the thing it checks is broken.
8. Then the usual: PR, two Claude reviews + Gemini, ask Jon before live.

## 9. Rules for new code (defaults)

Where most of the app already agrees, this is the default. Do it in new code even where an old screen differs; the differences are in "Known exceptions".

1. **Sheet spacing:** dialog `p-5 space-y-3.5`, every sheet. Field groups `space-y-2.5`, label to box `mb-1`, error `mt-1`.
2. **Track gap:** `gap-1` for every pick-one track.
3. **44px:** `min-h-[44px]` (not `h-11`, not `py-2.5`), or `hit`. Pills `h-8`, ticks `w-8 h-8` and links `h-9` keep their size but must have `hit`.
4. **Toast:** always pass `kind` (`'info'` or `'error'`); see 5.7.
5. **Close button:** `type="button"`, `hit w-10 h-10 -mr-2 ... hover:text-slate-700 dark:hover:text-slate-200`, `aria-label="Close"`.
6. **Ellipsis:** the single `…` character in text and strings, including "Checking your sheet…".
7. **Sheet title:** `text-sm font-bold` always.
8. **Sheet inputs:** `bg-slate-50 dark:bg-slate-800`, with a focus border; inputs inside an inset panel use `bg-white dark:bg-slate-900`. Money boxes in a form follow the amount box (5.4).
9. **Rose pairs:** error text `text-rose-700 dark:text-rose-400`; warning figures `text-rose-600 dark:text-rose-400`; destructive tint as 5.3.
10. **Colours:** only the palette in section 2. No indigo, no raw hex for theme colours.
11. **Saved copy of a rule in the HTML:** a class string that repeats a JS constant (the `PICKED` strings) must match it; the steady-buttons test enforces it.
12. **Questions:** focus the safe answer ("Cancel", "Check it"), never the destructive one (11(a)).
13. **Amber:** one "careful" recipe for anything new: `bg-amber-500/10 border border-amber-500/60 text-amber-700 dark:text-amber-300` (11(b)).
14. **Secondary buttons:** grey fill (11(c)).
15. **Backdrop:** a sheet with any box to type in never closes on a backdrop tap (11(d)).
16. **Focus on desktop:** a sheet keeps Tab inside it while open and puts focus back on the control that opened it when it closes (11(e)). Phones are unaffected.

## 10. Known exceptions (tidy up later; do not copy)

Line numbers approximate.

- Raw hex: sync button, `.sidebar` dark `#1E2631` (idx ~34). The sign-in lock screen is always dark on purpose and keeps its inline colours (not an exception to fix).
- Start new month: pay box `text-emerald-500`.
- `#passkeyModal` has no backdrop close (no inputs; fine, but not listed in 5.1).
- Sub-44px targets: close button 40px (relies on `.hit`); person chips in `renderPersonChips` have only `hit-28` (28px), because the Split equally button sits just above them; `hit-28` is for that row only.
- Hard-coded picked classes in idx (`dir_*`, Spending tabs) repeat `PICKED`; a test keeps them honest.

## 11. Decided by Jon (2026-12-19)

(a) **Delete ask focus:** focus "Cancel" (the safe answer), as the over-£100 question focuses "Check it".
(b) **Amber:** one "careful" style for the question box, the waiting banner and the What if chip (rule 9.13).
(c) **Secondary button:** grey fill, not outline.
(d) **Backdrop:** any sheet with a box to type in never closes on a backdrop tap (the Name paid sheet was fixed in PR 86).
(e) **Desktop focus:** sheets keep Tab inside while open and return focus to the opener on close; phones unaffected.

Decided by Jon (2026-12-20):

(f) **Desktop sizes:** desktop-only controls (sidebar, desktop header icons) may be smaller than 44px; a larger screen and a mouse need less.
(g) **No keypad on edit:** opening something to edit or review does not put the cursor in a box; only sheets for something new do.

All of (a) to (g) are now followed by the existing screens (style batches S1-S3, 2026-12-20/21).
