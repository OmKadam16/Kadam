// D-53: a short reference made for coding agents, printed by
// `kadam explain --agent` (the core) and `kadam explain --agent <topic>`.
// Everything comes from the compiler's own tables, so it cannot describe a
// sentence that does not exist. The core is small on purpose: learning is the
// biggest cost an agent pays for a new language, so topics are read only when
// the page needs them.

import { STATEMENT_TEMPLATES } from "../core/parser/registry.js";
import { PROSE_SENTENCES, proseVocabulary } from "../core/prose/translate.js";
import { libraryComponentNames } from "../compiler/project.js";
import { builtInFonts } from "../fonts/catalog.js";

const TOPIC_OF: Readonly<Record<string, string>> = {
  "page-background": "page", "page-text": "page", "page-font": "page", "heading-font": "page", "page-metadata": "page", "page-motion": "page",
  "auto-dark": "page", "color-token": "page", "smooth-scroll": "page",
  "layout-direction": "layout", "layout-gap": "layout", "layout-align": "layout", "percent-size": "layout", "size-limit": "layout",
  "content-width": "layout", "self-center": "layout", "aspect-ratio": "layout", "flex-rule": "layout", "child-rule": "layout", grid: "layout",
  "column-span": "layout", sticky: "layout", position: "layout", overflow: "layout", masonry: "layout", snap: "layout", "size-state": "layout", spacing: "layout",
  motion: "motion", hover: "motion", "scroll-entrance": "motion", loop: "motion", stagger: "motion", "cursor-effect": "motion", "hover-effect": "motion",
  "press-effect": "motion", "scroll-motion": "motion", "text-effect": "motion", highlight: "motion", "scroll-effect": "motion", state: "motion", "change-time": "motion",
  text: "content", "image-source": "content", "image-description": "content", "document-source": "content", caption: "content", "quote-source": "content",
  tooltip: "content", "media-source": "content", captions: "content", poster: "content", "no-speech": "content", "background-play": "content",
  "named-icon": "content", lightbox: "content", embed: "content", "image-fit": "content", "image-focus": "content", loading: "content", "text-span": "content",
  "field-label": "forms", "field-placeholder": "forms", "field-type": "forms", "f1-field-type": "forms", options: "forms", "f1-state": "forms",
  "form-action": "forms", submit: "forms", "form-state": "forms", "field-error": "forms", "progress-value": "forms", range: "forms",
  "placeholder-color": "forms", summary: "forms", "starts-open": "forms",
  click: "behaviour", "tab-start": "layout", "tab-style": "layout", "field-binding": "behaviour", timer: "behaviour", "f4-click": "behaviour", "click-effects": "behaviour", "key-event": "behaviour", remember: "behaviour", "text-binding": "behaviour",
  "visibility-binding": "behaviour", "starts-hidden": "behaviour", "data-load": "behaviour", "data-shape": "behaviour", "data-state": "behaviour",
  external: "behaviour", "raw-css": "behaviour", "stylesheet-class": "behaviour",
};

export const AGENT_TOPICS: readonly string[] = ["page", "layout", "style", "motion", "content", "forms", "behaviour"];

const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

/** Every sentence example of one topic, several to a line (a line costs tokens of its own). */
export function agentTopic(topic: string): string | null {
  if (!AGENT_TOPICS.includes(topic)) return null;
  const examples = STATEMENT_TEMPLATES
    .filter((template) => template.id !== "kind" && (TOPIC_OF[template.id] ?? "style") === topic)
    .flatMap((template) => (template.examples ?? []).slice(0, 3).map((example) => `${capital(example)}.`));
  const lines: string[] = [`# Kadam: ${topic} sentences (each describes the last thing named; in blocks, lower case without the full stop)`];
  for (let at = 0; at < examples.length; at += 6) lines.push(examples.slice(at, at + 6).join(" · "));
  if (topic === "layout") {
    lines.push("## Tabs in paragraphs", "Plans tabs: · Monthly tab: (its lines are the panel; Monthly is the label) · It starts on the yearly tab. · The tabs are pills.");
    lines.push("## Patterns", "Photos, a carousel: (its lines are the slides; Previous and Next are made) · Account, a dropdown: (its lines are the menu under an Account button)",
      "components.kdm: A Counter is a card with a ___ title: then its parts indented; each use keeps its own remembered values.");
  }
  if (topic === "behaviour") {
    // In paragraphs, things are named by the words of their headers; the quoted names above are the block form.
    lines.push(
      "## In paragraphs, name things by their header words",
      'Cart panel: · When clicked, it shows the cart panel. · It shows the fruit panel and hides the veg panel. · It shows and hides the delivery note. · It opens the checkout dialog. · It closes the dialog.',
      'Nav bar: It remembers count, a number that starts as 0. · Text says "0". The text shows count of nav1. · When clicked, add 1 to count of nav1. · Only a button shows, hides or counts; a link goes somewhere.',
      '## Backends and apps (docs/backends.md)',
      'When clicked, send count, note to "/api/orders". · When it is sent, it shows the thanks note. · When sending fails, it shows the sorry note. · put, patch, delete "/api/orders/7" · A form: It sends to "/contact".',
      'Text says "{count} items in your cart". · It remembers theme, a text that starts as "light", kept across visits. · When clicked, show the message "Saved".',
      'It remembers query, a text that starts as "". · A search input labelled "Search". Its words go into query. · `For each product in products:` then, indented under it, `    Only where the name of product contains query.`',
      'Only when signedIn is true: (then what shows only then) · Otherwise: (what shows the rest of the time) · Its value goes into done. (a checkbox, slider or dropdown) · Text says "{number of todos} left, {sum of price in cart} in all, {count times price}".',
      'In a row: When clicked, flip the done of this todo. · Every 30 seconds, reload products. · After 3 seconds, it is hidden. · It loads products from "/api/products?search={query}". · pages/products/[id].kdm is /products/7: it loads product from "/api/products/{id}". · It goes to "/products/7".',
      'It remembers todos, a list where each todo has a title as text. · When there are none, it shows the empty note. · For each todo in todos: (then its lines, with {title}) · When clicked, add the words of the new todo field to todos. · When clicked, remove this todo. · When clicked, clear todos.',
    );
  }
  return `${lines.join("\n")}\n`;
}

/** The core: enough to write a page; the topics hold every sentence. */
export function agentReference(): string {
  const vocabulary = proseVocabulary();
  return [
    "# Kadam for coding agents",
    "Kadam compiles precise English to a static site. It never guesses: an unknown sentence is an error with numbered fixes.",
    "Files: pages/home.kdm is /, pages/about.kdm is /about; components.kdm; data/*.json lists; fonts/; kadam.json optional.",
    "",
    "## A page",
    "First line `kadam 0.4`. Write top to bottom; order is layout. A sentence that names a thing makes it; sentences starting It/Its/The describe the last thing named. A line ending in `:` is a section; indent what is in it (4 spaces).",
    "```",
    "kadam 0.4",
    "The page font is Inter.",
    "Hero section, centered:",
    '    A big heading says "Ship faster". It appears word by word.',
    "    After that, a 24px gap.",
    '    A big black pill button called start says "Get started". It goes to page "Pricing".',
    "In 3 columns with 24px gap:",
    "    For each plan in plans:",
    "        A card:",
    '            A small heading says "{the name of the plan}". The text is bold.',
    "```",
    "",
    "## Making things",
    ...PROSE_SENTENCES.slice(0, 11).map((entry) => `${entry.text}  (${entry.detail.toLowerCase()})`),
    `Nouns: ${vocabulary.mainNouns.join(", ")}.`,
    'Forms: `A form:` needs `It sends to "https://..."`; inside, `An email input labelled "Email". It is required.` and `A button says "Send". It submits the form.` (one line each).',
    `Describing words, any order: ${vocabulary.sizes.join("/")}; ${vocabulary.styles.join("/")}; ${vocabulary.boxes.join("/")}; colour names or #hex; 18px is the text size. \`called x\` names a thing.`,
    "Sections: Nav bar: · Footer: · Side by side with 12px gap: · In 3 columns: · Stacked: · Hero section, centered: · Facts, a definition list:",
    'A line in quotes is text: "Plain words." A question ending in ? with indented lines under it opens to its answer: `Is it free?` then `    "Yes, for one project."`',
    "Tabs: `Plans tabs:` holds `    Monthly tab:` and `    Yearly tab:`, each with its panel's lines (more: layout topic).",
    "",
    "## Components",
    'components.kdm: `A Feature is a card with a ___ title and a ___ description.` Use: `A Feature with the title "Fast" and the description "...".` Change one: `A Feature, but blue, with ...`.',
    `Library (kadam.json "components": [{"library": "kadam", "use": [...]}]): ${libraryComponentNames().join(", ")}.`,
    `Fonts: ${builtInFonts().size} built in by name (The page font is Lora.); others: kadam fonts add "Name".`,
    "",
    "## Every sentence, by topic",
    `kadam explain --agent ${AGENT_TOPICS.join("|")}`,
    "",
    "## The loop",
    "kadam check: errors with fixes; kadam fix --first applies fix 1. kadam outline: the page's names and actions.",
    'kadam drive --do "click start; type email \\"a@b.c\\"; width 390; check": acts by name, says what changed and any problem. No screenshots needed.',
    'checks/<name>.check: drive steps, one a line, with expect x says "1" | shown | hidden | selected | is "a@b.c" | no problems. kadam test runs them: one line if all pass.',
  ].join("\n") + "\n";
}
