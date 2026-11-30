# Where Kadam is (2026-11-29)

A one-page summary of the language today. The full rules are in
[`language-spec.md`](language-spec.md); every design choice is a decision in
[`decisions.md`](decisions.md) (D-01 to D-53).

## What it is

Kadam is a compiler that turns precise English into static websites: HTML,
CSS and, only where a page needs it, a small script. The same source always
builds the same files. It contains no model and never guesses: an unknown or
ambiguous sentence is an error with suggested fixes.

## Two ways to write a page

**Paragraphs (kadam 0.4, D-50)** — the way to write new pages:

```kdm
kadam 0.4

The page font is Inter. The heading font is Fraunces.

Hero section, centered:
    It has a background image "assets/hero.svg".
    A big heading says "Slow journeys to the edges of the map". It appears word by word.
    A big white button with #2F4A3A text says "See the journeys". It has fully rounded corners.

In 3 columns with 28px gap:
    For each trip in trips:
        A card:
            The trip picture shows "{the picture of the trip}". It is decorative.
            A small heading says "{the title of the trip}".
```

**Blocks (kadam 0.1 to 0.3)** — one named element per block, one statement per
line. Still supported, byte for byte, and usable inside a paragraph page.

## What it covers

| Area | Today |
| --- | --- |
| Elements | 43 kinds: headings, text, links, buttons, images, video, audio, icons, lists, tables, forms (text, email, phone, number, date, time, url, search, password, colour, file), text areas, checkboxes, dropdowns, radio groups, sliders, progress bars, dialogs, expandable sections, quotes, figures, definition lists, badges, code blocks, landmarks |
| Sentences | 125 kinds of statement: size, spacing, colour, gradients, borders, corners, shadows, typography, layout (rows, columns, grids, masonry, sticky, pinned), responsive (phones, tablets, desktops, custom widths, container widths, print), dark mode, theme colours |
| Motion | entrances, staggers, scroll effects, parallax, page transitions, hover and press effects, cursor effects, text effects (typing, word by word, scramble, gradients, highlights); all stop for reduced motion |
| Behaviour | links, in-page links, email and phone links, downloads, dialogs, menus, typed state, key events, show/hide and text bindings, forms with errors, runtime data loading, server functions (TypeScript or Python) |
| Components | fill-in-the-blank components in `components.kdm`; a standard library of 18 (Hero, NavBar, FeatureGrid, PricingTable, Quote, Stat, Step, TimelineEntry, LogoCloud, FooterColumn and more) |
| Fonts | 150 free families built in, 2,095 more with `kadam fonts add`, and your own files in `fonts/` (D-51) |
| Data | JSON files in `data/` and `For each ... in ...:` lists |
| Accessibility | required alt text, labels and headings; contrast is checked at build time; axe passes on every example |
| HTML/CSS gaps | see [`coverage.md`](coverage.md) |

## Tools

`kadam build`, `check`, `dev` (live reload that keeps your place), `fix`
(applies the checker's fixes), `format`, `new`, `explain` (codes, components,
`--blocks`), `eject`, `fonts`, `keywords`, `lsp` (editor support) and a VS Code
extension.

## Quality

- 538 unit tests, and 111 browser tests run in both Chrome and Safari's engine.
- Every example builds byte-identically after each change unless a change is
  meant to alter output.
- Real-site tests: a data-teams landing page replica and the Fernwood showcase
  (fonts, image cards, motion).

## Not ready for

- **A public 1.0.** Paragraph pages are new and their sentences may change;
  only Chrome and Safari are tested (not Firefox); Windows is untested.
- **Some components:** Tabs and Modal (need state inside components),
  Breadcrumbs (needs labelled navigation bars), a phone menu (needs a slot used
  twice).

## Where it is going

The advantage Kadam is built for (D-53) is cost for coding agents: fewer
tokens to learn, write, change and above all check a site than with HTML and
Tailwind. In order: a token benchmark, `kadam explain --agent`, `kadam outline`,
`kadam drive` (drive a page by name instead of screenshots), and problems
reported as text.
