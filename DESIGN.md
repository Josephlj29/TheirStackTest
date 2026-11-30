---
name: Integra · Scraping Test
description: A labour-statistics bulletin for hiring data. Petrol shell, ochre for live state, teal series bars, hairline rules, zero radius.
colors:
  petrol-night: "#08242e"
  petrol-deep: "#0f3d4c"
  petrol-mid: "#1a5265"
  petrol-steel: "#2d6a7d"
  petrol-slate: "#3a7282"
  petrol-haze: "#7ea6b2"
  petrol-mist: "#aac5cd"
  petrol-pale: "#d3e1e5"
  petrol-wash: "#e8eff1"
  ground: "#f2f5f6"
  paper: "#ffffff"
  ink: "#14232b"
  ink-soft: "#3d5560"
  rule: "#cdd8dc"
  ochre: "#d18a1f"
  ochre-ink: "#2a1a02"
  ochre-soft: "#f6e6cc"
  teal-series: "#2e8b87"
  teal-series-2: "#6fb5b1"
  teal-series-3: "#a9d3d0"
  critical: "#b23a2a"
  critical-soft: "#f7e1dd"
typography:
  display:
    fontFamily: "Barlow Condensed, Arial Narrow, sans-serif"
    fontSize: "30px"
    fontWeight: 600
    lineHeight: 1.1
    letterSpacing: "0.005em"
  headline:
    fontFamily: "Barlow Condensed, Arial Narrow, sans-serif"
    fontSize: "26px"
    fontWeight: 600
    lineHeight: 1.15
  title:
    fontFamily: "Barlow Condensed, Arial Narrow, sans-serif"
    fontSize: "18px"
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: "0.005em"
  body:
    fontFamily: "Barlow, system-ui, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.45
    fontFeature: "tnum"
  label:
    fontFamily: "Barlow Condensed, Arial Narrow, sans-serif"
    fontSize: "13px"
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: "0.08em"
  code:
    fontFamily: "ui-monospace, Cascadia Code, Consolas, monospace"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: 1.55
rounded:
  none: "0px"
spacing:
  xs: "6px"
  sm: "10px"
  md: "16px"
  lg: "24px"
  xl: "32px"
  rail: "280px"
components:
  button-primary:
    backgroundColor: "{colors.ochre}"
    textColor: "{colors.ochre-ink}"
    rounded: "{rounded.none}"
    padding: "0 22px"
    height: "40px"
  button-primary-disabled:
    backgroundColor: "{colors.petrol-pale}"
    textColor: "{colors.petrol-slate}"
  button-secondary:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.petrol-deep}"
    rounded: "{rounded.none}"
    padding: "0 14px"
    height: "34px"
  button-secondary-hover:
    backgroundColor: "{colors.petrol-wash}"
  control:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    rounded: "{rounded.none}"
    padding: "0 32px 0 10px"
    height: "36px"
  chip:
    backgroundColor: "{colors.petrol-wash}"
    textColor: "{colors.ink}"
    rounded: "{rounded.none}"
    padding: "2px 4px 2px 8px"
  chip-preset:
    backgroundColor: "{colors.ochre-soft}"
    textColor: "{colors.ochre-ink}"
  figure-card:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    rounded: "{rounded.none}"
    padding: "14px 16px 10px"
  table-header:
    backgroundColor: "{colors.petrol-wash}"
    textColor: "{colors.petrol-mid}"
    typography: "{typography.label}"
  rail:
    backgroundColor: "{colors.petrol-deep}"
    textColor: "{colors.petrol-pale}"
    width: "{spacing.rail}"
  sheet-head:
    backgroundColor: "{colors.petrol-deep}"
    textColor: "#ffffff"
    padding: "20px 24px 0"
  json-block:
    backgroundColor: "{colors.petrol-night}"
    textColor: "{colors.petrol-pale}"
    typography: "{typography.code}"
    padding: "16px 18px"
---

# Design System: Explorador TheirStack

## Overview

**Creative North Star: "The Labour-Statistics Bulletin"**

Every search reads as a figure in an official labour-market bulletin: numbered ("Gráfico 1.", "Cuadro 4."), charted, and closed by a reproducible "Fuente" note. The system is dense, flat, and quiet. A petrol shell frames a cool work ground; one ochre accent owns every live state; teal is reserved for data series. Everything is a hairline-ruled rectangle with square corners.

The screen is built for researchers who read distributions first and rows second. Hierarchy comes from condensed uppercase captions, numerals set tabular, and tonal steps of a single petrol ramp, not from colour variety, cards-with-shadows, or ornament. The only lifted surface is the detail modal.

**Key Characteristics:**
- One hue family (petrol) carries the whole shell, rules, and neutral states; ochre appears only for action, selection, focus, and cost.
- Zero radius everywhere; 1px hairlines are the sole divider.
- Tabular numerals on the entire body (`font-variant-numeric: tabular-nums`).
- Numbered figure captions with a Fuente footnote under every block.
- Sample data is always flagged with an ochre-soft stamp.

## Colors

A cool petrol and paper palette with a single warm ochre voice and a teal chart series.

### Primary
- **Bulletin Ochre** (#d18a1f): the only live-state accent. Primary action fill, focus ring, selected-option check, active tab underline, current-preset marker, toggle accent, cost segment of the credit meter. Text on it is Ochre Ink (#2a1a02). Hover is a one-off lightening (#e09a2e) that is not a token.
- **Ochre Soft** (#f6e6cc): text selection, the active-preset chip, and the "Respuesta simulada" stamp background (with an ochre border).

### Secondary
- **Series Teal** (#2e8b87), **Teal Mid** (#6fb5b1), **Teal Pale** (#a9d3d0): chart bars only, stepped by magnitude (>=75%, >=40%, below). Also Teal Mid for the credit-balance dot and capacity bar in the rail. Never used for controls or text.

### Neutral
- **Petrol Deep** (#0f3d4c): rail, modal head, count badges, strongest magnitude marker.
- **Petrol Night** (#08242e): current preset row, JSON block, capacity track in the rail, scrim and shadow tint.
- **Petrol ramp** (#1a5265, #2d6a7d, #3a7282, #7ea6b2, #aac5cd, #d3e1e5, #e8eff1): the only tonal tokens of the shell. Mid steps for label text and control borders (#2d6a7d labels, #7ea6b2 resting control border), pale steps for table-header fill, track fill, hover wash.
- **Work Ground** (#f2f5f6): page background. **Paper** (#ffffff): every panel, control, and table surface.
- **Iron Ink** (#14232b) body text; **Ink Soft** (#3d5560) secondary text and captions.
- **Hairline** (#cdd8dc): panel and section borders.
- **Critical** (#b23a2a) and **Critical Soft** (#f7e1dd): error state, over-budget meter, chip-remove hover. Nothing else.

### Named Rules
**The One Live Accent Rule.** Ochre marks what is active, selected, focused, or costs credits. If an element is not one of those, it is not ochre.
**The Teal Is Data Rule.** Teal appears only inside a chart series. A teal button or teal label is a defect.
**The Ramp-Only Rule.** Shell tones come from the petrol ramp; do not introduce a second grey or blue family. Near-white one-offs (#fbfcfc, #f7f9fa) exist in the build and should be folded into the ramp, not copied.

## Typography

**Display / Label Font:** Barlow Condensed (with Arial Narrow)
**Body Font:** Barlow (with system-ui)
**Mono Font:** system monospace stack (Cascadia Code, Consolas) for raw JSON and inline code only.

**Character:** A condensed grotesque for captions and headings gives the printed-bulletin voice; a plain humanist sans carries the data. Numerals are tabular so columns of counts and salaries align.

### Hierarchy
- **Display** (600, 30px, 1.1): the active research question, with its preset code in petrol slate.
- **Headline** (600, 26px, 1.15): modal title. State headings use 22px.
- **Title** (600, 18px, 1.2): figure and table captions ("Gráfico N.", "Cuadro N."); the number prefix is weight 500 in petrol slate.
- **Body** (400, 14px, 1.45): controls, options, table cells (13.5px in tables). Prose capped at 68ch (states) or 75ch (descriptions).
- **Label** (600, 13px, 0.08em, uppercase Barlow Condensed): field labels, table headers, fact terms, tabs (14px, 0.06em), buttons (14-16px, 0.06-0.08em). 12-12.5px for chips, notes, and Fuente lines (Fuente is italic).

### Named Rules
**The Caption Is Condensed Rule.** Figure captions, table heads, field labels, and button text are Barlow Condensed; running data is Barlow. Do not set data cells in the condensed face.
**The Tabular Rule.** Numerals stay tabular on every surface; right-align numeric columns.

## Layout

A two-column shell: a 280px sticky petrol rail and a fluid work area (padding 26px 32px 48px). The work area stacks: question heading, filter panel, three figures in a row (20px gap), then the table block, each separated by 22px. Spacing rhythm is 6 / 10 / 16 / 24 / 32px with 14-18px panel padding and a 36px control height; density is high.

Responsive: below 1180px the figures go two-up with the third spanning full width; below 900px the rail becomes a static top block with a horizontally scrolling, snap-aligned preset strip (240px cards), the grids collapse to one or two columns, the run row stacks, and the table keeps a 760px minimum width inside a horizontal scroller. Facts grids go 3 columns to 2 (source grid 4 to 2).

## Elevation & Depth

Flat by default. Depth is conveyed with hairline borders and tonal steps (paper on ground, wash for headers and hover). Two shadows exist, both tinted petrol-night: the open listbox (`0 12px 28px -8px rgb(8 36 46 / 0.28)`) and the modal sheet (`0 30px 70px -20px rgb(8 36 46 / 0.55)` over a 55% petrol scrim). Nothing at rest has a shadow.

### Named Rules
**The Lift Is Transient Rule.** Shadows belong only to surfaces that float above the page (listbox, modal). Panels, figures, and tables never get one.

## Shapes

Square. Radius is 0 on every control, panel, chip, tag, badge, and the dialog. Borders are 1px hairlines (2px for active tab underline and focus ring, 3px for modal tab underline). Status markers are small squares (6px preset marker, 8px key-status dot), and hiring volume is a fixed ramp of square glyphs (4, 7, 10, 14px) rather than circles. Icons are 16px square-capped 1.5px strokes.

## Components

### Buttons
- **Shape:** square (0px).
- **Primary:** Bulletin Ochre fill, Ochre Ink text, 40px high, 0 22px padding, Barlow Condensed 700 16px uppercase 0.08em. One per screen ("Ejecutar búsqueda"). Disabled drops to Petrol Pale with Petrol Slate text.
- **Hover / Focus:** hover lightens the fill, active shifts 1px down; focus is the global 2px ochre outline at 2px offset.
- **Secondary:** paper fill, 1px Petrol Steel border, Petrol Deep text, 34px high, condensed uppercase 14px; hover fills Petrol Wash. On petrol surfaces it inverts to Petrol Deep fill with Petrol Pale text.
- **Text button:** underlined petrol-mid link-style action (13px) for "Más filtros", "Restablecer", "Ver ficha", Fuente links.

### Chips and Tags
- **Chip:** Petrol Wash fill, 1px Petrol Mist border, condensed uppercase key prefix plus value, remove button that turns critical on hover. The preset chip is Ochre Soft with an ochre border.
- **Tag:** hairline-bordered inline label in table cells; the strong variant takes Petrol Wash fill and Petrol Steel border.

### Fields (Combo)
- **Style:** 36px paper box, 1px Petrol Haze border, chevron at right; hover deepens to Petrol Steel, a set value to Petrol Mid. Label above in condensed uppercase.
- **Listbox:** paper, 1px Petrol Steel border, 320px max height, options with a 16px square check that fills ochre when selected, row hover Petrol Wash.
- **Count badge:** Petrol Deep square with white condensed numerals.

### Cards / Containers
Paper panel, 1px Hairline border, no radius, no shadow, 14-18px padding. Used for the filter panel, figures, the table block, state messages, and modal panels. Errors swap to Critical border and Critical Soft fill.

### Navigation
The rail: brand in condensed white, a two-segment mode switch (active segment fills Petrol Pale with Petrol Night text), then a coded preset list separated by Petrol Mid hairlines. The current preset is Petrol Night with an ochre square and ochre code. Credits sit at the bottom with a capacity bar and key status.

### Figure with Fuente (signature)
A numbered figure: caption ("Gráfico N." in slate, then title), up to five bar rows (label, 12px track in Petrol Wash, count), then a Fuente line (italic 12px, top hairline) with an underlined action that opens the exact request body and raw response. Tables repeat the pattern with "Cuadro N." and a Fuente footer. Bars animate in with a 620ms scaleX grow; figures rise in at 420ms with 60ms stagger.

### Table
Sticky Petrol Wash header in condensed uppercase labels, 10px 12px cells, Petrol Wash row rules, row hover #f7f9fa, rows are focusable with an inset ochre focus ring. Tabs (Tabla / JSON crudo) are condensed uppercase with a 2px ochre underline on the selected one. Company cells carry a magnitude square.

### Detail Sheet
A native dialog up to 920px wide: Petrol Deep head and tabs with white title, Work Ground body, three-column fact grid (condensed term, 15px value), paper panels, Petrol Night JSON block with warm-amber strings and teal keys.

## Do's and Don'ts

### Do:
- **Do** caption every data block with "Gráfico N." or "Cuadro N." and end it with a Fuente line that opens the request and raw JSON.
- **Do** reserve ochre for active, selected, focused, and cost states; keep one ochre primary action per screen.
- **Do** build new shell surfaces from the petrol ramp, paper, and hairline (#cdd8dc) only.
- **Do** keep corners square, depth flat, and borders 1px; lift only floating surfaces.
- **Do** set numerals tabular, right-align numeric columns, and show credit cost before any run.
- **Do** flag simulated responses with the ochre-soft "Respuesta simulada" stamp.
- **Do** respect reduced motion (the build collapses all animation to 1ms) and keep easing on `cubic-bezier(0.16, 1, 0.3, 1)`.

### Don't:
- **Don't** introduce radius, gradient fills, or shadows on panels, buttons, or cards.
- **Don't** use teal for anything but chart series, or ochre for anything that is not live state.
- **Don't** add KPI cards, indigo or purple accents, or a grey SaaS-dashboard look; this is a bulletin, not a dashboard.
- **Don't** present colour as the only carrier of magnitude; keep the number and the square-size ramp.
- **Don't** use the condensed face for body data or the mono face outside raw JSON and code.

Not canonized (carried by the build, not rules for new surfaces): hard-coded hover and near-white one-offs (#e09a2e, #fbfcfc, #f7f9fa, #9fd0cd and JSON syntax tints) that sit outside the declared tokens; the uppercase condensed rail heading "Preguntas guardadas" is a list title, not a pattern to reuse as a kicker above other headings.
