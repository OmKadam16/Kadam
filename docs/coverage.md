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
| tabs, carousel, dropdown menu | Yes | D-55 tabs; D-58 `Photos, a carousel:` and `Account, a dropdown:`; components keep their own state |

## CSS

| Area | Kadam | Missing |
| --- | --- | --- |
| Box: width, height, min/max, padding, margin, aspect-ratio | Yes | |
| Flexbox: direction, gap, wrap, justify, align, grow, shrink, order | Yes | per-child `align-self` (only "sits at the end") |
| Grid: columns, auto-fit, span, row span, row height, masonry | Partly | `grid-template-areas`, dense |
| Position: sticky, fixed corners, layer (z-index) | Partly | absolute inside a parent at an offset |
| Overflow, scroll snap, smooth scrolling | Yes | `scroll-margin` |
| Colour, background colour, gradients (linear, radial, conic, angle, stops) | Yes | background position/repeat/size in px |
| Background images, cover/contain | Yes | `background-attachment: fixed`, several images |
| Borders: width, style, colour, sides, radius per corner, outline | Yes | `outline-offset`, `border-image` |
| Shadows: box, inner, custom, text, drop shadow | Yes | |
| Filters: blur, grayscale, sepia, brightness, contrast, saturation, invert, hue, backdrop | Yes | |
| Transforms: rotate, scale, move, skew, flip, origin, perspective | Yes | |
| Transitions and animation | Yes | D-58: easing words; spin, pulse, bounce, float, shake, wiggle. Not author-written keyframes |
| Typography: size, weight, style, colour, align, line height, letter spacing, case, decoration, fluid size, line clamp | Yes | |
| Typography, more | Partly | D-52: indent, no wrap, balanced and neat wrapping, small caps, tabular numbers, text shadow. D-58: word spacing, hyphens, text in columns, underline colour and thickness |
| Lists | Yes | D-52: bullets and number styles |
| Interaction | Partly | D-52: cursor, accent and selection colours, placeholder colour. D-58: `user-select`, `pointer-events`, caret and scrollbar colours |
| Blend modes | Partly | D-52: `mix-blend-mode`; not `background-blend-mode` |
| Responsive | Yes | phones/tablets/desktops, custom breakpoints, container queries | 
| Media features | Yes | dark mode, reduced motion, print (`When printed, ...`), high contrast (`In high contrast mode, ...`) |
| Fonts | Yes | D-51: 150 built in, 2,100 in the catalog, project files |
| Variables | Yes | theme colours (D-38) |

## Browsers

Chrome and Safari (WebKit) both run the whole browser suite
(`npm run test:browser`, `npm run test:safari`). Firefox is not tested yet.
