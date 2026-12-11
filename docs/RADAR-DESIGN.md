# Radar design

Radar is the read-only explorer for the whole Dash network: Core blocks and transactions, the masternode network, and Dash Platform. It ships first at explorer.dashhq.org. This document sets how Radar looks and moves. `docs/ARCHITECTURE.md` owns component names, props and data flow; this document uses the same names and owns what they look like.

Radar is a dashhq product with its own frame. It loads the family tokens and components (`dashhq-tokens.css`, `dashhq-components.css`, shell 1.9.3) and the family script for the shared theme choice and the links to the other tools, but it draws its own navigation, bar and footer (§2), sets its own type (§3) and gives the family tokens its own values (`apps/web/src/styles/radar-theme.css`). What it keeps from `dashhq-lab/design/DESIGN.md`: sentence case, one amber primary per view, blue for wayfinding, status green/orange/red always with a word, sources beside figures. §15 lists every departure.

Mockups: `docs/mockups/index.html` (static HTML, live data captured 10 Nov 2026) show the first design, before the frame of §2; they are kept for the components' states. The stylesheets under `apps/web/src/styles/` are the reference implementation of every value in this file.

---

## 1. What Radar should feel like

An instrument, not a document. A visitor should see the network moving within a second of landing, recognise any entity by its shape before reading its hash, and know where every figure came from without asking.

Five ideas carry that:

1. **Three layers, three hues.** Core is Dash blue, Platform is teal, the masternode network is plate navy. Every page, badge, keyline, chart series and map disc says which layer it belongs to by colour before the words do.
2. **The frame.** A navigation column lists every page of Radar, grouped by layer, and a bar over the page leads with search. Nothing is more than one click away and nothing is hidden in a footer. The page itself is a canvas with panels on it: each panel is one subject (§5).
3. **Entities have faces.** Identities get identicons, masternodes get nodeprints, blocks and transactions get layer tiles. Chips carry them everywhere, with copy and a hover card.
4. **Sources are said once, where they apply.** Every figure's source and age can be found, but a page does not repeat them. A section says where its figures came from in **one source line** (`SourceLine`: Proof-checked, Served by DAPI, Indexed by Platform Explorer or Hyphen, Crawled by Radar, plus age) that names every source the section uses. A single figure's own source and age appear when it is hovered or focused, and a proved figure's mark opens the proof inspector. A source mark looks like an alarm only when something is wrong (§6.9).
5. **Live means visibly live.** New blocks slide in, rows flash once, the freshness dot pulses on update. Every live feed can be paused. Reduced motion keeps the information and drops the movement.

### 1.1 Home: the claim, its readouts and the map in one panel, then the layers

The home page says one thing first and lets the rest follow down the page. A visitor who stops after the first screen knows the size and health of the network; one who scrolls meets Core, then Platform, each in its own panel.

**The hero** is one panel (`.rx-hero`): the words on the left, the map filling the rest of the panel to its top, right and bottom edges, and the readouts in a strip across the panel under both. The page's order is the order it is drawn in and the order the keyboard follows: words, map, readouts, source line.

- **Words (a column of 340 to 450 px, centred on the map's height):**
  - a kicker: the live dot, the live word and the network name. Nothing else.
  - **the claim**, built from the last crawl: "2,190 masternodes answered the last crawl" (`clamp(28px, 2.7vw, 38px)`, weight 700, balanced over two lines). The number is the only part that changes.
  - one plain paragraph (15 px, `--dh-ink-2`): "That is 99.2% of the 2,207 enabled masternodes, each counted once. That’s 32 fewer than a day ago. In all 2,581 addresses answered; a node reachable on several networks counts at each."
  - the page's one amber button, "Open the map", and one secondary button, "Search Radar" with its `/` key hint. While a Core upgrade is activating, a text link to its tracker follows them.
- **Map:** the world in Equal Earth, drawn as land with its country borders (Natural Earth, simplified; the paths are a separate lazy chunk) on a sea of `--dh-sunken` that fades into the panel's ground under the words. It is at least 380 px tall and as wide as the panel leaves it, so on a desktop it is the largest thing on the first screen. One disc per place in Radar's geo data: a brand-blue disc for masternodes and a ring for other reachable nodes, radius `1.6 + √n × 0.9` (map units). **Each new Core block pings the map**: two rings in the Core blue (`--rx-core-line` mixed 30% with `--dh-ink` so they read over the discs, 2 px) leave the city of the masternode that block paid, growing from 4 to 50 map units and fading over 2.4 s, the second 0.6 s after the first; then nothing is left. The newest block pings once when the page opens. With reduced motion no ping is drawn at all. A payee Radar's list cannot place (not listed, or masternodes in different cities sharing the payout address) gives no ping. **Nothing else floats over the map**: a place's name and count are in the disc's tooltip, a text list of the top places stands in for the map for screen readers, and a one-line key sits under the map in 12.5 px `--dh-ink-2`.
- **Readouts:** under a 1 px rule, **six readouts** in one row across the panel (3 × 2 from 1023 px down, 2 × 3 on a phone). Each is a label (13 px, `--dh-ink-2`), a value (23 px, weight 650) and at most one note (12.5 px), with a 1 px `--dh-line` rule on its left. The first three are the layers: masternodes answering (a 3 px rule and the value in the status colour: good from 98%, warn from 90%, bad below), Core block height (ChainLocked once two sources agree, and the block's age), Platform block height (epoch and blocks in). The next three are the census: evonodes, countries, PoSe-banned. Every readout is a link to the list or page behind it.
- **One source line** for the whole hero, under the readouts.

From 1023 px down the map follows the words at the panel's full width, and the readouts follow the map.

**When the census is not available** (Decentralized only mode, a devnet, or Radar not answering) the hero keeps its shape: the claim becomes "The Dash network, now", the paragraph says in one sentence why the node count and map are missing, the grid holds the two chain readouts (which DAPI and the SDK still answer), and the map shows the land with no discs. In Decentralized only mode the one compact `Unavailable` row (§6.13a) follows the buttons. No cell is ever drawn empty.

**Below the hero come two panels**, each a kit `Section`:

1. **Dash Core.** The section head with the Live/Pause control at its right; a row of figures (difficulty, hash rate, circulating supply, blockchain size; or difficulty and best ChainLock while Hyphen is behind or off); then two lists side by side: the latest 12 Core blocks and the 8 pending transactions. One source line under the head.
2. **Dash Platform.** The same head; two lists side by side: the latest transitions and the latest Platform blocks, each block with the Core block it is locked to. One source line under the head.

Lists stack in the page's order on a phone; nothing is reordered by CSS.

**No figure appears twice.** The Core height is the hero's Core readout (and the newest row of the block list, which is a list, not a figure). It is not repeated as a section figure, and the bar's tip is the only other place it shows.

### 1.2 Per-page signatures

Each record type gets one visual that only it has. They earn their place by answering the page's main question faster than a table can.

| Page | Signature | Answers |
|---|---|---|
| `/` | the claim and the node map (§1.1) | How big and how healthy is the network right now? |
| `/tx/<txid>` | value-flow ribbon + settlement steps (seen → InstantSend → mined → ChainLocked) until it is ChainLocked | Where did the money go, and is it final? |
| `/mn/<protx>` | uptime strip (one cell per crawled day) + rewards-by-epoch bars against the middle 80% band (the bars wait for M2) | Is this node healthy and earning like its peers? |
| `/identity/<id>` | activity calendar (one square a day, a year wide) | How active is this identity, and when? |
| `/epochs`, Platform home | the headline (“Epoch 88 is 59% through”) over the epoch clock (track with blocks-so-far and ETA) | Where are we in the epoch? |
| `/masternodes` | the headline (“2,845 of 2,990 enabled masternodes answered the last crawl”) over the status mix in one row | How much of the list is healthy? |

---

## 2. Layout

### 2.1 The frame

| Part                            | Size                                                            | What it holds                                                                                                                                                                                                          |
| ------------------------------- | --------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Navigation column (`.rx-side`)  | 232 px (`--rx-side-w`), the height of the window, sticky        | Radar's mark and name; Home; one group a section (Core, Network, Platform, Tools, You) with every page of the site map (`railEntries`); at its foot Settings, the theme menu and the dashhq tools menu                 |
| Bar (`.rx-topbar`)              | 56 px (`--dh-bar-h`; 52 px on a phone), sticky                  | the button that shows or hides the column; the search box (620 px at most), which opens the palette; the Decentralized only mark; the live Core tip; the unit; the network                                             |
| Page (`#main`, `.dh-container`) | 1400 px at most (`--dh-max`), gutter `clamp(16px, 2.6vw, 32px)` | the page rail where the column is not showing, then the page                                                                                                                                                           |
| Footer (`.rx-footer`)           | one line                                                        | the dashhq wordmark, Radar on GitHub, the USD rate's note, the keyboard shortcuts and the language; where the column is not on screen, also links to Tools, Data sources, Status, Radar API, Saved, Settings and About |

- **The column.** The whole column is one `nav` named "Radar". Each section is a group named for it ("Core pages"): its head is a link to the section's first page, and a separate control beside it folds the group. The section the reader is in cannot be folded, and Tools and You start folded. The reader's choices, and whether the column is shown at all, are kept in this browser (`radar.nav`). The page the reader is on is ink on a raised ground with a dot in its layer's hue, and the column scrolls by itself to keep it in sight. A layer's glyph wears its hue.
- **Below 1180 px the column is a drawer** the bar's button opens (a dialog: focus is trapped, Esc and the scrim close it, following a link closes it). The pages of the reader's section then also run across the top of the page as the **page rail** (`SectionNav`), which scrolls sideways with a chevron on each edge that has more.
- **On a phone (640 px and below)** the bar keeps the drawer's button, the mark and name, the Core tip and the network; search is one of five tabs fixed to the bottom (§11).
- **The unit** is in the bar from 900 px, at the end of the page rail below that, and on its own line under the rail on a phone.
- **Menus.** The network, the theme and the dashhq tools are disclosures: a button with `aria-expanded` and a small panel beside it, closed by Escape, a press outside or focus leaving. The network and the dashhq tools panels are navigation (`nav`), because what they hold are places to go; the theme panel is a group of three buttons. No positioning library is used: a panel is anchored to its button with CSS. The menus and the drawer load after first paint (`menus.lazy.tsx`), and until then each control is drawn at its final size. The footer loads after first paint too, in a line kept for it; so does the source notice (§6.13), which has nothing to say until a source is slow. The page nobody links to (not found) and an evonode's Platform tab load when they are opened, and the words the palette finds a page by (`site-keywords.ts`) load with the palette, not with the frame.

### 2.2 Grid

| Token   | Value                                                     | Use                                     |
| ------- | --------------------------------------------------------- | --------------------------------------- |
| grid    | 12 columns, 16 px gap (`.rx-grid`, `.rx-c3…c12`)          | zones, card rows                        |
| split   | `minmax(0, 1fr) 360px`, 24 px gap (`.rx-split`)           | record pages: main column + facts aside |
| page    | one column, 16 px between panels (`.rx-page`, `.rx-pile`) | every page                              |
| tab bar | 44 px, sticky under the bar                               | record pages                            |

### 2.3 Breakpoints

| Width         | Changes                                                                                                                                    |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| ≥ 1180        | the navigation column beside the page (unless the reader hid it); no page rail                                                             |
| 1179 – 641    | the column is a drawer; the page rail runs across the top of the page                                                                      |
| ≥ 1024        | 12-col grid; split with 360 px aside; the home map beside the claim                                                                        |
| 1023 – 861    | grid items fall to 6 columns (wide ones full); split stacks (aside under main); the home hero is one column                                |
| 1099 – 641    | inputs/outputs stack with a rotated arrow; record actions wrap under the title                                                             |
| ≤ 899         | the unit moves from the bar to the page rail                                                                                               |
| ≤ 640 (phone) | single column; stat rows 2-up; tables become cards (§6.7); bottom tab bar (§11); the palette takes the screen's width; panel padding 14 px |

Page rhythm: 24 px above the page (12 px on a phone); 16 px between panels; inside a panel 20 px sides (`--rx-panel-pad`; 14 px on a phone and in the masternode list, whose dozen columns need the room), 18 px above its head and 20 px under its content.

---

## 3. Type

Sofia Sans (variable weight, `@fontsource-variable/sofia-sans`) for everything that is read, JetBrains Mono (`@fontsource-variable/jetbrains-mono`) for hashes, addresses, versions and keys. Both ship Latin, Latin Extended and Cyrillic as separate files the browser fetches by `unicode-range`. Sofia Sans has no width axis: the family's stretch tokens rest at 100%, and a dense table gets its room from the face's own narrowness. All numbers use tabular figures.

| Role                             | Size / line                             | Weight  | Token             |
| -------------------------------- | --------------------------------------- | ------- | ----------------- |
| Home claim                       | `clamp(28px, 2.7vw, 38px)` / 1.08       | 700     | —                 |
| Home lede                        | 15 px / 1.5 (14 px phone)               | 400     | —                 |
| Home readout value               | 23 px / 1.2 (19 px phone)               | 650     | —                 |
| Page title (`h1`, record header) | 26 px (22 px phone)                     | 650     | `--dh-fs-h1`      |
| Section title (`h2`)             | 17 px                                   | 650     | `--dh-fs-h2`      |
| Card title                       | 15 px                                   | 600     | `--dh-fs-h3`      |
| Stat value                       | 23 px                                   | 650     | —                 |
| Body                             | 15 px / 1.5                             | 400     | `--dh-fs-body`    |
| UI (tabs, buttons, table)        | 14 px                                   | 500     | `--dh-fs-ui`      |
| Navigation column                | 13.5 px (group heads 13 px, weight 600) | 500     | —                 |
| Small (labels, notes, sources)   | 13 px; notes 12.5 px                    | 400–500 | `--dh-fs-sm`      |
| Mono chip                        | 13 px; mono small 12.5 px               | 400     | `--rx-fs-mono-sm` |
| Badge / count                    | 11–12 px                                | 600–650 | —                 |

Rules:

- Units after a value are 14 px, weight 520, `--dh-ink-2`, joined by one no-break space, not a margin ("10.1333 DASH", "666 duffs").
- Eight-decimal DASH amounts dim the last four digits (`.rx-d2`, `--dh-ink-2`) so the significant part reads first: 50.0000**0000**.
- Hashes in running text are short: first 6, ellipsis, last 4 (`cb4c0d…cdf0`). Full hashes appear once per record header, with the first 4 and last 2 characters bold.
- Usernames: label bold, `.dash` in `--dh-ink-2`.
- Sentence case everywhere, including buttons, tabs and badges.

---

## 4. Colour

### 4.0 Grounds

Radar gives the family's ground tokens its own values (`radar-theme.css`): a cool canvas with white panels in light, and stepped slate grounds in dark, where the canvas, a panel and a well are three distinct steps and none is black.

| Token                     | Light                 | Dark                  | Use                                                                        |
| ------------------------- | --------------------- | --------------------- | -------------------------------------------------------------------------- |
| `--dh-page`               | `#F2F5F8`             | `#0C131B`             | the canvas, and the bar over it (86%, blurred)                             |
| `--rx-side`               | `#F9FAFC`             | `#0F1720`             | the navigation column                                                      |
| `--dh-surface`            | `#FFFFFF`             | `#131C26`             | panels, fields, the current page in the column                             |
| `--dh-sunken`             | `#E9EEF2`             | `#090F15`             | wells: code, segmented-control tracks                                      |
| `--dh-raised`             | `#FFFFFF`             | `#1B2733`             | buttons, menus, the palette                                                |
| `--dh-line`               | `#DBE2E9`             | `#212E3B`             | panel edges, table rules                                                   |
| `--dh-line-2`             | `#7B8A99`             | `#5A6D7F`             | field edges (3:1 or more on canvas and panel)                              |
| `--dh-raised-line`        | `#C6D0DA`             | `#35475A`             | a button's edge: quiet, because its ground and its word say it is a button |
| `--dh-ink` / `--dh-ink-2` | `#0D1B2A` / `#4A5A6A` | `#E4ECF3` / `#B0C6D4` | text; secondary text (AA on canvas, panel and well)                        |

Radii: 4 px pills and `kbd`, 8 px controls, 12 px panels, 14 px the palette and dialogs. A panel has a 1 px edge and, in light only, a 1 px shadow; nothing else on a page casts one except what floats (menus, hover cards, the palette).

### 4.1 Layer hues

Layers are grounds, tiles and keylines; they are not status. Each layer has five tokens: fill, ink on fill, soft ground, line (keylines, chart marks, ≥ 3:1 on white), text (≥ 4.5:1 on its soft ground and on white).

| Layer | Fill | Ink | Soft | Line | Text | Dark fill / soft / text |
|---|---|---|---|---|---|---|
| Core | `#0070C4` | `#FFFFFF` | `#E0EFFA` | `#008DE4` | `#0067AD` | `#1A9CF0` / `#0D2B40` / `#5EC2F6` |
| Platform | `#25B8A6` | `#0A2A3D` | `#DCF4F1` | `#1E9586` | `#0B6B60` | `#25B8A6` / `#103A40` / `#5FD9C7` |
| Network | `#0A2A3D` | `#CFE6F7` | `#E4EBF0` | `#0A2A3D` | `#0A2A3D` | `#A6D8F7` / `#10222F` / `#A6D8F7` |

Tokens: `--rx-core`, `--rx-core-ink`, `--rx-core-soft`, `--rx-core-line`, `--rx-core-text`, and the same for `--rx-plat-*` and `--rx-net-*`.

`[data-layer="core|platform|network"]` on any element maps the right set to generic names that components use: `--rx-l` (line), `--rx-l-fill`, `--rx-l-ink`, `--rx-l-soft`, `--rx-l-text`. Components only read the generic names.

Which layer a thing belongs to:

- Core: blocks, transactions, addresses, mempool, ChainLocks, InstantSend, supply, asset locks, credit withdrawals, shielding from an asset lock.
- Platform: Platform blocks, state transitions, identities, contracts, documents, tokens, names, epochs, credits.
- Network: masternodes, evonodes, quorums, the census, versions, hosting, countries, masternode votes, governance link-outs.

A **type badge takes the layer the type touches**, not the chain it is recorded on: "Shield from asset lock" and "Credit withdrawal" are Platform transitions but show Core blue, because they move value across the bridge; "Masternode vote" shows network navy.

### 4.2 The plate

No page stands on the plate now: the frame of §2 took its place as what makes Radar recognisable, and a dark island inside a light page was the one thing that broke theme parity. The tokens and `.rx-plate` stay for the kit page and the components that were built to work on it.

| Token                     | Light                   | Dark      | Use                                                              |
| ------------------------- | ----------------------- | --------- | ---------------------------------------------------------------- |
| `--rx-plate`              | `#0A2A3D`               | `#0D3149` | plate ground                                                     |
| `--rx-plate-2`            | `#103650`               | `#123A52` | cards and callouts on the plate                                  |
| `--rx-plate-3`            | `#16435F`               | `#18475F` | raised, meter tracks, chips                                      |
| `--rx-plate-line`         | `rgba(166,216,247,.16)` | same      | rules and the 22 px dot grid                                     |
| `--rx-plate-dot`          | `rgba(166,216,247,.36)` | same      | map land dots                                                    |
| `--rx-plate-0`            | `#061E2D`               | same      | wells on the plate (`--dh-sunken` inside it)                     |
| `--rx-plate-4`            | `#1E5170`               | same      | hover on plate-3                                                 |
| `--rx-plate-edge`         | `#2C5A78`               | same      | decorative edges (callouts, kbd)                                 |
| `--rx-plate-ctl`          | `#7A9DB4`               | same      | control borders: 3:1 or more on every plate surface, both themes |
| `--rx-callout`            | `rgba(6,30,45,.92)`     | same      | map callouts                                                     |
| `--rx-tip-core` / `-line` | `#123F5C` / `#3D7BA6`   | same      | newest Core block in the lane chain                              |
| `--rx-tip-plat` / `-line` | `#0F4447` / `#2E9C8F`   | same      | newest Platform block in the lane chain                          |

`.rx-plate` redeclares every `--dh-*` token to its dark value inside the element (ink `#E4F3FC`, ink-2 `#9BBDD2`, brand-ink `#8FD0FA`, line-2 `--rx-plate-ctl`, good `#4CC38A`, warn `#F29C5F`, bad `#FF8F86`, focus `#8FD0FA`), so family components (buttons, badges, kv lists, seg controls) work unchanged on the navy. The plate is the same navy in both themes and a step lighter in dark so it still reads as a distinct band against the dark page (`#06131B`).

### 4.3 Data colours

- **Single series:** the layer line colour (`--rx-l`). Platform bars use `--rx-plat-line` in light (`#1E9586`, 3.7:1 on white); `--rx-plat` (`#25B8A6`) is only for fills that carry text in `--rx-plat-ink` or for marks on the plate.
- **Core charts** (`/charts`): every chart is drawn in the Core line colour (`--rx-core-line`, at least 3:1 on the page ground in both themes). Each chart has its own title and axis, so a hue per chart told the reader nothing and put six colours on one page. The chart's wrapper sets `--rx-l`.
- **Named series** (versions, providers, countries, anything with a legend): six categorical slots, `--rx-s1…6`, chosen per theme and checked with the palette validator on both grounds (adjacent slots at least ΔE 8 apart under colour-vision deficiency and ΔE 15 in full colour; each at least 3:1 on the page and on a raised band).

  | Slot | Hue | Light | Dark |
  |---|---|---|---|
  | 1 | blue | `#008de4` | `#1a9cf0` |
  | 2 | orange | `#d95926` | `#d95926` |
  | 3 | teal | `#1e9586` | `#1ea898` |
  | 4 | ochre | `#bd7f00` | `#c98500` |
  | 5 | rose | `#d55181` | `#d55181` |
  | 6 | moss | `#6b8e00` | `#7a9a22` |

  - `--rx-series-1…6` is the order a chart uses. It is slots 1–6, except inside `[data-layer='platform']`, where teal leads and blue takes the third place.
  - **A key keeps its slot.** `SeriesSlots` (`ui/series.ts`, `useSeriesSlots`) gives each key the first free slot and holds it for as long as the key is on the page: a filter or a new crawl that changes the ranking never repaints a version. A seventh key gets no slot; it folds into "Other" in `--dh-ink-3`.
  - **Two or more named series always have a legend** (`.rx-legend`, HTML under the chart, swatch and name in ink). `Chart` draws it from the series names; a single series has none, because the title names it.
  - No green and no violet among the slots: green means "good" (§4.5) and violet is outside the family. Slot 3 is the nearest to status green, so a slot colour and a status colour never share one bar; a chart is either categorical or a status chart.
- **Status in a chart** takes the status tokens by name (`itemStyle: { color: 'var(--dh-good)' }`); `withTokenColors` resolves them when the chart is drawn, so a donut and the tiles beside it are the same colours in both themes (governance: funded good, passing brand blue, not passing warn).
- **Ramps** (`--dh-ramp-1…5`, `--rx-teal-1…5`) are for magnitude only: a heatmap, a choropleth, a density. They never tell named series apart.
- **Heatmaps** (activity calendar): `--rx-cal-1…3`, each at least 3:1 against the empty cell: light `#1E9586 #0B6B60 #06403A`, dark `#1E9586 #5FD9C7 #BDEBE4`.
- **Comparison band** ("middle 80% of evonodes"): the layer fill at 18% opacity behind the bars.
- **Status in data** (answering / no answer / banned; uptime cells): `--dh-good`, `--dh-warn`, `--dh-bad` with a legend that names them.
- **Fee** is `--dh-warn` in the value-flow chart; change is `--dh-line-2`.
- Never more than six hues in one chart, and one hue per page of single-series charts. No purple, indigo, magenta, gradients or neon.
- **One accent plus meaning.** A page's colour is its layer hue (section keylines, chart marks, the current tab), link blue, and the three status colours where a figure is a status. Data may add the categorical slots, inside a chart or a share bar and its legend only. Nothing else is coloured: figures, card titles and table heads are ink.

### 4.4 Identicons and nodeprints

- **Identicon** (identities, contract owners): 5×5 grid mirrored left–right from bytes 1–2 of the identifier, on a tinted square with a 24% corner radius. Fill comes from byte 0 mod 8: `--rx-id-0…7` = `#0070C4 #1E9586 #0A2A3D #2B90BC #0B6B60 #4A6B85 #1F7FB8 #2E8F99` (dark swaps `--rx-id-2` to `#A6D8F7` and `--rx-id-5` to `#8FB3CC`). Background is the fill at 14%. Sizes: 18 (chips), 28 (palette), 48 (preview), 64 (record header).
- **Nodeprint** (masternodes, evonodes): a 12-segment ring, each segment on or off from the ProTx hash (every fifth always on), with a centre dot whose radius varies 2.2–3.6. Masternode: ring and core in `--dh-ink`. Evonode: core in `--rx-plat` and a teal ring tint. Sizes 18, 28, 60.
- **Layer tile** (blocks, transactions, contracts, documents, tokens, epochs): rounded square (22% radius) in the layer fill with a white or ink glyph at 55%. Sizes 28 (palette), 36 (default), 44 (pulse), 60 (record header). Card titles carry no tile.

These are recognition aids, never the only label: the hash or name always sits next to them.

### 4.5 Status, amber, links

- Status uses family tokens and always pairs with a word or icon: `--dh-good` (answering, executed, unspent, ready), `--dh-warn` (no answer, missed some, not ready, outdated version, stale data), `--dh-bad` (banned, failed, missed most, source down).
- **Amber** (`--dh-act`, the family action token) is the one primary action per view. On the home page it is "Open the map". Record pages usually have none: their actions are secondary buttons or link-outs. Amber never marks state; stale ages use `--dh-warn`.
- Blue (`--dh-brand-ink`) is for links and wayfinding. Entity chips are links: blue text, underline on hover.
- Proof: the family "Verified" proof badge (`.dh-proof--ok`) appears only on a record whose identity data was proof-checked in the browser (identity header). Figure-level proof is the `SourceLine` "Proof-checked" mark in good green.

### 4.6 Tailwind `@theme` additions

The app loads the dashhq tokens first, then adds these. Values are `var()` references so the theme switch and the plate island keep working.

```css
@theme inline {
  /* layers */
  --color-core: var(--rx-core);         --color-core-ink: var(--rx-core-ink);   --color-core-soft: var(--rx-core-soft);
  --color-core-line: var(--rx-core-line); --color-core-text: var(--rx-core-text);
  --color-plat: var(--rx-plat);         --color-plat-ink: var(--rx-plat-ink);   --color-plat-soft: var(--rx-plat-soft);
  --color-plat-line: var(--rx-plat-line); --color-plat-text: var(--rx-plat-text);
  --color-net: var(--rx-net);           --color-net-ink: var(--rx-net-ink);     --color-net-soft: var(--rx-net-soft);
  --color-net-line: var(--rx-net-line); --color-net-text: var(--rx-net-text);
  --color-layer: var(--rx-l);           --color-layer-fill: var(--rx-l-fill);   --color-layer-ink: var(--rx-l-ink);
  --color-layer-soft: var(--rx-l-soft); --color-layer-text: var(--rx-l-text);
  /* plate */
  --color-plate: var(--rx-plate); --color-plate-2: var(--rx-plate-2); --color-plate-3: var(--rx-plate-3);
  --color-plate-line: var(--rx-plate-line); --color-plate-dot: var(--rx-plate-dot);
  --color-plate-0: var(--rx-plate-0); --color-plate-4: var(--rx-plate-4); --color-plate-edge: var(--rx-plate-edge);
  --color-plate-ctl: var(--rx-plate-ctl); --color-callout: var(--rx-callout);
  --color-tip-core: var(--rx-tip-core); --color-tip-core-line: var(--rx-tip-core-line);
  --color-tip-plat: var(--rx-tip-plat); --color-tip-plat-line: var(--rx-tip-plat-line);
  --color-cal-1: var(--rx-cal-1); --color-cal-2: var(--rx-cal-2); --color-cal-3: var(--rx-cal-3);
  /* data */
  --color-teal-1: var(--rx-teal-1); --color-teal-2: var(--rx-teal-2); --color-teal-3: var(--rx-teal-3);
  --color-teal-4: var(--rx-teal-4); --color-teal-5: var(--rx-teal-5);
  --color-id-0: var(--rx-id-0); /* … through */ --color-id-7: var(--rx-id-7);
  --color-testnet: var(--rx-testnet); --color-testnet-ink: var(--rx-testnet-ink); --color-testnet-soft: var(--rx-testnet-soft);
  --color-flash-core: var(--rx-flash-core); --color-flash-plat: var(--rx-flash-plat);
  /* type, motion, sizes */
  --text-hero: 62px; --text-big: 34px; --text-mono-sm: 12.5px;
  --ease-out-expo: cubic-bezier(.16, 1, .3, 1);
  --animate-enter: rx-enter 240ms cubic-bezier(.16, 1, .3, 1);
  --animate-flash: rx-flash 1200ms ease-out;
  --width-hovercard: 340px;
}
```

The raw `--rx-*` values live in one stylesheet (`apps/web/src/styles/radar-tokens.css`), copied from section 1 of `docs/mockups/assets/radar.css`, with the light set on `:root`, the dark set under `@media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) }` and again under `:root[data-theme="dark"]` (the family pattern).

---

## 5. Record headers, panels, sections and cards

### 5.1 Record header

A page about one entity opens with a plain panel on `--dh-surface`: the layer shows in the glyph and the kicker, not in the ground. It holds breadcrumbs (Core pages), the record header and the page's KPI row. Every other page opens with a plain head on the canvas: a claim, one sentence and a source line (§5.2).

**Record header** (`.rx-rec`): glyph (60–64 px identicon, nodeprint or tile) | kicker (type badge + context line) | title under the kicker, in the second column whether or not the header has actions (30 px; mono for hashes, the port of an IP:port in `--dh-ink-2`) | actions on the right (link-outs, copy link, save) | full ID with copy | status badges and `SourceLine`s. Then, under a 1 px rule, the KPI row: 2 to 5 stats set from the left, each 180 to 250 px wide with its rule on its left, the first one `--big`. The row is not stretched across the panel, so two facts do not end up half a screen apart. Where a record has only one or two facts (an identity, a token), from 1024 px they stand at the header's right under the actions instead, level with the ID, and there is no strip. The actions are one row of controls of one height (`--dh-ctl-h`).

**Every page about one entity opens with this header.** `PageFrame` takes `record={{ kind, id, name, noun, facts }}` and draws the band in place of the plain page head, so identity, contract, token, name, document and address pages belong to the block and transaction family:

- **Ground:** the plain panel (above).
- **Glyph:** an identity shows its identicon on a 60 px surface tile; every other kind shows the layer tile with the kind's glyph.
- **Kicker:** the kind in the layer text colour ("Identity", "Data contract", "Token"), then the network off mainnet.
- **`h1` and document title name the entity, never the kind alone and never empty.** In order: the name the reader gave it in Settings or a well-known label, the entity's own name (`pshenmic.dash`, a token's name, a contract's known name), then the kind with a short ID ("Identity BjixEUbq…MriiYqp", "Address XnT33zjr…3WVj14"). The `.dash` of a name is `--dh-ink-2`. A document has no name of its own, so its title is its type (`domain`) and the full ID appears once under it, not again as a short ID in the title.
- **Full ID** with copy under the title, then the page's one source line.
- **Facts:** two to four stats in the KPI row, each figure stated here and nowhere else on the page (identity: balance and revision; contract: version, document types, tokens, groups; token: total supply and decimals; document: revision, because the type is already the title). On a phone an amount takes the whole row.
- **Proof per figure:** a proof-checked figure keeps its own mark in its popover (hover, focus or tap), in a key-value row as in a stat, so a line that mixes proved and unproved reads never leaves a figure unaccounted for.

### 5.2 Zones and sections

A **`SectionBand`** is a zone in its layer's soft ground (`--rx-l-soft`) with a section head; only the kit page uses it.

A **section head** is a 17 px title with actions ("All 2,997 masternodes →") right-aligned. It carries no keyline: the panel is what sets a section apart, and the navigation column says which layer the page belongs to. A hidden copy-link icon appears on hover/focus of the head.

**`Section`** (`ui/layout.tsx`) is how a page is divided. It is a panel: the section head, an optional lede (one or two sentences, 14 px `--dh-ink-2`, 760 px at most), **the section's one source line**, then the body 16 px below. The section collects the stamps of everything inside it (cards, stats, key-value rows, tables) and names each source once in that line; stamps passed as `source` speak for their sources ahead of what the parts report. `Card level="section"` gives a card the same ruled head and lede for a page whose sections are single cards; it does not start a line of its own, so a page whose sections all read one source says so once, under the page title.

**Panels.** A long page is a column of panels on the canvas. Every outermost block of a page (a kit `Section`, a `Card` that stands alone, a Core page's section, the masternode list) is a panel: `--dh-surface`, a 1 px `--dh-line` edge, a 12 px radius, 20 px of padding (`--rx-panel-pad`). A card inside a section is part of that section's panel and draws no box of its own, so a panel is never nested in a panel. Sticky table cells and scroll fades inside a panel read `--rx-ground`, which the panel sets.

- `ground="page"` on `Card` or `Section` keeps a block off a panel where a box would be wrong (a note or a control row).
- `ground="layer"` puts a block about another layer than its page on that layer's soft ground (an Evonode Platform block on a Network page).
- `ground="band"` is kept for callers and draws the same panel.
- Nothing in a dialog, a hover card or a tooltip is a panel; `.rx-nopanel` on a block, or on an ancestor, switches the rule off.

**Page head** (`PageFrame`, `.rx-page__head`): `h1`, a lede of at most 760 px, then the page's source line for everything outside a `Section`. Pages are a single column of panels with 16 px between them (`.rx-pile`); two blocks sit side by side from 1024 px (`.rx-cols`, `--3`, `--lead`), 16 px apart as panels and 40 px apart, in place of borders, when they share one panel.

**A page opens with its claim, not its name.** The navigation column already says where you are, so the `h1` says what the page found: one specific, live sentence, as the old radar.dashhq.org did ("2,593 Dash nodes answered our last crawl"). The description of the page goes into the lede under it.

| Page | Name (document title, site map, rail) | `h1` once the data is in |
|---|---|---|
| `/nodes` | Nodes | 2,190 masternodes answered the last crawl (each counted once; reachable addresses are counted as addresses, since one node can answer on several networks, as radar.dashhq.org does since dash-nodes #33) |
| `/masternodes` | Masternodes | 2,845 of 2,990 enabled masternodes answered the last crawl (Decentralized only: 2,990 of 3,012 masternodes are enabled) |
| `/platform`, `/epochs` | Platform, Epochs | Epoch 88 is 59% through |
| `/map` | Map | Half of the 2,091 masternodes run in 3 cities |
| `/changes` | Changes | 14 changes to the masternode list in the last 24 hours |
| `/v24` | Core 24 activation | the phase as a sentence ("Miners are signalling for Core 24") |
| `/blocks` | Blocks | The latest block was mined 2 min ago |
| `/mempool` | Mempool | 37 transactions are waiting for a block |
| `/governance` | Governance | 6 of 9 open proposals have the votes to be funded |
| `/status` | Status | Every source is answering |

- `PageFrame` takes the sentence as `claim`, or the part of the page that reads the data hands it up with `usePageClaim(sentence)` (`@/features/entity`). The page's `title` still names the document and the site map.
- **The name is the fallback.** Until the data arrives, when its source is down, and where Decentralized only mode leaves the data out, the `h1` is the page's name. Never an empty `h1`, a skeleton or a sentence with a blank in it. A claim is `undefined` until every number in it is known.
- **No eyebrow where the navigation shows the section.** `PageFrame` leaves out an `eyebrow` that only repeats the page's section ("Network", "Core", "Platform", "Tools"), because the navigation column (or the page rail) already says it. An eyebrow that says something else (a record's kind, "Search") is drawn. The network off mainnet is the testnet frame's job (§10).
- **The figure in the headline is not repeated** in the stats or cards below (§5.4). The epoch clock under an epoch headline draws its track, dates and end only (`EpochClock bare`); `/mempool` has no "Transactions" stat; `/nodes` and `/blocks` do not print the Core height the bar already shows.
- **Record pages keep the record header** (§5.1): one block, one identity, one masternode is named by what it is, and its `h1` is that name, not a claim.
- A test that opens such a page matches either form (`e2e/routes/claims.ts`: `H1` for name-or-claim, `CLAIM` for the sentence alone).

### 5.3 Card

`Card` is a titled block. Standing alone on a page it is a panel (§5.2); inside a section it is part of that section's panel and has no border, fill, radius or side padding of its own, so what separates one card from the next there is space.

- Head: title 15 px with 10 px under it, `actions` right-aligned on the same baseline. No layer tile.
- Source: inside a `Section` or a `PageFrame` the card hands its stamps to that line and shows none. A card that stands alone (no section around it) keeps its `SourceLine` in the head.
- Body: no padding. Tables and lists run the full width of the block.
- Foot: 12 px above, no rule, 13 px `--dh-ink-2`; "All … →" link at the right.
- `layer` sets `data-layer`, which tints the table flash and focus row.
- `ground` (`page`, `layer`, `band`) names the ground the block stands on (§5.2); without it an outermost block is a panel on `--dh-surface`.
- States: loading → `Skeleton` blocks in the body; empty → `Empty` in the body; error → `ErrorState` in the body; source down → body at 74% opacity and greyscale with the down message on top and the last-good age (§6.13).

### 5.4 Composition rules

- Never put a panel inside a panel.
- One amber button per view, and no amber on record pages unless the page has a real primary action.
- No more than two layer hues side by side in one card. A card is one layer.
- Every figure in a stat, tile or KPI is covered by a `SourceLine`: the one line of its section, or of its page when it sits outside a section. A card or figure with neither around it carries its own. Never both.
- Sequence over density. A page is a column of sections read top to bottom; a section is a sentence of context, then its figures or its list. Do not pack three cards across to save height.
- No figure twice on a page. If the page head states it, a card below does not.
- Lists show 8–22 rows before "All … →"; long lists page (§6.7). On a phone a leaderboard shows its first five (`[data-leaderboards]`); the card's link leads to the rest. Top proposers show all ten, with the rank, the evonode, the blocks and the share visible and no sideways scroll.

---

## 6. Component catalogue (looks and states)

Names and props are in `docs/ARCHITECTURE.md` §7.2. Measurements are desktop unless noted. A `layer` of `neutral` (or none) maps `--rx-l` to `--dh-brand` for marks and `--dh-line-2` for keylines, with no tinted ground.

### 6.1 `Card`, `SectionBand`, `KeyValue`

See §5 (`Section`, `Card`, `Card level="section"`). `KeyValue` uses the family `dh-kv dh-kv--ruled`: label 13 px `--dh-ink-2` in a 110 px column (aside) or 160 px (main), value 14 px ink, 1 px rules between rows, 10 px row padding. `columns={2|3}` sets a CSS grid of kv blocks with 24 px gaps. A row with `source` hands its stamp to the section or page line; only a row with no such line around it shows a compact `SourceLine` after the value. `hint` is a 12.5 px `--dh-ink-2` line under the value.

### 6.2 `Stat`

A figure, not a box: no fill, no border, no radius. A 1 px rule in `--dh-line` runs down the left edge with 14 px between it and the text. When the figure itself is a status (`tone`), the rule is 3 px in `--dh-good/warn/bad` and the value takes the same colour; no other stat is coloured, and the layer does not tint it.

- Label: 13 px `--dh-ink-2`. Inside a section or page line the stat's own `SourceLine` is not drawn at rest: it sits under the figure in a popover (`.rx-fig__src`) shown on hover, on keyboard focus and on a tap. A figure that is a link shows it on the link's focus; a plain figure takes focus itself (`role="group"`, `tabindex="0"`, named by its label), so the keyboard, a screen reader and a touch screen reach the mark as a pointer does. The popover is hidden by clipping, not `display: none`, and the figure is `aria-describedby` it, so its words are read with the figure. The proof inspector is also reachable from the section line, whose Proof-checked mark is a button. A stat with no line around it keeps the mark inline after the label. The stat carries `data-reports` (below, §6.9) naming what it handed to the line.
- Value: 23 px, weight 650, tabular. One size on the page: `size="lg"` no longer enlarges a figure, because a page states its lead figure in its head. It only keeps the first figure of a compact phone grid (`.rx-statgrid`, the address summary) a step larger.
- Unit: 14 px `--dh-ink-2`, after a no-break space.
- Note: 12.5 px `--dh-ink-2`, one or two lines.
- `meter`: 6 px meter under the note. `spark`: 28 px high sparkline under the note.
- `delta`: "+14 this week" in the note; coloured only when `goodWhen` makes it meaningful, with ↑/↓.
- `href`: the whole tile is a link; hover raises the border to `--dh-line-2` and turns the label link blue.
- Loading: label stays, value becomes a 120 × 26 px skeleton.
- Value change (live): the new digits roll in from above (`rx-roll`, 240 ms). Reduced motion: swap.

Stat rows: 5 across at ≥ 1024 (`.rx-stats`, 18 × 24 px gap), 2 across on phone (16 × 20 px, 22 px value).

### 6.3 `EntityChip`

Inline link: glyph + label, 7 px gap, `--dh-brand-ink`, underline on hover/focus.

- Glyph: identicon (identity, name owner), nodeprint (masternode, evonode), or a 20 px glyph square in the layer soft ground with the layer glyph (block, tx, address, contract, document, token, epoch, quorum).
- Label: name (bold, `.dash` dimmed) or a short hash in 13 px mono; masternodes show IP:port in mono weight 600.
- `size="sm"`: glyph 16 px, label 12.5 px. `size="md"`: 20 px / 13 px.
- Box variant (`.rx-chip--box`, in dense rows): 26 px high, 1 px line, 6 px radius.
- **Copy**: a 24 px ghost icon button after the chip (`Copy`), always visible (it is the only copy affordance on touch). On click the icon becomes a check for 1.4 s and the live region announces "Copied".
- **Hover card**: opens after 350 ms hover or immediately on keyboard focus; closes 200 ms after the pointer leaves both chip and card; Esc closes. 340 px wide, 10 px radius, `--dh-shadow-pop`, 3 px layer keyline along the top. Content: glyph 28–32 px + type line ("Masternode · Hetzner, Falkenstein DE") + title; full hash in 11.5 px mono; 3–5 kv rows; foot with `SourceLine` and an "Open … →" link. Never on touch: tap navigates.

### 6.4 `Hash`

Mono, `--dh-ink`. `short`: 6…4 with the ellipsis in `--dh-ink-2`. `full`: one line, first 4 and last 2 characters bold, `word-break: break-all` only when it must wrap (`wrap`). Copy button follows (`copy` default true). Never truncate in the middle of a record header without a full form on the same page.

### 6.5 `Amount` and `Time`

- `Amount` default unit DASH. Eight decimals in tables (last four dimmed, §3), four decimals in stats and prose ("50.0061 DASH"). `duffs` for fees under 0.0001 DASH ("666 duffs"). Credits show as DASH with the credit count in the note ("10.1333 DASH · 1,013,331,591,984 credits"). `mDASH` for Platform fees ("0.7460 mDASH").
- Every USD estimate is three significant figures, zeros included ("≈ $5.00", "≈ $477", "≈ $2,310"), so one amount never reads more precisely in one place than in another. Credits get the same estimate as DASH: a credit amount's `title` reads "1,013,248,617,912 credits ≈ $477" on mainnet.
- The unit menu names the coin of the network: `tDASH`, `tmDASH`, `tµDASH` off mainnet.
- `fiat`: "≈ $2,310" in the note, mainnet only. When the reader chooses USD as the unit (mainnet, rate in) the figure leads instead: "≈ $2,310 (50.0061 DASH)", the DASH amount in parentheses and `signed` giving "≈ +$…"; the footer says "USD at ≈ $47.1 per DASH, from <provider>." with the rate's source line, and charts keep their DASH axes.
- `signed`: "+1.3916" in `--dh-good`, "−0.5" in ink (outflows are not errors).
- `compact`: "1.2k DASH", "12.66 M DASH" (supply). Use it in tiles where the exact value is one click away; stats on record pages stay exact ("36,921 DASH").
- `Time` `mode="both"`: "14:28 UTC · 2 min ago". Once the relative form is itself a date (two days old or more, or a day or more ahead) only the absolute time is drawn, so a date is never printed twice ("19 Jan 2014, 01:40 UTC", not "… · 19 Jan 2014"). Relative: "21 s", "8 min", "2 h", "yesterday", then "6 Nov". Absolute: "14:28 UTC" or "10 Nov 2026, 14:28 UTC". Relative values tick every 10 s when `live`. A `title` always carries the full UTC time.

### 6.6 `Badge` and `TypeBadge`

- `Badge`: family `dh-badge` (22 px high, 4 px radius, 12 px 600). Tones: success → `--dh-good`, warning → `--dh-warn`, danger → `--dh-bad`, info → `--dh-info` (brand ink on brand-soft), neutral → `--dh-chip`. `size="sm"` is 18 px / 11 px.
- `TypeBadge`: 22 px high, radius 4 px, padding 0 7 0 5 px, 12 px weight 520, glyph 13 px + label; 18 px / 11 px inside two-line table cells. Ground is the layer soft colour, text the layer text colour (`.rx-type`). On the plate it uses plate-3 with the plate text tokens. Solid variant (`--solid`, layer fill + ink) only in the record header kicker when the type is the page subject.

Type → glyph → layer:

| Types | Glyph | Layer |
|---|---|---|
| Payment, coinbase, asset lock, asset unlock | arrows, coin, lock | Core |
| ProRegTx, ProUpServTx, ProUpRegTx, ProUpRevTx, quorum commitment, MnHF signal | node, quorum, flag | Network |
| Identity create, top-up, update | person, plus | Platform |
| Credit transfer, credit withdrawal | arrows, up-arrow | Platform / Core |
| Shield from asset lock, shielded transfer, shielded withdrawal | shield | Core (from/to Core) / Platform |
| Data contract create/update | cube | Platform |
| Document create/replace/delete/transfer/purchase | document | Platform |
| Token mint/burn/transfer/freeze/claim/… | token | Platform |
| Masternode vote | ballot | Network |

### 6.7 `DataTable`

Desktop:

- The table sits in its panel with rules and no box of its own: the first and last cells have no side padding, so the rules run the width of the panel's content and line up with the text above.
- Header: 13 px weight 520 `--dh-ink-2`, 9 px × 12 px, sticky under the bar on its panel's ground, 1 px bottom rule in `--dh-line`. Sortable headers are buttons; the sorted one is ink with ↓/↑ in brand blue and `aria-sort`.
- Rows: 8 px × 12 px (feeds: 7 px), 1 px `--dh-line` rule, middle aligned, no zebra. Numeric columns right-aligned and tabular. Two-line cells (`.rx-2l`): primary 14 px, secondary 12.5 px `--dh-ink-2`.
- Hover: `--dh-hover` ground. Focused row (`j`/`k` or keyboard): `--dh-select-soft` ground and a 3 px `--dh-select` inset keyline on the left. Whole-row links via `rowLink`; inner chips and filter buttons stay separately clickable.
- Click-to-filter cells (country, version, host) are ghost buttons that show an underline and a filter glyph on hover.
- `dense` (the masternode list): 13 px type, 5 × 7 px cells and a 41 px row, so a dozen columns fit 1440 px without the table scrolling sideways. A cell that would push the table wider gives way first (`.rx-clip`, ellipsis, full text in its `title`). Use it for a long list that is read across, as the old site's masternode table was; a short list keeps the normal row.
- Tools row above (14 px under it, no rule): segmented type filter with counts, search input (grows), filter buttons (`is-on` = brand ring and value), "Filters n" on phone. Active-filter row, plain: match count, removable tokens, Clear, sort description.
- Foot (`.rx-tfoot`): the pager ("1–22 of 2,207", Previous/Next), and the table's `SourceLine` only when no section or page line covers it. A table with neither has no foot. Infinite lists show a 40 px "Loading more" row with a skeleton.
- Keyboard hints (`j` `k` move, `↵` open) are not printed under every table. They show as a small chip at the table's lower right while a row has keyboard focus (`.rx-tkeys`, ≥ 641 px), and the shortcuts dialog lists them.
- **Live** (`live.newRowIds`): new rows slide down 8 px and fade in over 240 ms, then their ground flashes in the layer flash colour and fades over 1.2 s. While the pointer is over the table or a row has focus, inserts queue and a "3 new blocks · show" pill appears above the table instead.
- States: loading → 8 skeleton rows at real row height; empty → `Empty` spanning the table; error → `ErrorState` row with Retry.

Paging: `page` shows "1–22 of 2,207" + Previous/Next (small secondary buttons, Previous disabled on page 1); `cursor` shows only Previous/Next with "Newer"/"Older" labels for time-ordered lists; `infinite` appends with the loading row and keeps a "Back to top" link in the foot.

Phone (`phone="cards"`, default) — each row becomes a 2-column block, 10 px above and below, no side padding, 1 px rule between rows. Aim for two lines a row: a title with its state or age, then one line of detail; and no label the row does not need (`/changes`: the masternode and when, then the change with its block at the right). Column `phone` meta places cells:

| meta | Position |
|---|---|
| `title` | row 1, left; 15 px ink; the row link stretches over the whole card |
| `primary` | row 1, right; right-aligned (status, age) |
| `secondary` | row 2, left and right (`u`, `s` slots in the mockup) |
| (no meta) | full-width line below, label prefix from the header ("Paid 2,569,990") |
| `hidden` | not shown |

Masternode card: nodeprint + IP:port + type tag | Answering; version | country + city; "Paid 2,569,990 · 5 min ago".

**The masternode list at 1440 px** is one dense table of twelve columns, in the old page's order: ProTx, address, country, hosting, version, protocol, status, uptime 7d, uptime 30d, last paid (age, with the blocks since), registered (height and age) and PoSe. Above it sit one row with the status mix (legend and stack bar) and one row of filters (type, search, status, version, country, hosting, columns, export), so the first row is on the first screen. The page shows 100 rows a page. In Decentralized only mode the crawl's columns are left out, with one notice. The ProTx cell keeps 8.5 rem so the hash reads as `00ae93…0633`; city and hosting give way first (`.rx-clip`). At 1024 px the table scrolls inside its block. On a phone the head reads claim, paragraph, source line, and only then the view switch and the buttons.

**Proposals** (`/governance`, `.rx-proptable`): the name cell starts 14 px in from the status edge, so the 3 px edge never cuts the first letter. On a phone each proposal is a card: the name and its status on the first line, the amount and the end date on the second, the status edge down the left; the vote columns are left to the proposal's own page and nothing scrolls sideways.

`phone="scroll"` (wide numeric tables such as rich lists and epoch history): the table keeps its columns and scrolls sideways inside its own block (never the page), the first column sticky on the page ground with a 1 px right rule, and a 24 px fade on the scrolling edge.

A table that is wider than its box at desktop does the same (`data-wide` on the scroll box): it scrolls inside the box, the first column stays in view, and a fade on the right edge says there is more. The evonode list uses this, so a column at the right is not cut off with no hint, and sorting a right-hand column does not lose the evonode. A last-block cell is one line, the height in full; its time is the cell's title.

### 6.8 `Tabs`

Links, not buttons. 44 px high, 22 px gap, 14 px weight 520 `--dh-ink-2`; current tab ink weight 620 with a 3 px layer keyline on the bottom edge (rounded top corners). Counts: 18 px pill, 11 px 600, `--dh-chip`. Scrolls horizontally on overflow with no visible scrollbar. The current tab is brought into view inside the bar only (the page does not move), and a side with more tabs fades out over 36 px (`data-more-start`, `data-more-end`), so a cut label reads as "more this way", not as a clipped word. A `disabled` tab is `--dh-ink-3`, not focusable, with its reason in a `title` ("No tokens on this identity"). Focus is a 2 px inset ring (the row clips outlines). The tab bar is sticky under the bar on record pages, on the canvas with a 1 px rule.

### 6.9 `SourceLine` and `LiveDot`

Compact mark (the family source tag): 20 px min height, 1 × 6 px padding, 1 px dotted `--dh-line-2` border, 3 px radius, transparent ground, 12 px weight 520 `--dh-ink-2` (6.0:1 or better on every card surface in both themes), 12–13 px glyph. Wording is ARCHITECTURE.md §7.3; the looks:

| Stamp | Look |
|---|---|
| `sdk`, proved — Proof-checked | `--dh-good` text, solid border at 45% good; shield-check glyph; a button that opens the proof inspector (hover: good-soft ground) |
| `sdk`, not proved — Served by DAPI · not proved | neutral, antenna glyph |
| `sdk-cold` — Indexed by Platform Explorer · checking… | neutral, database glyph, 12 px spinner in place of the age |
| `dapi` — Served by DAPI | neutral, antenna glyph; the serving node in a tooltip |
| `pe` / `hyphen` — Indexed by … | neutral, database glyph |
| `hyphen` fallback — Indexed by Hyphen · DAPI busy / unreachable | neutral; "DAPI unreachable" also turns the mark `--stale` |
| `radar` — Crawled by Radar (· an earlier crawl) / Checked by Radar | neutral, radar glyph |
| `local` — Computed in your browser | neutral, cpu glyph |
| `rate` — Price from … | neutral, coin glyph |

ARCHITECTURE.md lists a glyph only for Proof-checked; the glyphs above are part of the look and every mark keeps its words, so the glyph never carries meaning alone.

Age follows after a middle dot ("· 12 s ago"). The mark turns `--dh-warn` with a dashed border in the same colour (`--stale`) only when the source is past its own limit: its health says stale or degraded, DAPI is unreachable, or its age has passed both the stamp's own limit and a floor of 10 minutes (30 for a crawl). A read that is a few minutes old is quiet ink. When the source is down: `--dh-bad` text, dashed bad border, "isn't answering · last good 4 min ago" (`--down`). Joined sources render one mark per source. Examples of every state: the States section of `mockups/index.html`.

**How many, and how loud (the density rule).**

- **One visible source line per section.** It names every source the section's figures use, one mark per source. The section builds it: every card, stat, key-value row and table inside reports its stamps to the nearest `Section` (or to the page head, outside one) and draws no mark of its own (`SourceSection`, `useSectionSource`). Nothing has to be wired by hand, and a part that loads late joins the line when its read lands. The marks keep `data-source`, `data-proved`, `data-fallback` and `data-state`.
- **A section's own stamps come first, and hide nothing.** Stamps passed as `source` speak for their sources while the parts inside are as fresh. A part's stamp of the same source is still collected: one that trails the newest height or was read well before the section's own joins the line, so a stale or failing read cannot hide behind a fresh one.
- **Which stamp speaks for a source.** The figure read most recently at the newest height. A figure that has trailed its source's newest height for 8 s, or was read more than 30 s before the others, takes over the mark, so the line never looks fresher than its oldest figure and never looks stale because nothing has changed since the last block.
- **Per-figure detail on demand.** A figure's own mark (source, age, the node that answered) shows under it on hover and on keyboard focus, without moving the layout. A proved figure's mark there, and in the section line, is the button that opens the proof inspector.
- **What a part reported is on the part.** A `Stat`, `Card`, `KeyValue` row or table that hands its stamps to a line carries `data-reports`, one word per source (`sdk:proved`, `radar`, `hyphen:busy`). A test of one part's provenance asserts that attribute, or the stat's own mark, and where the proof is the point also that no unproved `sdk` mark is on the line. The line itself is shared, so it cannot prove what one part read.
- **Dialogs, hover cards and sheets start no line and join none.** Their content is wrapped in `NoSourceSection`, so a mark inside one is drawn where it is read and never lands on the line of the page behind it.
- **A search hit** hands an unproved stamp to its group's line; a proof-checked hit keeps its mark on the row, because the proof belongs to that one record.
- **No figure twice.** A value is stated once per page, where it matters most.
- **The line says the data's age, not the request's.** An index that trails its chain by two blocks or more (or five minutes, where it gives no block count) shows that lag where the age would be ("Indexed by Hyphen · indexed to block 2,571,148 (9 minutes behind)"). While the live connection is stopped, a DAPI stamp ages from the last live event, so the line does not restart at "0 s ago" on every poll. A crawl stamp that only knows when it was fetched reads "Crawled by Radar" with no age.
- **A line that mixes proved and unproved reads names its figures.** Each `sdk` mark is followed by up to three of the figures it covers ("Proof-checked: Balance, Revision", "Served by DAPI · not proved: Names"), then "+N".
- **Calm unless wrong.** The resting mark in a section or page line has no border, no ground and no glyph: 12 px `--dh-ink-2` text, marks separated by space. A glyph appears with Proof-checked, stale and down, and stale and down take `--dh-warn` and `--dh-bad` text; the dashed box is kept for a mark that stands alone on a card. Colour is reserved for a source that is actually stale or down, and shows at the section line. A page that shows a figure keeps it fresh for as long as it is on screen, so an open tab does not drift into the stale look by itself: the home page reads the Platform tip again once a minute and the census every five, and an index figure read at the newest block is not aged at all, because nothing newer exists to read. Proof-checked keeps its good green and its shield glyph, and underlines on hover: it is a control, and it is good news.
- Every page built on `PageFrame` follows this rule, and so do the home page and `/mn/{hash}` (its line is in the record header). The Core record pages built on the Core band (`/block/*`, `/tx/*`, `/blocks`) keep one line per section head, and `/status` keeps a mark per card because the sources are its subject (its body is a `NoSourceSection` under a `PageFrame` head).

`LiveDot`: 8 px dot, always followed by a word. Health states: `live` and `ok` → `--dh-good` with one 900 ms ring pulse each time data lands (not on a loop), word "Live"; `slow` → `--dh-good`, no pulse, "Slow"; `degraded` and `stale` → `--dh-warn`, "Behind"; `down` → `--dh-bad`, "Down"; `unknown` → `--dh-ink-3` hollow dot, "Checking". Paused feeds use `--dh-ink-3`.

**Live/Pause control** (every auto-updating feed, WCAG 2.2.2): a 26 px pill on `--dh-good-soft` with the `LiveDot`, "Live" and a pause icon button; paused, it turns neutral (`--dh-chip`) and reads "Paused · 4 new" with a play button.

### 6.10 `Empty`, `ErrorState`, `Skeleton`

- `Empty`: centred in the card body (28 px top, 30 px bottom), 32 px tile in `--dh-chip` with a relevant glyph, 15 px weight 620 title, one or two lines of 14 px `--dh-ink-2` body (max 46 ch), optional secondary button. Kinds and copy:
  - `none-yet`: "No transitions yet" + why.
  - `no-match`: "Nothing matches these filters" + Clear filters.
  - `not-found`: "Not found on Mainnet" + "Found on Testnet →" when it exists there.
  - `unsupported-network`: "Testnet doesn't have this yet" + a link to the same page on Mainnet.
  - `blocked`: "Hidden by the operator" (tile `--dh-warn-soft`) + a link to the policy.
- `ErrorState`: same layout, bad-soft tile with an alert glyph, title says what failed and from where ("Platform Explorer isn't answering"), body says what still works, Retry is a secondary button. `compact` is a single 40 px row for table bodies.
- `Skeleton` shapes: `line` (12 px high, 4 px radius, widths vary 55–90%), `block` (any size, 10 px radius), `stat` (label line + 120 × 26 px value), `row` (the table's real row height with cell-width lines), `chip` (20 px glyph square + 80 px line, 6 px radius), `chart` (the chart's height with 12 faint bars). They use `--dh-sunken` with a 1.4 s shimmer (`linear-gradient` sweep, the only gradient allowed besides the plate grid); radius matches the shape (chips 6 px, stats 10 px, lines 4 px). Reduced motion: static blocks.

### 6.11 `Sparkline`, `Meter`, `Chart`

- `Sparkline`: 1.75 px line in the layer line colour, 14% area, last point as a 3 px dot with a 2 px surface ring when `highlightLast`. Default full width × 36 px. No axes; the `label` and an `aria-describedby` summary carry the meaning.
- Bar strips (`.rx-bars`): 56 px high, 2 px gaps, 2 px top radius, layer line colour at 90%; `dim` bars at 35% for incomplete periods.
- `Meter`: 8 px track (`--rx-track`, 13% ink on any ground, so it shows on the dark page, a band and the plate alike), 4 px radius, fill in the layer line colour or the threshold tone; `--lg` is 14 px. `marker`: a 2 px ink tick 4 px taller than the track with its label above.
- Stack bar (status mix): 14–16 px, 4 px radius, 2 px gaps between segments, min segment 3 px, always with a legend that has counts. A share of named parts (versions) takes the categorical slots, one per key, with the rest in `--dh-ink-3`; a share of states takes the status colours.
- `/internals` histories are `Chart`s, not sparklines: each plot is the width of its card, has a title, a value axis with its unit and a hover value.
- Uptime strip: one cell per day Radar has crawled, up to 90 (masternode page), 2 px gap, 34 px high, good/warn/bad; 30-cell compact form 2 px wide × 14 px in tables. A tooltip and a hidden text summary ("Missed 9 of 48 checks on 5–6 Sep") per bad stretch.
- Epoch clock: 18 px track, 9 px radius, `--rx-plat-line` fill, blocks-so-far tick, end time and "Ends in about 7.4 days" at the right.
- Activity calendar: 7 rows × 53 columns of square cells that fill the card width (about 10 px in the 1440 layout), 3 px gap, 2 px radius; levels 1 / 2–4 / 5+ in `--rx-cal-1…3`; empty days `--dh-sunken`. Month labels under it. Each cell's count is in its accessible table equivalent, not only in a tooltip.
- `Chart` (ECharts): §7. `loading` shows the `chart` skeleton at the chart's height.

### 6.12 Value flow and settlement (tx page)

- Flow: SVG 1060 × 270; inputs at x = 300, outputs at x = 760; nodes are 8 px bars in the layer fill (change `--dh-line-2`, fee `--dh-warn`); ribbons are cubic curves at 22% fill (change 14% ink-2, fee 35% warn). Amounts tiny relative to the largest get a 16 px minimum height and the caption says so. Labels: two lines beside each bar, the value (13.5 px weight 650) above the identity (address mono 12 px brand-ink, a pool, or "· change"), so neighbouring labels never share a row; no two label boxes may overlap. An address is a link to its address page: brand-ink, underlined on hover and focus, with a 2 px brand-ink focus ring; a pool, a fee and a label with no address are plain text. At 900 px and below: one 22 px stacked bar plus a ruled legend (address as a link, change, fee with amounts). The table form links each address too.
- Settlement: shown only while the transaction is not settled (not mined, or mined and not ChainLocked), and kept on a page that watched it settle. A mined, ChainLocked transaction has no settlement card: its header carries the lock and its Mined figure the time and a link to the block. Up to four steps share the row equally (stacked on phone), each a 28 px round node holding the step's glyph, on a 2 px line. A step is green only if it happened. Done: `--dh-good` filled node with a check, and the line to the next step is good only when that step is done too. An InstantSend lock is done once two sources report it ("InstantSend locked"). Pending (the step the transaction waits at, and a lock only one source reports, which is still being checked): hollow node with a `--rx-core` ring and a soft halo of the same hue. No step is amber. Unknown (Hyphen is the only source): hollow node with a dashed `--dh-ink-3` ring. Skipped (mined with no InstantSend lock) and future: hollow node with a `--dh-line-2` ring and a `--dh-line-2` line. Titles of unknown, skipped and future steps are `--dh-ink-2`. A ChainLock only one node reports is not a lock: its step stays pending, "waiting for the masternodes to ChainLock the block". The detail text and the marker always agree. Each step: node, then a 14 px weight 620 title and 13 px time and detail. While a transaction is unmined its InstantSend step and header chip hold the room of every wording they may take (waiting, checking, locked), so the lock arriving changes colour and words and moves nothing.
- Revocation reason: the label is Dash Core's name with its code ("Termination of service (reason 1)"), and a hint says the names follow Dash Core's definitions (`src/evo/providertx.h`): 0 not specified, 1 termination of service, 2 compromised keys, 3 change of keys.

### 6.13 Source down on a card

When `useSourceHealth` reports the card's source down, the body drops to 74% opacity with a greyscale filter (45% failed colour contrast) and an overlay band (bad-soft, 1 px bad border, 8 px radius) sits over its top: "Platform Explorer isn't answering · showing data from 4 min ago · Retry". Stale keeps full opacity and only the `SourceLine` changes.

### 6.13a Unavailable in Decentralized only mode (`Unavailable`) and the header mark

Not an error and not a warning: the viewer chose this, so the state is calm and says how to undo it.

- **Full.** The `Empty` layout: a 32 px tile in `--dh-chip` with a shield glyph (never the alert glyph, never bad-soft or warn-soft), a 15 px weight 620 title that names what is missing and what it needs ("The rich list needs an indexer"), one line of 14 px `--dh-ink-2` body ("Decentralized only mode reads only DAPI nodes and the Platform SDK."), then a secondary button "Use all sources" and a text link "About sources" in one centred row that wraps (gap 6 × 14 px). Used once where a page's whole content is missing.
- **Compact.** One row, 40 px minimum, 14 px `--dh-ink-2`: shield glyph, the title, and the same secondary button pushed to the right edge; it wraps under the title on a narrow screen. Used inside a page that still shows data, at most once per missing section.
- **Never** a wall of them, never over a card as an overlay (§6.13 is for a source that is down), never with a Retry.
- **Header mark.** A shield glyph in a 24 px square in the bar, before the Core tip: 1 px `--dh-line-2` border from 1101 px (none below, where the bar is tight), `--dh-r2` radius, `--dh-ink-2`. No fill and no status colour: it states a setting, not a problem. No word beside it, because the bar's room belongs to search; "Decentralized only" is its accessible name and the tooltip says what the mode does. Hover is `--dh-hover`, focus the family ring. It links to Tools → Sources.
- **Phone strip.** Below 412 px the bar cannot take the glyph without cutting the product name, so a strip sits directly under the bar instead: full width, 28 px, `--dh-sunken` with a 1 px `--dh-line` bottom border, the shield glyph and "Decentralized only" in `--dh-fs-sm` `--dh-ink-2`, left-aligned at the page gutter. The whole strip is the link. It is not sticky.

### 6.14 Search palette (`CommandPalette`)

- Opens with ⌘K / Ctrl+K or `/`, from the bar's search box or the home page's "Search Radar" button. A phone's Search tab opens the search page instead. The bar's search box is a link to `/search` drawn as the field it leads to (36 px, 10 px radius, a search glyph, "Search blocks, transactions, addresses, identities, names…" and a `/` key hint), so it works without scripts.
- Scrim `rgba(6,14,22,.5)`. Panel 680 px wide (`min(680px, 100vw − 32px)`), top 9vh, max-height `min(640px, 82vh)`, 14 px radius, `--dh-raised`, deep shadow plus a 1 px line ring. Opens with a 160 ms fade and 6 px rise; closes instantly.
- Input row 56 px: a 20 px search glyph and a 17 px input. Under it, in 13 px `--dh-ink-2`: what the query looks like ("Looks like a block height"), "Searching…" while lookups are out, and which lookups did not answer. A typed secret gets one plain sentence and no results.
- Results: groups with 12 px weight 600 headings. A row is 38 px (44 px on a phone): the kind's glyph in its layer's hue, the title and a 12 px detail line, then at the end a Proof-checked mark when the hit was proved and the kind as a small badge. The selected row is on `--dh-select-soft` with a 2 px `--dh-select` edge. A guess is set apart by a dashed outline and the heading "A guess, not a result".
- Groups, in order, only when non-empty: pages first for a word, results first for anything that is an ID, a hash, an address or a number; then "See all results for …", which opens `/search`.
- With nothing typed the palette lists the pages a reader most often wants ("Go to"), each with its section at the end of the row.
- Phone: the panel takes the screen's width 8 px from each edge.

### 6.15 `LinkOut` (Governance, Bridge, other explorers)

Radar never asks for keys. Actions that need them leave Radar through `LinkOut`:

- Inline: secondary button with a 24 px app tile (Governance `#0070C4` with a ballot glyph, Bridge `#25B8A6` with a bridge glyph, white/ink glyph) + label + external glyph ("Vote in Governance ↗", "Manage in Bridge ↗"). Never amber. The link goes to the most specific page the app has for the record and the network; where the app has none (Governance has no page per masternode), it goes to the nearest page and the label stays honest about the action.
- Card (home "Act on what you see"): 40 px tile, 17 px title, one-line description, external glyph top right; 1 px line, hover border `--dh-line-2`.
- Explorer cross-links (PE, Hyphen, Insight) are plain text links with the external glyph in record footers.

---

## 7. ECharts theme

Charts read tokens at mount and on theme change (`getComputedStyle(document.documentElement)`), then call `setOption` with this theme. Inside the plate, read from the plate element instead so the island values apply.

```js
export const radarChartTheme = (t /* resolved token values */) => ({
  color: [t['rx-series-1'], t['rx-series-2'], t['rx-series-3'], t['rx-series-4'], t['rx-series-5'], t['rx-series-6']], // §4.3; a single series is drawn in t['rx-l']
  backgroundColor: 'transparent',
  textStyle: {
    fontFamily: "'Sofia Sans Variable', system-ui, sans-serif",
    fontSize: 12,
    color: t['dh-ink-2'],
  },
  grid: { left: 8, right: 8, top: 16, bottom: 24, containLabel: true },
  categoryAxis: {
    axisLine: { lineStyle: { color: t['dh-line-2'] } }, axisTick: { show: false },
    axisLabel: { color: t['dh-ink-2'], fontSize: 12, hideOverlap: true }, splitLine: { show: false },
  },
  valueAxis: {
    axisLine: { show: false }, axisTick: { show: false },
    axisLabel: { color: t['dh-ink-2'], fontSize: 12 },
    splitLine: { lineStyle: { color: t['dh-line'], type: [2, 4] } },
  },
  timeAxis: { /* as categoryAxis */ },
  line: { symbol: 'none', lineStyle: { width: 1.75 }, areaStyle: { opacity: 0.14 }, emphasis: { focus: 'series' } },
  bar: { barMaxWidth: 18, barCategoryGap: '24%', itemStyle: { borderRadius: [2, 2, 0, 0] } },
  pie: { itemStyle: { borderColor: t['dh-surface'], borderWidth: 2 } }, // donuts only, never pies
  tooltip: {
    trigger: 'axis', backgroundColor: t['dh-surface'], borderColor: t['dh-line'], borderWidth: 1,
    padding: [8, 10], textStyle: { color: t['dh-ink'], fontSize: 12.5 },
    extraCssText: 'border-radius:8px;box-shadow:0 8px 24px -8px rgba(0,30,50,.35);',
    axisPointer: { type: 'line', lineStyle: { color: t['dh-ink-2'], width: 1 } },
  },
  legend: { show: false },              // legends are HTML (.rx-legend) under the chart, drawn by Chart for two or more named series
  dataZoom: { borderColor: t['dh-line'], fillerColor: t['dh-brand-soft'], handleStyle: { color: t['dh-surface'], borderColor: t['dh-line-2'] } },
  animationDuration: 400, animationDurationUpdate: 240, animationEasing: 'cubicOut',
})
```

Rules:

- Default height 200 px (cards), 280 px (chart pages). Bars for counts per period, lines for levels over time, stacked bars for composition over time, donut only for a single composition with ≤ 5 parts. No 3D, no gradients, no dual axes.
- Legends and axis titles are HTML around the chart so they follow the family type; the chart's `label` names it for screen readers and `table` is the accessible equivalent (a "Show as a table" link toggles it visibly).
- Charts that share an x-axis on one page share a `group` so tooltips and brushing link.
- Under reduced motion set `animation: false`.

---

## 8. Map (`/map`)

`/map` answers "where does the network run, and how concentrated is it?". The locations are city centroids from DB-IP, so the page draws cities, not streets: the land is Radar's own vector outline, with no map library, basemap or tiles.

The map is the page. In a view at least 860 px wide and 520 px tall it fills everything to the right of the navigation column and under the bar: no width cap, no card frame, no footer, and the page itself never scrolls. Everything else lies over it. In a narrower view, or a shorter one (where the rail would have no room for the latest blocks), the map is a block across the top of a page that scrolls (46% of the screen's height, 280 to 520 px), and the same parts follow it down the page in this order: the picked city or masternode, the panel, the latest blocks. The styles and the script decide this by one condition, `(width < 860px) or (height < 520px)` and its exact opposite, so they agree at every size, fractional widths included.

- **Markers, not discs.** One marker per city, drawn in the Core blue (`--rx-core`, its count in `--rx-core-ink`). A lone node is a 4.5 px dot; from two nodes the marker is a circle with its count written inside, abbreviated from 1,000 ("1.6K"). A marker's radius is in screen pixels and does not follow the zoom: `9 + 2.4 × ln(n)` px, capped at 27 px, so the number carries the size and the circle only hints at it. A circle has a 3 px halo of the same blue at 26%, and a 1.25 px rim in the sea's colour between the two.
  - **Markers never touch.** Cities whose markers would come within 3 px of each other at the current zoom are drawn as one marker with the summed count, at their centre weighted by count; the closest pair merges first (`clusters.ts`). Zooming in parts them, down to single cities. The markers are worked out once per quarter octave of zoom, rounded down, so they do not flicker while the map is dragged and never touch between two levels. The levels are nested: each level's markers are made by merging the markers of the next closer level, so a marker only ever parts as the map comes closer and a city that stands alone never goes back into a marker. A marker keeps the identity of its largest member; one that appears pops in (160 ms).
  - **The deepest zoom** is where the two cities hardest to tell apart stand alone, never less than 16 times the world's scale and never more than 48 px per map unit (about 50 times the world's scale on a 1440 px screen, where the frame is some 1,000 km across): closer than that the simplified coast is a few straight lines. Cities too close to part by then (Sydney and North Sydney, 3 km apart) stay one marker at every zoom.
  - **Names.** A marker that is one city has its name beside it when there is room (12 px, weight 600, a halo in the sea's colour), largest first: 10 names with the whole world in view, more as the map comes closer; a lone dot is named only from three times the world's scale. A merged marker has no name. Names are set for the part of the map in view, less what the panel covers: a city outside it takes none of the names, a name never reaches past the frame, and markers outside it still keep names off them. They are set again when the zoom level changes and 120 ms after the map comes to rest, not while it is dragged. Hovering a single city says its place, count and share; hovering a merged marker says how many nodes in how many cities, its share, its largest city, and "Click to zoom in". A marker whose cities no zoom parts lists them instead, each with its count (six lines at most, the last "and N more"), and offers no zoom.
  - **Clicking** a single city picks it (`?place=`, its card, a 2 px `--dh-ink` ring). Clicking a merged marker flies the map to fit its cities, so it parts; clicking one whose cities no zoom parts picks its largest city, and the others are picked from the rankings. Picking a city anywhere (the rankings, the address) flies the map to the first zoom level where that city stands on its own marker, or with only the cities it never parts from, in the part of the map no panel covers. A city picked from the rankings outside the region in view takes the map to itself, not to the world. When the panel opens over a picked city, the map moves it back into the open; a city still in the open stays where it is. The masternode in the address has the same ring: on its city's marker when it is counted, on its own spot when it is not (PoSe-banned, the other type, or filtered out), with a sentence saying why and a link to count it.
  - **Nothing on the map marks the newest block.** The ring that used to pulse on the payee's city is gone; block pings belong to the home map (§1.1).
- **The land** is the home page's (§1.1): `--dh-surface` land with coast and border lines, on a `--dh-sunken` sea that is the globe's own outline in Equal Earth, with meridians and parallels every 30° at 7% ink. Outside the globe is the page's ground, so the map has no edge inside the view.
- **The reader can move it.** Drag to pan. A plain scroll over the map zooms about the pointer (no key held), as do pinch, the + and − buttons and a double-click; a third button puts the view back. Scrolling inside a panel scrolls that panel. On a narrow or short screen the page scrolls, so there the wheel zooms only with Ctrl or ⌘, and a one-finger drag pans the page until the map is zoomed in. The region presets (World, Europe, Americas, Asia and Oceania) are a small segmented control on the map and are kept in the address; the reader's own pan and zoom are not. The world, or a region, is fitted into the part of the map the panel leaves open, and glides there when the panel folds or opens.
- **The panel (top left, 360 px, `--dh-surface`, 1 px line, `--dh-shadow-pop`).** In order: the page's `h1`, which is the claim ("Half of the 2,091 masternodes run in 3 cities", or, when one city holds more than half, its share and name; 20 px); the same by country and by hosting provider in one sentence; the page's one source line; the scope switch (Masternodes, Evonodes, All reachable addresses); the search field; what is left out (PoSe-banned, unplaced) and the active filters as removable chips; then the rankings and one sentence on what a dot and a circle are. The panel is as tall as its content, up to the map's height less 12 px each side; the ranking's list then scrolls in its own box, and the panel's body scrolls only when even that does not fit.
  - **Rankings** take turns under three tabs (Cities, Countries, Providers; kept in the address as `rank`): a stacked share bar (12 px, the five largest in `--rx-s1…5`, the rest `--dh-line-2`, the unknown hatched) with a 2 px `--dh-ink` tick at half, one line saying what the tick marks and what picking a row does, then every group, largest first: rank, flag, name, count, share, and a bar of its count against the largest behind the row; a dashed rule with "Half of the total above" after the row that reaches half. The list loads 20 more rows as it is scrolled. Picking a city rings it on the map; picking a country or a provider counts only its masternodes.
  - **It folds away.** A button in its top right corner folds the panel to that button alone, so the map is unobstructed; the headline stays for screen readers. A city picked while it is folded is scrolled into view in the rankings when it opens. Nothing about it is remembered across pages.
- **The right side (320 px):** the picked city's card or "This masternode" when there is one, and under it the latest blocks: three rows on a wide screen (four on a narrow one), each a block's height and age and where the masternode it paid runs, with one line under them when Radar's list is behind the chain. The rail ends above the zoom buttons and scrolls inside itself when a card makes it taller than that.
- **The corners:** the regions at the bottom left of the open part of the map, the zoom buttons at the bottom right, and beside them the DB-IP and Natural Earth credit in 11 px (a licence requirement; under the map on a narrow screen, above the zoom buttons from 860 to 1099 px).
- **Without the crawl** (Decentralized only mode) the land is drawn with no marker, and the panel holds the headline "Map" and the one `Unavailable`. While the crawl loads, the panel holds the tools and skeleton rows over the land; when nothing is counted, it says why and offers to clear the filters only where a filter is the reason.

The **home map and minimaps** are the same land and projection (`ui/world-map.ts`), drawn from Radar's geo document. The record minimap ("Where it is" on `/mn/*`) crops to the node's region, draws the node as a focus ring, and links to `/map?protx=…`.

---

## 9. Motion

Motion shows that something changed or arrived. It never decorates.

| Event | Motion | Duration / easing |
|---|---|---|
| New row in a live table | slide down 8 px + fade, then layer flash fading out | 240 ms `--rx-ease-out` (`cubic-bezier(.16,1,.3,1)`), flash 1200 ms ease-out |
| New block in the two-lane chain | enters from the right 24 px, the oldest leaves; tie line draws in | 520 ms `--rx-ease-out`; tie 400 ms |
| Stat value change | digits roll down .45 em | 240 ms |
| Freshness dot on data landing | one ring pulse | 900 ms |
| New Core block, on the home map | two rings leave the payee's city and fade (§1.1) | 2.4 s each, 0.6 s apart |
| Map marker appearing as a merged one parts | fade + scale from 55% | 160 ms (`--dh-dur-2`) |
| Map flying to a region, a picked city or a merged marker's cities | pan and zoom together | 240 to 500 ms, ease-out cubic |
| Hover card | fade + 4 px rise | 160 ms `--dh-ease` |
| Palette open | fade + 6 px rise; close instant | 160 ms |
| Tabs, buttons, hovers | colour only | 90 ms (`--dh-dur-1`) |
| Skeleton | shimmer sweep | 1400 ms loop |

Rules:

- Nothing loops forever except skeleton shimmer while loading and the pending settlement step.
- Live feeds pause on hover/focus of the list and offer Live/Pause (§6.9). Paused feeds count what arrived.
- A tab that is hidden stops animating and catches up silently on return.
- **Reduced motion** (`prefers-reduced-motion: reduce`, also the family `--dh-dur-*: 0ms`): no slides, rolls, pings or shimmer. New rows appear in place with a static layer-flash background that clears on the next update. The live region still announces ("New Core block 2,569,993").

---

## 10. Testnet frame

Testnet must be impossible to mistake for mainnet, on every page, in both themes, including screenshots.

- A fixed 4 px inset frame in `--rx-testnet` (`#F2C230`; dark `#F2C94C`) around the viewport, above content, pointer-events none, with the network's name hanging from its top edge.
- The bar's network control reads "Testnet" with a hollow dot, on `--rx-testnet-soft` with a `--rx-testnet` edge. A devnet's dot is dotted and the frame dashed.
- Any "Mainnet" label in the page (home kicker, search classifier, empty states) becomes a `.rx-tnbadge`: 22 px, `--rx-testnet` ground, `--rx-testnet-ink` text, 12 px weight 650, "Testnet".
- Fiat values are hidden on testnet.
- The testnet yellow is not amber: it is lighter and greener, never used for buttons, and only appears with the word "Testnet".

Mockup: `home.html?testnet`, shot `shots/home-testnet--desk-light.png`.

---

## 11. Phone navigation

- A fixed bottom tab bar (`PhoneTabs`), 57 px + safe area, five tabs with 22 px icons and 11 px labels: **Home, Core, Network, Platform, Search**. The current tab is ink with a 2 px brand rule over it and its icon in brand ink; others `--dh-ink-2`. "Search" opens the search page, whose field takes the keyboard. `--dh-tabs-h` is the bar's height, so the page, the footer and the scroll padding clear it.
- The bar keeps the drawer's button, Radar's mark and name (the mark alone below 380 px), the live Core height and the network. The drawer holds every page, Settings, the theme and the dashhq tools.
- The page rail and record tabs scroll horizontally; the current one scrolls into view.
- **Page rail:** every page maps to one rail item, a record to the list it belongs to (`/identity/*` to Identities). That item carries `aria-current="page"` and a 2 px layer underline. Where the rail scrolls, the links fade out under an 18 px gutter that holds the chevron, so a chevron never sits on link text. The unit switch is on its own line under the rail.
- Placeholders are dimmer than typed values in both themes (`--rx-placeholder`).
- Tables become cards (§6.7). Filters collapse to a "Filters n" button that opens a bottom sheet.
- Hover cards are off; chips navigate on tap and copy buttons are always visible (40 px targets via the family touch rules).
- The home hero stacks: the claim, the paragraph, the buttons, the six readouts two per row, the source line, then the whole map. The Core readout sits on the first screen.

---

## 12. Accessibility

Target: WCAG 2.2 AA in light and dark, on the plate and off it.

- **Contrast (measured):** `--rx-core-text` on white 5.9:1, on core-soft 5.1:1; `--rx-plat-text` on white 6.4:1, on plat-soft 5.6:1; white on `--rx-core` 5.1:1; `--rx-plat-ink` on `--rx-plat` 6.0:1; plate ink 13.1:1, plate ink-2 7.5:1, plate brand-ink 8.9:1; on the plate (light and dark plate, plate-2 and plate-3) good is 4.5:1 or more, warn 4.6:1 or more, bad (`#FF8F86`) 4.5:1 or more, control borders (`--rx-plate-ctl`) 3.0:1 or more; testnet ink on testnet 8.9:1. Non-text marks use the `-line` tokens (core 3.5:1, platform 3.7:1 on white); calendar levels are 3:1 or more against empty cells.
- Colour never carries meaning alone: status has words, type badges have glyphs and labels, layer hues are backed by section titles, charts have legends with counts and a table equivalent.
- Focus: family 2 px `--dh-focus` ring with 2 px offset on every interactive element, including chips, table rows (`tabindex="-1"` row focus with the select keyline) and map controls. Links inside horizontally scrolling rows (tabs, band nav) use a 2 px inset ring so the scroll box can't clip it. On the plate the ring is `#8FD0FA`.
- Keyboard: `/` and ⌘K open search; ↑↓ ↵ Esc inside the palette; `j`/`k`/↵ move through and open table rows; Esc closes hover cards and sheets. Shortcuts are listed in table footers and the palette foot, and never fire inside inputs.
- Targets: 24 px minimum (2.5.8); 40 px on touch via the family rules.
- Live regions: one polite `aria-live` region per page announces new blocks (throttled to one message per 10 s), copy confirmations and filter result counts.
- Auto-updating content has Pause (2.2.2), and pausing persists for the session.
- Hover cards are supplementary: everything in them is on the target page. They open on focus and dismiss with Esc (1.4.13), and the pointer can move into them.
- Tables: real `<table>` with `caption` (visually hidden), `th scope`, `aria-sort`; phone cards keep the table semantics (CSS only).
- Charts and maps: `role="img"` with an `aria-label` summary plus the table/list equivalent. The home map has a text list of the busiest places beside it for screen readers.
- Identicons, nodeprints and tiles are `aria-hidden`; the adjacent text names the entity.
- The dialog palette traps focus, restores it on close, and uses the combobox/listbox pattern with `aria-activedescendant`.
- Motion follows §9 under reduced motion.

---

## 13. How a page is composed

1. **Pick the layer** of the page subject: Core, Platform or Network. Set `data-layer` on the page root; every tile, tab underline and chart mark follows.
2. **Record header** (§5.1): breadcrumbs; record header with glyph, type badge, title, full ID + copy, status badges with `SourceLine`s, actions (link-outs, copy link, save); KPI row of 4–5 `Stat`s, the first `size="lg"` and proof-checked if it can be.
3. **Tabs** (record pages): Overview first, then one tab per list with counts. Sticky.
4. **Overview** in a split: main column leads with the page **signature** (§1.2), then the most-asked list as a `DataTable` (8–22 rows, "All n →"). Aside: facts in `KeyValue` cards (registration, keys, usernames, location), each card with its own `SourceLine`.
5. **Cross-layer links** go in their own card tinted with the other layer ("Funded from Core" on an identity, "Platform node" on an evonode).
6. **Act elsewhere**: actions that need keys are `LinkOut`s in the header, never in-page forms.
7. **States**: every query renders through `QueryView`/`DataTable` with loading, empty, error and down looks (§6.10, §6.13).
8. **Phone check**: the header stacks, KPIs 2-up, tables as cards, nothing scrolls sideways except the page rail and tabs.

List pages open with their claim (§5.2), then one panel: tools row → active filters → `DataTable` → foot with sources and pager.

---

## 14. Mockups

| File | Route | Shows |
|---|---|---|
| `mockups/home.html` | `/` | superseded by §1.1 (the mockup shows the earlier scope, pulses and two-lane chain) |
| `mockups/masternodes.html` | `/masternodes` | plate band with status stack and census stats, tools + filters, scannable table with nodeprints, open hover card, phone cards |
| `mockups/mn.html` | `/mn/<protx>` | evonode record header, KPIs, uptime strip, rewards-by-epoch vs the middle 80%, payments, minimap, registration, quorum checks |
| `mockups/identity.html` | `/identity/<id>` | identicon header with Verified, proof-checked balance, activity calendar, transitions, usernames, keys (security level pips), funded from Core |
| `mockups/tx.html` | `/tx/<txid>` | Core band, value flow (phone: stacked bar), settlement steps, inputs/outputs |
| `mockups/search.html` | ⌘K over `/` | classifier row, grouped results, preview, foot hints, testnet hint; full screen on phone |
| `mockups/index.html` | — | links to every mockup, plus a States section: loading skeleton, `Empty`, `ErrorState`, a card whose source is down, every `SourceLine` state and the Live/Pause pill |

Append `?static` to freeze motion (screenshots) and `?testnet` for the frame. Shots: `mockups/shots/<page>--desk-light.png`, `--desk-dark.png` (1440 × 900, full page) and `--phone-light.png` (390 × 844, full page; the search shot is viewport-only).

Data in the mockups is real, captured from the Radar crawl API, Platform Explorer, Hyphen and DAPI on 10 Nov 2026 around 14:30 UTC. Price is $46.20. Where a figure was not available from those sources (for example the mempool size and a few hover-card details), the mockup shows a plausible value.

---

## 15. Departures from the family, to confirm

- **Radar has its own frame.** The family's `dashhq-bar` and `dashhq-footer` are not used. An explorer has more than forty pages in five sections; the bar could show the sections, and the pages needed a second row that scrolled sideways. The navigation column shows all of them at once, and gives the bar's width to search. The family's theme choice (one cookie for every dashhq tool) and its links to the other tools are kept through the family script, in the theme and dashhq tools menus.
- **Radar sets its own type and grounds.** Sofia Sans and JetBrains Mono in place of Archivo and the system mono; a cooler canvas, white panels, 8 and 12 px radii and quieter button edges (§4.0). The family's token names are unchanged, so family components follow.
- **Phone navigation uses tabs.** DESIGN.md keeps core tools on the short menu; Radar has four peer areas plus search and is used one-handed while checking a node or payment.
- **Layer hues as tokens.** `--rx-core/plat/net-*` live in Radar until the shell ships shared per-layer colour tokens for every product.
- **Card source sits in the head.** ARCHITECTURE.md §7.2 says `Card.source` renders in the card foot; the look puts it at the right of the head, next to the figures it describes. The foot keeps navigation.
- **Proof-checked is a button.** The family source tag is a label, never a link; Radar's Proof-checked mark opens the proof inspector, so it is a button with the same look and a hover ground.
- **Tabs carry the layer.** The current tab's underline is 3 px in the layer line colour instead of the family's 2 px selection blue, so a record page's tabs match its header.
- **`Stat` needs a `tone`.** Status figures (answering %, quorum-ready, failures) colour their keyline and value; ARCHITECTURE.md's `Stat` has no prop for it yet.
- **Stale is orange, not amber.** ARCHITECTURE.md §7.3 says the age "turns amber" when stale; the look is `--dh-warn`, because amber is reserved for the primary action.


## 16. Round 9 corrections

- **Headline figures.** Difficulty, supply and blockchain size are read again on each new tip (they change with every block and nothing pushes them). `Stats` shows the shared source badge on the first figure of a source only; a figure read more than 30 s before that first one keeps its own badge, so one that stops refreshing cannot hide behind a current one.
- **Rich list.** Shares are of the circulating supply the Charts page shows (Hyphen metrics), with its source line beside the note. If it is unavailable or the index is stale, the columns, chart and note switch to "% of address balances" and name the denominator. On a phone the concentration chart is six labelled rows (label at the left, value at the end of the bar); on wider screens it stays columns.
- **Status.** The Platform SDK row is probed with one proof-checked epoch read per visit and once a minute after, and reports "Proof-checked at Platform block N, epoch E. That block is X ago."
- **Address live line.** The status and cadence word share one line that wraps as a unit; the arrival notice sits on its own line below on a phone and beside it from 640 px.
- **Governance rows.** A proposal's name is its primary text (ink, weight 650), its short hash is secondary (hidden on a phone, where the vote line takes its place), a 3 px leading edge carries the status (funded good, passing brand, not passing warn, invalid bad, ended `--dh-line-2`) beside the status badge, and Ends is a date without the time (the time is in the tooltip). The filters and the Votes column group are unchanged.
