// D-53: a page's structure in a few hundred tokens, for coding agents.
// `kadam outline` prints it; `kadam drive` uses the same handles.
//
//   / "Fernwood"
//     nav1 nav
//       mark1 image "Fernwood mark"
//       link1 link "Journeys" -> /
//       button1 button "Plan a trip"
//     hero1 section
//       heading1 h1 "Slow journeys to the edges of the map"
//       button2 button "See the journeys"
//     group1 box, 3 columns
//       trip11-card1 card: image, h3 "Ring Road in ten days", text "Black sand..."
//       +5 more like it: "Temples before breakfast", "The driest sky on Earth", ...

import type { IrElement, PageIR } from "./ir.js";

const SHORT_KIND: Readonly<Record<string, string>> = {
  "main heading": "h1", "section heading": "h2", "minor heading": "h3", "small heading": "h4",
  paragraph: "text", container: "box", "navigation bar": "nav", "text field": "field", "text area": "field",
  "list item": "item", "numbered list": "list", "expandable section": "question", "radio group": "choice",
  "progress bar": "progress", "definition list": "facts", "header row": "row", "audio clip": "audio", "code block": "code",
  "tab group": "tabs",
};

/** The node id without the page's prefix, with a repeated part said once (`navLink1-navLink1` is `navLink1`). */
function shortId(nodeId: string, page: PageIR): string {
  const prefix = `${page.routeSlug}-`;
  const id = nodeId.startsWith(prefix) ? nodeId.slice(prefix.length) : nodeId;
  return id.split("-").filter((part, index, parts) => index === 0 || part !== parts[index - 1]).join("-");
}

const handleCache = new WeakMap<PageIR, Map<string, string>>();

/** Every element's handle on a page; a short form is used only where it stays unique. */
export function pageHandles(page: PageIR): ReadonlyMap<string, string> {
  const cached = handleCache.get(page);
  if (cached !== undefined) return cached;
  const all: IrElement[] = [];
  const visit = (element: IrElement): void => {
    all.push(element);
    element.children.forEach(visit);
  };
  page.elements.forEach(visit);
  const counts = new Map<string, number>();
  for (const element of all) counts.set(shortId(element.nodeId, page), (counts.get(shortId(element.nodeId, page)) ?? 0) + 1);
  const prefix = `${page.routeSlug}-`;
  const handles = new Map<string, string>();
  const taken = new Set(counts.keys());
  const instanceNames = new Map<string, number>();
  for (const element of all) {
    const parts = shortId(element.nodeId, page).split("-");
    if (parts.length > 1) instanceNames.set(parts.slice(0, -1).join("-"), (instanceNames.get(parts.slice(0, -1).join("-")) ?? 0) + 1);
  }
  for (const element of all) {
    const short = shortId(element.nodeId, page);
    const parts = short.split("-");
    // A component's root is named by its instance (`navLink2-navLink1` is `navLink2`) when that is free.
    const instance = parts.length > 1 ? parts.slice(0, -1).join("-") : null;
    const handle = instance !== null && !taken.has(instance) && instanceNames.get(instance) === 1 ? instance
      : counts.get(short) === 1 ? short : element.nodeId.startsWith(prefix) ? element.nodeId.slice(prefix.length) : element.nodeId;
    handles.set(element.nodeId, handle);
  }
  handleCache.set(page, handles);
  return handles;
}

/** The handle an agent uses for an element. */
export function handleOf(element: IrElement, page: PageIR): string {
  return pageHandles(page).get(element.nodeId) ?? element.nodeId;
}

function clip(text: string, length = 48): string {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length <= length ? flat : `${flat.slice(0, length - 1)}…`;
}

/** What the element says or shows, in one short quoted phrase. */
/** A loaded or remembered field in a list template reads as {title}. */
const placeholders = (text: string): string => text.replace(/https:\/\/kadam\.invalid\/field\/[a-z/-]+\/([A-Za-z0-9]+)/g, "{$1}");

function label(element: IrElement): string {
  if (element.text !== null) return JSON.stringify(clip(placeholders(element.text.text)));
  if (element.field !== null) return `${JSON.stringify(clip(element.field.label, 32))}${element.field.inputType !== "text" ? ` (${element.field.inputType})` : ""}`;
  if (element.image !== null) return element.image.decorative ? "(decorative)" : JSON.stringify(clip(element.image.alt ?? "", 40));
  const content = element.content as { type?: string; title?: string } | undefined;
  if (content?.type === "expandable" && content.title !== undefined) return JSON.stringify(clip(content.title));
  // D-55: a tab by its label, and the one shown first.
  const tab = element.content?.type === "tab" ? element.content : null;
  if (tab !== null) return `${JSON.stringify(clip(tab.label))}${tab.selected ? " (selected)" : ""}`;
  return "";
}

function actionOf(element: IrElement, page: PageIR, names: ReadonlyMap<string, string>): string {
  const action = element.action;
  if (action !== null) {
    if (action.kind === "navigate") return ` -> ${action.route}`;
    if (action.kind === "external") return ` -> ${action.url}`;
    return ` -> ${action.href}${action.download ? " (download)" : ""}`;
  }
  const handlers = page.runtime?.handlers.filter((handler) => handler.nodeId === element.nodeId) ?? [];
  const said = handlers.flatMap((handler) => handler.effects.map((effect) => {
    const target = (id: string): string => names.get(id) ?? id;
    const when = handler.trigger === "key" ? `on ${handler.key}` : "on click";
    switch (effect.type) {
      case "visibility": return `${when}: ${effect.mode === "flip" ? "toggle" : effect.mode} ${target(effect.target)}`;
      case "open-dialog": return `${when}: open ${target(effect.target)}`;
      case "close-dialog": return `${when}: close the dialog`;
      case "focus": return `${when}: focus ${target(effect.target)}`;
      case "set": return `${when}: set ${stateName(effect.key)} to ${JSON.stringify(effect.value)}`;
      case "flip": return `${when}: flip ${stateName(effect.key)}`;
      case "add": return `${when}: add ${effect.amount} to ${stateName(effect.key)}`;
      default: return `${when}: ${effect.type}`;
    }
  }));
  return said.length === 0 ? "" : ` (${said.join("; ")})`;
}

/** A state key is `owner.name` inside the compiler; the agent knows it by its name. */
function stateName(key: string): string {
  return key.slice(key.lastIndexOf(".") + 1);
}

function layoutOf(element: IrElement): string {
  const declarations = element.authored.declarations ?? [];
  const columns = declarations.find((d) => d.property === "grid-template-columns")?.value;
  const count = columns === undefined ? null : /repeat\((\d+),/.exec(columns)?.[1];
  if (count !== null && count !== undefined) return `, ${count} columns`;
  if (columns !== undefined) return ", grid";
  if (declarations.some((d) => d.property === "flex-direction" && d.value === "row")) return ", row";
  return "";
}

/** Kinds and children, so siblings made from one list are recognised as alike. */
function shape(element: IrElement): string {
  return `${element.kind}(${element.children.map(shape).join(",")})`;
}

/** A leaf summary: `card: image, h3 "...", text "..."`. */
function summary(element: IrElement): string {
  const parts = element.children.map((child) => {
    const kind = SHORT_KIND[child.kind] ?? child.kind;
    const said = label(child);
    return child.children.length > 0 ? `${kind} [${summary(child)}]` : said === "" ? kind : `${kind} ${said}`;
  });
  return parts.join(", ");
}

function firstText(element: IrElement): string | null {
  if (element.text !== null) return clip(element.text.text, 32);
  for (const child of element.children) {
    const found = firstText(child);
    if (found !== null) return found;
  }
  return null;
}

/** One page as an outline. */
export function outlinePage(page: PageIR): string {
  const names = new Map<string, string>();
  const index = (element: IrElement): void => {
    names.set(element.nodeId, handleOf(element, page));
    element.children.forEach(index);
  };
  page.elements.forEach(index);

  const lines: string[] = [`${page.route} ${JSON.stringify(page.title)}`];
  const write = (element: IrElement, depth: number): void => {
    const indent = "  ".repeat(depth);
    const kind = SHORT_KIND[element.kind] ?? element.kind;
    const said = label(element);
    const hidden = element.attributes?.some(([name]) => name === "data-kdm-hidden") === true ? " (hidden)" : "";
    const head = `${indent}${handleOf(element, page)} ${kind}${layoutOf(element)}${said === "" ? "" : ` ${said}`}${actionOf(element, page, names)}${hidden}`;
    // A small box of plain things reads best on one line.
    const leaves = element.children.length > 0 && element.children.length <= 4 && element.children.every((child) => child.children.length === 0 && child.action === null && child.field === null && !(page.runtime?.handlers.some((h) => h.nodeId === child.nodeId) ?? false));
    if (leaves && (element.kind === "card" || element.kind === "container")) {
      lines.push(`${head}: ${summary(element)}`);
      return;
    }
    lines.push(head);
    writeChildren(element.children, depth + 1);
  };
  const writeChildren = (children: readonly IrElement[], depth: number): void => {
    let at = 0;
    while (at < children.length) {
      const first = children[at]!;
      let end = at + 1;
      while (end < children.length && shape(children[end]!) === shape(first) && first.children.length > 0) end += 1;
      write(first, depth);
      // Three or more alike (a list made from data): one, then the others by their first words.
      if (end - at >= 3) {
        const rest = children.slice(at + 1, end).map((child) => firstText(child)).filter((text): text is string => text !== null);
        lines.push(`${"  ".repeat(depth)}+${end - at - 1} more like it${rest.length > 0 ? `: ${rest.map((text) => JSON.stringify(text)).join(", ")}` : ""}`);
        at = end;
      } else {
        for (const other of children.slice(at + 1, end)) write(other, depth);
        at = end;
      }
    }
  };
  writeChildren(page.elements, 1);
  return lines.join("\n");
}

export function outlinePages(pages: readonly PageIR[]): string {
  return `${pages.map(outlinePage).join("\n\n")}\n`;
}
