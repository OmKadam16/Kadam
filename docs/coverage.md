# What Kadam covers of HTML and CSS

An audit of the HTML elements and CSS properties a hand-written site uses,
against what Kadam can say (kadam 0.4; updated 2026-11-29 after D-52). It is the to-do list
for closing the gap; update it as sentences land.

**Yes:** a sentence says it. **Partly:** some of it, noted. **No:** not yet.
`the css "..." is "..."` (D-42) is the escape hatch for anything marked No,
but an escape hatch is not coverage.

## HTML elements

| Element | Kadam | Notes |
| --- | --- | --- |
| h1–h6, p, a, button, img, hr | Yes | main/section/minor/small heading, paragraph, link, button, image, divider |
| header, footer, nav, main, section, article, aside | Yes | main is the page itself |
| ul, ol, li | Yes | list, numbered list, list item |
| table, tr, th, td, caption | Yes | header row, row, cell, `the caption says` |
| form, input, textarea, select, label | Yes | text field (text, email, phone, number, date, url), text area, dropdown, checkbox, radio group |
| details/summary, dialog | Yes | expandable section, dialog |
| video, audio, track, source, picture/srcset | Yes | D-48 makes srcset; captions and posters |
| iframe | Partly | embeds load on click (D-46 era); no plain frame |
| pre, code | Yes | code block; `the words "x" are code` |
| strong, em, mark, s, u | Yes | inline word spans and text styles |
| blockquote, cite | Yes | D-52: a quote, `It is by "..."` |
| figure, figcaption | Yes | D-52: a picture with a caption |
| dl, dt, dd | Yes | D-52: definition list, term, definition |
| progress | Yes | D-52; meter is not done |
| input type=range, color, file, time, password, search | Yes | D-52: slider, `accepts colors`, `accepts files`; time, password and search were there |
| fieldset, legend | Partly | radio group makes one; not for other fields |
| time, abbr, kbd, sub, sup, small | Yes | D-52: inline words |
| br inside text | Yes | a new line in the text |
| address | **No** | contact details |
| tooltip | Yes | D-52: on a button or link |
| breadcrumbs, phone menu | Yes | `Breadcrumbs`; `On phones, its links fold into a menu.` |
| tabs, carousel | **No** | Tabs need state inside components |

## CSS

| Area | Kadam | Missing |
| --- | --- | --- |
| Box: width, height, min/max, padding, margin, aspect-ratio | Yes | |
| Flexbox: direction, gap, wrap, justify, align, grow, shrink | Yes | per-child `align-self` (only "sits at the end"), `order` |
| Grid: columns, auto-fit, span, masonry | Partly | rows, `grid-template-areas`, row span, dense |
| Position: sticky, fixed corners, layer (z-index) | Partly | absolute inside a parent at an offset |
| Overflow, scroll snap, smooth scrolling | Yes | `scroll-margin` |
| Colour, background colour, gradients (linear, radial, angle, stops) | Yes | conic gradients, background position/repeat/size in px |
| Background images, cover/contain | Yes | `background-attachment: fixed`, several images |
| Borders: width, style, colour, sides, radius per corner, outline | Yes | `outline-offset`, `border-image` |
| Shadows: box, inner, custom, text | Yes | `drop-shadow()` filter |
| Filters: blur, grayscale, sepia, brightness, contrast, saturation, invert, hue, backdrop | Yes | |
| Transforms: rotate, scale, move, skew, flip, origin | Yes | 3D perspective |
| Transitions and animation | Partly | `Its changes take 300ms`; no custom easing or keyframes |
| Typography: size, weight, style, colour, align, line height, letter spacing, case, decoration, fluid size, line clamp | Yes | |
| Typography, more | Partly | D-52: indent, no wrap, balanced and neat wrapping, small caps, tabular numbers, text shadow. Not yet: word spacing, hyphens, multi-column text, decoration colour and thickness |
| Lists | Yes | D-52: bullets and number styles |
| Interaction | Partly | D-52: cursor, accent and selection colours, placeholder colour. Not yet: `user-select`, `pointer-events`, `caret-color`, scrollbar colour |
| Blend modes | Partly | D-52: `mix-blend-mode`; not `background-blend-mode` |
| Responsive | Yes | phones/tablets/desktops, custom breakpoints, container queries | 
| Media features | Partly | dark mode, reduced motion, print (`When printed, ...`); no `prefers-contrast` |
| Fonts | Yes | D-51: 150 built in, 2,100 in the catalog, project files |
| Variables | Yes | theme colours (D-38) |

## Browsers

Chrome and Safari (WebKit) both run the whole browser suite
(`npm run test:browser`, `npm run test:safari`). Firefox is not tested yet.
