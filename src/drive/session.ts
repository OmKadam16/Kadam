// D-53: `kadam drive` — drive a built site by element name, in short text.
//
//   open /                    the page and its outline
//   click download            what changed, and whether it is what the source says
//   hover card1 | type email "me@x.com" | press Escape | width 390 | back
//   check                     problems on this page at this width, as text
//   outline                   this page's outline again
//   look hero                 a picture of one element, saved to a file
//   expect cart says "2"      ok, or what it is instead (D-54); also shown, hidden, is "x",
//                             open, closed, focus on x, at /route, no problems
//   click "Checkout"          a thing by its words, when only one thing says them
//
// It never opens another site: a link away from the site is reported, not followed.

import { createServer, type Server } from "node:http";
import { writeFileSync } from "node:fs";
import { extname, join } from "node:path";

import type { IrElement, PageIR } from "../compiler/ir.js";
import { outlinePage, pageHandles } from "../compiler/outline.js";
import type { OutputFile } from "../compiler/compile.js";
import { ChromePage, HiddenChrome } from "./chrome.js";
import { routeMatches, routePatternFile } from "../compiler/routes.js";

const TYPES: Readonly<Record<string, string>> = {
  ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml", ".png": "image/png",
  ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".avif": "image/avif", ".gif": "image/gif", ".woff2": "font/woff2",
  ".woff": "font/woff", ".json": "application/json", ".mp4": "video/mp4", ".webm": "video/webm", ".vtt": "text/vtt",
};

/** What a click should do, from the source. */
interface Expected {
  readonly path?: string;
  readonly dialog?: string;
  readonly shown?: string;
  readonly hidden?: string;
}

/** What the page looks like to an agent, compared before and after each step. */
interface Observation {
  /** Fields a browser would not send, with what it says, e.g. ["email", "Enter an email address."]. */
  readonly invalid: readonly (readonly [string, string])[];
  readonly path: string;
  readonly focus: string | null;
  readonly dialogs: readonly string[];
  readonly visible: readonly string[];
  readonly values: Readonly<Record<string, string>>;
  readonly expanded: Readonly<Record<string, string>>;
  /** The words of things with no handled parts inside, e.g. a counter. */
  readonly texts: Readonly<Record<string, string>>;
  /** D-55: the tab panels whose tabs are selected, and every tab panel. */
  readonly selected: readonly string[];
  readonly panels: readonly string[];
  readonly tabbed: readonly string[];
}

/** Runs in the page: names come from `window.__kdmHandles` (node id to handle). */
const PAGE_HELPERS = String.raw`
window.__kdm = {
  handle(element) {
    // D-55: a tab button stands for its panel.
    if (element && element.getAttribute && element.getAttribute("role") === "tab") {
      const panel = document.getElementById(element.getAttribute("aria-controls"));
      if (panel) element = panel;
    }
    for (let node = element; node && node.getAttribute; node = node.parentElement) {
      const own = window.__kdm.own(node);
      if (own) return own;
    }
    return null;
  },
  /** The node's own handle: its name, or for a row of a list, the name it was copied from and the row (D-56). */
  own(node) {
    const id = node.getAttribute("data-kdm-id");
    if (id) return window.__kdmHandles[id] || null;
    const of = node.getAttribute("data-kdm-of");
    if (!of || !window.__kdmHandles[of]) return null;
    const row = node.closest("[data-kdm-row]");
    return row ? window.__kdmHandles[of] + "[" + row.getAttribute("data-kdm-row") + "]" : null;
  },
  node(handle) {
    const row = /^(.+)\[(\d+)\]$/.exec(handle);
    const base = row ? row[1] : handle;
    const id = Object.keys(window.__kdmHandles).find((key) => window.__kdmHandles[key] === base);
    if (!id) return null;
    if (!row) return document.querySelector('[data-kdm-id="' + id + '"]');
    return [...document.querySelectorAll('[data-kdm-of="' + id + '"]')].find((node) => window.__kdm.own(node) === handle) || null;
  },
  /** Handles of the things whose own words are exactly these (D-54), shown ones first. */
  find(words) {
    const want = words.replace(/\s+/g, " ").trim().toLowerCase();
    const found = [];
    const contains = [];
    for (const node of document.querySelectorAll("[data-kdm-id], [data-kdm-of]")) {
      const handle = window.__kdm.own(node);
      if (!handle || found.some((item) => item.handle === handle)) continue;
      // A field is found by its label; a box with named parts inside only by its own aria-label.
      const label = node.querySelector(":scope > label");
      const summary = node.tagName === "DETAILS" ? node.querySelector(":scope > summary")
        : node.getAttribute("role") === "tabpanel" ? document.getElementById(node.getAttribute("aria-labelledby")) : null;
      const own = summary ? summary.textContent
        : label && node.querySelector(":scope > input, :scope > select, :scope > textarea, :scope > label > input") ? label.textContent
        : node.querySelector("[data-kdm-id], [data-kdm-of]") ? node.getAttribute("aria-label") || "" : node.textContent;
      const said = own.replace(/\s+/g, " ").trim().toLowerCase();
      if (said === want) found.push({ handle, shown: window.__kdm.shown(node) });
      // When nothing says exactly these words, something whose words contain them ("Apples, $3").
      else if (said !== "" && (" " + said.replace(/[^a-z0-9$%.@ -]/g, " ") + " ").includes(" " + want + " ")) contains.push({ handle, shown: window.__kdm.shown(node) });
    }
    const pick = found.length > 0 ? found : contains;
    const shown = pick.filter((item) => item.shown);
    return (shown.length > 0 ? shown : pick).map((item) => item.handle);
  },
  shown(element) {
    if (!element.checkVisibility({ checkVisibilityCSS: true })) return false;
    // A lazy picture has no size until it loads; it is shown when CSS shows it.
    if (element.tagName === "IMG") return true;
    const box = element.getBoundingClientRect();
    return box.width > 0 && box.height > 0;
  },
  observe() {
    const all = [...document.querySelectorAll("[data-kdm-id], [data-kdm-of]")].filter((node) => window.__kdm.own(node));
    const values = {};
    const expanded = {};
    const texts = {};
    const selected = [...document.querySelectorAll('[role="tab"][aria-selected="true"]')].map((tab) => window.__kdm.handle(tab)).filter(Boolean);
    const panels = [...document.querySelectorAll('[role="tabpanel"]')].map((panel) => window.__kdm.handle(panel)).filter(Boolean);
    // What a tab panel holds comes and goes with it: "x is selected" says it.
    const tabbed = [...document.querySelectorAll('[role="tabpanel"] [data-kdm-id]')].map((node) => window.__kdmHandles[node.getAttribute("data-kdm-id")]).filter(Boolean);
    for (const node of all) {
      const handle = window.__kdm.own(node);
      const control = node.matches("input, select, textarea") ? node : node.querySelector(":scope > input, :scope > select, :scope > textarea, :scope > label > input");
      if (control) values[handle] = control.type === "checkbox" || control.type === "radio" ? String(control.checked) : control.value;
      if (node.hasAttribute("aria-expanded")) expanded[handle] = node.getAttribute("aria-expanded");
      if (node.tagName === "DETAILS") expanded[handle] = String(node.open);
      if (!control && !node.querySelector("[data-kdm-id]")) texts[handle] = node.textContent.replace(/\s+/g, " ").trim().slice(0, 80);
    }
    const active = document.activeElement && document.activeElement !== document.body ? window.__kdm.handle(document.activeElement) : null;
    const invalid = [];
    for (const control of document.querySelectorAll("input, select, textarea")) {
      if (control.checkValidity()) continue;
      const handle = window.__kdm.handle(control);
      const error = control.parentElement && control.parentElement.querySelector(".kdm-field-error");
      const said = error && window.__kdm.shown(error) ? error.textContent : control.validationMessage;
      if (handle) invalid.push([handle, said]);
    }
    return {
      invalid,
      path: location.pathname + location.hash,
      focus: active,
      dialogs: [...document.querySelectorAll("dialog[open]")].map((dialog) => window.__kdm.handle(dialog)).filter(Boolean),
      visible: all.filter((node) => window.__kdm.shown(node)).map((node) => window.__kdm.own(node)),
      values,
      expanded,
      texts,
      selected,
      panels,
      tabbed,
    };
  },
  problems() {
    const out = [];
    const width = window.innerWidth;
    if (document.documentElement.scrollWidth > width + 1) {
      const wide = [...document.querySelectorAll("[data-kdm-id]")].filter((node) => window.__kdm.shown(node) && node.getBoundingClientRect().right > width + 1)
        .map((node) => window.__kdm.handle(node)).filter(Boolean);
      const deepest = wide.filter((handle, index) => wide.indexOf(handle) === index).slice(-3);
      out.push("the page scrolls sideways at " + width + "px (" + document.documentElement.scrollWidth + "px wide); wider than the screen: " + deepest.join(", "));
    }
    // While a dialog is open, the page behind it cannot be used: only the dialog counts.
    const modal = document.querySelector("dialog[open]");
    const inScope = (node) => !modal || modal.contains(node);
    const controls = [...document.querySelectorAll("a[href], button, input, select, textarea, summary, [tabindex='0']")].filter((node) => window.__kdm.shown(node) && !node.closest(".kdm-tooltip") && inScope(node));
    for (const node of controls) {
      const box = node.getBoundingClientRect();
      const name = window.__kdm.handle(node) || node.tagName.toLowerCase();
      const inline = node.matches(".kdm-inline-link");
      // WCAG 2.5.8: a target under 24px passes when a 24px circle on its middle touches no other target.
      if (!inline && (box.width < 24 || box.height < 24)) {
        const cx = box.left + box.width / 2, cy = box.top + box.height / 2;
        const crowded = controls.some((other) => {
          if (other === node || other.contains(node) || node.contains(other)) return false;
          const o = other.getBoundingClientRect();
          const dx = Math.max(o.left - cx, 0, cx - o.right), dy = Math.max(o.top - cy, 0, cy - o.bottom);
          return Math.hypot(dx, dy) < 12;
        });
        if (crowded) out.push(name + " is " + Math.round(box.width) + " by " + Math.round(box.height) + "px and close to another control; give it 24px or more room");
      }
      if (box.right < 0 || box.left > width) out.push(name + " is off the screen");
      const middle = document.elementFromPoint(Math.min(Math.max(box.left + box.width / 2, 0), width - 1), Math.min(Math.max(box.top + box.height / 2, 0), window.innerHeight - 1));
      if (box.top >= 0 && box.bottom <= window.innerHeight && middle && middle !== node && !node.contains(middle) && !middle.contains(node)) out.push(name + " is covered by " + (window.__kdm.handle(middle) || middle.tagName.toLowerCase()));
    }
    for (const image of document.images) {
      if (!window.__kdm.shown(image)) continue;
      const name = window.__kdm.handle(image) || "an image";
      if (image.complete && image.naturalWidth === 0) { out.push(name + " did not load (" + image.getAttribute("src") + ")"); continue; }
      // A picture drawn at another shape than its own, with nothing cropping it, is stretched.
      const fit = getComputedStyle(image).objectFit;
      const box = image.getBoundingClientRect();
      if (image.naturalWidth > 0 && box.width > 0 && box.height > 0 && (fit === "fill" || fit === "")) {
        const drawn = box.width / box.height, own = image.naturalWidth / image.naturalHeight;
        if (Math.abs(drawn / own - 1) > 0.05) out.push(name + " is stretched (drawn " + drawn.toFixed(2) + " wide per tall, the picture is " + own.toFixed(2) + "); keep its shape or let it fill its box");
      }
    }
    // Text cut off: words that run past a box that hides what does not fit (not one that scrolls),
    // unless an ellipsis or a line limit says it is on purpose.
    const texts = [...document.querySelectorAll("[data-kdm-id]")].filter((node) => window.__kdm.shown(node) && !node.closest(".kdm-tooltip") && inScope(node)
      && [...node.childNodes].some((child) => child.nodeType === 3 && child.textContent.trim() !== ""));
    for (const node of texts) {
      const style = getComputedStyle(node);
      if (style.textOverflow === "ellipsis" || (style.webkitLineClamp !== "none" && style.webkitLineClamp !== "")) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      const words = range.getBoundingClientRect();
      for (let box = node; box && box !== document.body; box = box.parentElement) {
        const clip = getComputedStyle(box);
        if (!["hidden", "clip"].includes(clip.overflowX) && !["hidden", "clip"].includes(clip.overflowY)) continue;
        const edge = box.getBoundingClientRect();
        if (words.bottom > edge.bottom + 1 || words.right > edge.right + 1) {
          out.push((window.__kdm.handle(node) || node.tagName.toLowerCase()) + "'s text is cut off by " + (box === node ? "its own box" : window.__kdm.handle(box) || "a box around it"));
          break;
        }
      }
    }
    // Text drawn over other text.
    const leaves = texts.filter((node) => node.textContent.trim() !== "" && !texts.some((other) => other !== node && node.contains(other)));
    // Once the page has scrolled, a bar that stays put (sticky or fixed) passes over the page on purpose.
    // At the top of the page, something pinned over text is still a problem.
    const pinned = (node) => {
      if (window.scrollY === 0) return null;
      for (let box = node; box && box !== document.body; box = box.parentElement) {
        const position = getComputedStyle(box).position;
        if (position === "fixed" || position === "sticky") return box;
      }
      return null;
    };
    const boxes = leaves.map((node) => [node, node.getBoundingClientRect()]);
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const [a, ra] = boxes[i], [b, rb] = boxes[j];
        if (a.contains(b) || b.contains(a) || pinned(a) !== pinned(b)) continue;
        const w = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left), h = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top);
        if (w <= 2 || h <= 2) continue;
        const smaller = Math.min(ra.width * ra.height, rb.width * rb.height);
        if (smaller > 0 && (w * h) / smaller > 0.2) out.push((window.__kdm.handle(a) || a.tagName.toLowerCase()) + " overlaps " + (window.__kdm.handle(b) || b.tagName.toLowerCase()));
      }
    }
    return [...new Set(out)];
  },
};
`;

export class DriveSession {
  #pages: readonly PageIR[];
  #files: ReadonlyMap<string, string | Uint8Array>;
  /** D-56: canned backend answers from checks/api.json, by "METHOD /path". */
  #answers = new Map<string, { readonly status: number; readonly body: unknown }>();
  #server: Server | null = null;
  #origin = "";
  #chrome: HiddenChrome | null = null;
  #page: ChromePage | null = null;
  #current: PageIR | null = null;
  #width = 1280;
  /** Requests to other sites, blocked since the last step. */
  #blocked: string[] = [];
  /** The last step pressed a submit button or Enter in a form. */
  #sending = false;
  readonly #lookDirectory: string;

  constructor(pages: readonly PageIR[], files: readonly OutputFile[], lookDirectory: string) {
    this.#pages = pages;
    this.#files = new Map(files.map((file) => [`/${file.path}`, file.contents]));
    this.#lookDirectory = lookDirectory;
  }

  async start(chromePath: string): Promise<void> {
    this.#server = createServer((request, response) => {
      const path = decodeURIComponent(new URL(request.url ?? "/", "http://x").pathname);
      // An answer for the address with its query (`/api/products?search=pea`) comes first, then the path's.
      const full = decodeURIComponent(request.url ?? "/");
      const answer = this.#answers.get(`${request.method ?? "GET"} ${full}`) ?? this.#answers.get(`${request.method ?? "GET"} ${path}`);
      if (answer !== undefined) {
        request.resume();
        response.writeHead(answer.status, { "content-type": "application/json", "cache-control": "no-store" }).end(JSON.stringify(answer.body ?? null));
        return;
      }
      const direct = this.#files.has(path) ? path : `${path.replace(/\/$/, "")}/index.html`;
      // D-58: /products/7 is the page written for /products/:id.
      const key = this.#files.has(direct) ? direct : routePatternFile(this.#files.keys(), path) ?? direct;
      const body = this.#files.get(key);
      if (body === undefined) {
        response.writeHead(404).end();
        return;
      }
      response.writeHead(200, { "content-type": TYPES[extname(key)] ?? "application/octet-stream", "cache-control": "no-store" }).end(body);
    });
    await new Promise<void>((resolve) => this.#server!.listen(0, "127.0.0.1", resolve));
    const address = this.#server.address();
    this.#origin = `http://127.0.0.1:${typeof address === "object" && address !== null ? address.port : 0}`;
    this.#chrome = await HiddenChrome.launch(chromePath);
    this.#page = await this.#chrome.page();
    await this.#page.send("Page.enable");
    await this.#page.send("Runtime.enable");
    // Never reach another site: a request that leaves this one is stopped and reported.
    this.#page!.on("Fetch.requestPaused", (params) => {
      const request = params.request as { url: string; method: string };
      const id = String(params.requestId);
      if (request.url.startsWith(this.#origin) || /^(data|blob|about):/.test(request.url)) {
        void this.#page!.send("Fetch.continueRequest", { requestId: id });
      } else {
        this.#blocked.push(`${request.method === "GET" ? "" : `${request.method} `}${request.url}`);
        // A page load answered with 204 No Content leaves the browser where it was.
        if (params.resourceType === "Document") void this.#page!.send("Fetch.fulfillRequest", { requestId: id, responseCode: 204, responseHeaders: [] });
        else void this.#page!.send("Fetch.failRequest", { requestId: id, errorReason: "BlockedByClient" });
      }
    });
    await this.#page!.send("Fetch.enable", { patterns: [{ urlPattern: "*" }] });
    await this.#setWidth(this.#width);
  }

  /** D-53: a new build of the same site; the open page is loaded again. Returns what to say. */
  async update(pages: readonly PageIR[], files: readonly OutputFile[]): Promise<string[]> {
    this.#pages = pages;
    this.#files = new Map(files.map((file) => [`/${file.path}`, file.contents]));
    if (this.#current === null) return [];
    const route = this.#current.route;
    const still = this.#pageFor(route);
    if (still === null) {
      this.#current = null;
      return [`the source changed and ${route} is gone; open one of ${pages.map((page) => page.route).join(", ")}`];
    }
    const lines = await this.#open(route);
    return [`the source changed; ${route} was loaded again`, ...lines.filter((line) => line.startsWith("problem:"))];
  }

  /** D-53: a small picture of one element, for an MCP client to show inline. */
  async picture(handle: string): Promise<{ data: string; width: number; height: number } | string> {
    if (this.#current === null) return "no page is open";
    const element = this.#element(handle);
    if (element === null) return this.#unknown(handle)[0]!;
    const box = await this.#page!.evaluate<{ x: number; y: number; width: number; height: number } | null>(`(() => { const node = window.__kdm.node(${JSON.stringify(handle)}); if (!node) return null; node.scrollIntoView({ block: "center" }); const b = node.getBoundingClientRect(); return { x: b.left + scrollX, y: b.top + scrollY, width: b.width, height: b.height }; })()`);
    if (box === null || box.width === 0) return `cannot look at ${handle}: it is not shown`;
    const scale = Math.min(1, 640 / box.width, 640 / box.height);
    const shot = await this.#page!.send("Page.captureScreenshot", { format: "png", captureBeyondViewport: true, clip: { ...box, scale } });
    return { data: String(shot.data), width: Math.round(box.width * scale), height: Math.round(box.height * scale) };
  }

  /** D-56: what a stand-in backend answers ("GET /api/products": [...], "POST /api/orders": { "status": 201 }). */
  answers(answers: ReadonlyMap<string, { readonly status: number; readonly body: unknown }>): void {
    this.#answers = new Map(answers);
  }

  /** The route of the open page, if any. */
  get route(): string | null {
    return this.#current?.route ?? null;
  }

  close(): void {
    this.#page?.close();
    this.#chrome?.close();
    this.#server?.close();
    this.#server?.closeAllConnections();
  }

  /** Runs one command line and returns what to tell the agent. */
  async run(line: string): Promise<string[]> {
    const words = splitCommand(line);
    const [command, ...rest] = words;
    // D-54: a target in quotes is the one thing whose words those are.
    {
      const first = splitQuoted(line)[1];
      const targets = new Set(["click", "hover", "type", "look", "expect"]);
      if (first !== undefined && first.quoted && targets.has(command ?? "") && this.#current !== null) {
        const handles = await this.#page!.evaluate<string[]>(`window.__kdm.find(${JSON.stringify(first.text)})`);
        // Gone counts as hidden: `expect "Buy milk" hidden` after the row is removed.
        if (handles.length === 0 && command === "expect" && rest[1] === "hidden") return ["ok"];
        if (handles.length === 0) return [`nothing on ${this.#current.route} says ${JSON.stringify(first.text)}; run outline to see the names`];
        if (handles.length > 1) return [`several things say ${JSON.stringify(first.text)}: ${list(handles)}; use one of those names`];
        rest[0] = handles[0]!;
      }
    }
    if (command !== "open" && command !== "width" && this.#current === null) return [`no page is open; open one of ${this.#pages.map((page) => page.route).join(", ")}`];
    try {
      switch (command) {
        case "open": return await this.#open(rest[0] ?? "/");
        case "click": return await this.#click(rest[0]);
        case "hover": return await this.#hover(rest[0]);
        case "type": return await this.#type(rest[0], rest.length > 2 ? rest.slice(1).join(" ") : rest[1]);
        case "press": return await this.#press(rest[0]);
        case "width": return await this.#widthCommand(rest[0]);
        case "back": return await this.#back();
        case "check": return await this.#check();
        case "outline": return this.#current === null ? ["no page is open; open / first"] : outlinePage(this.#current).split("\n");
        case "look": return await this.#look(rest[0]);
        case "expect": return await this.#expect(rest);
        case "wait": return await this.#wait(rest[0]);
        default: return [`I don't know the command ${JSON.stringify(command ?? "")}; use open, click, hover, type, press, width, back, check, outline, look, expect or wait`];
      }
    } catch (error) {
      return [`failed: ${error instanceof Error ? error.message : String(error)}`];
    }
  }

  async #setWidth(width: number): Promise<void> {
    this.#width = width;
    await this.#page!.send("Emulation.setDeviceMetricsOverride", { width, height: 900, deviceScaleFactor: 1, mobile: width < 768 });
    // Behaviour, not animation: reduced motion makes every step settle at once.
    await this.#page!.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  }

  async #open(route: string): Promise<string[]> {
    const page = this.#pageFor(route);
    if (page === null) return [`no page at ${route}; pages: ${this.#pages.map((candidate) => candidate.route).join(", ")}`];
    const loaded = this.#page!.once("Page.loadEventFired", 10000);
    await this.#page!.send("Page.navigate", { url: `${this.#origin}${route}` });
    await loaded;
    await this.#ready();
    const problems = await this.#page!.evaluate<string[]>("window.__kdm.problems()");
    // The outline is one command away (`outline`); an agent that has read it does not pay for it twice.
    return [`opened ${this.#current!.route} "${this.#current!.title}"`, ...problems.map((problem) => `problem: ${problem}`)];
  }

  #pageFor(path: string): PageIR | null {
    const plain = path.split("#")[0]!.split("?")[0]!;
    const withSlash = plain.endsWith("/") ? plain : `${plain}/`;
    return this.#pages.find((page) => page.route === plain || page.route === withSlash || `${page.route}/` === withSlash)
      ?? this.#pages.find((page) => page.route.includes(":") && routeMatches(page.route, plain)) ?? null;
  }

  /** After a load: which page this is, and the helpers with its handles. */
  async #ready(): Promise<void> {
    for (let attempt = 0; attempt < 50; attempt++) {
      try {
        const state = await this.#page!.evaluate<string>("document.readyState");
        if (state === "complete") break;
      } catch {
        // The page is between documents.
      }
      await sleep(100);
    }
    const path = await this.#page!.evaluate<string>("location.pathname");
    this.#current = this.#pageFor(path);
    const handles = this.#current === null ? {} : Object.fromEntries(pageHandles(this.#current));
    await this.#page!.evaluate(`window.__kdmHandles = ${JSON.stringify(handles)}; ${PAGE_HELPERS}; true`);
  }

  #element(handle: string | undefined): IrElement | null {
    if (this.#current === null || handle === undefined) return null;
    // A row of a list (`button2[1]`) is the element it was copied from.
    handle = handle.replace(/\[\d+\]$/, "");
    const handles = pageHandles(this.#current);
    const found = (list: readonly IrElement[]): IrElement | null => {
      for (const element of list) {
        if (handles.get(element.nodeId) === handle) return element;
        const inner = found(element.children);
        if (inner !== null) return inner;
      }
      return null;
    };
    return found(this.#current.elements);
  }

  #unknown(handle: string | undefined): string[] {
    if (this.#current === null) return ["no page is open; open / first"];
    const all = [...pageHandles(this.#current).values()];
    const close = all.filter((candidate) => handle !== undefined && (candidate.includes(handle) || handle.includes(candidate))).slice(0, 5);
    return [`nothing on ${this.#current.route} is called ${JSON.stringify(handle ?? "")}${close.length > 0 ? `; did you mean ${close.join(", ")}?` : "; run outline to see the names"}`];
  }

  /** Scrolls it into view and returns the middle of its box, or why it cannot be pressed. */
  async #target(handle: string): Promise<{ x: number; y: number } | string> {
    return this.#page!.evaluate<{ x: number; y: number } | string>(`(() => {
      let node = window.__kdm.node(${JSON.stringify(handle)});
      // D-55: a tab panel is chosen with its tab.
      if (node && node.getAttribute("role") === "tabpanel") node = document.getElementById(node.getAttribute("aria-labelledby")) || node;
      if (!node) return "it is not on the page";
      node.scrollIntoView({ block: "center", inline: "center", behavior: "instant" });
      if (!window.__kdm.shown(node)) return "it is hidden";
      const box = node.getBoundingClientRect();
      const x = box.left + box.width / 2, y = box.top + box.height / 2;
      const top = document.elementFromPoint(x, y);
      if (top && top !== node && !node.contains(top) && !top.contains(node)) return "it is covered by " + (window.__kdm.handle(top) || top.tagName.toLowerCase());
      return { x, y };
    })()`);
  }

  /** D-58: `wait 3` (seconds, at most 10), for timers; says what changed meanwhile. */
  async #wait(seconds: string | undefined): Promise<string[]> {
    const time = Number(seconds);
    if (!Number.isFinite(time) || time <= 0 || time > 10) return ["wait takes a number of seconds from 0.1 to 10, for example: wait 3"];
    const before = await this.#observe();
    await sleep(time * 1000);
    return this.#describe(before, await this.#observe(), null);
  }

  /** D-54: `expect …` answers `ok`, or what it found instead. */
  async #expect(rest: readonly string[]): Promise<string[]> {
    const usage = 'expect needs a thing and what should be true: says "...", shown, hidden, selected, is "...", is checked, open, closed; or: expect focus on x, expect at /route, expect no problems';
    const now = await this.#observe();
    const answer = (ok: boolean, wanted: string, saw: string): string[] => [ok ? "ok" : `problem: expected ${wanted}, but ${saw}`];
    const [first, second, third] = rest;
    if (first === "no" && second === "problems") {
      const problems = await this.#page!.evaluate<string[]>("window.__kdm.problems()");
      return problems.length === 0 ? ["ok"] : problems.map((problem) => `problem: ${problem}`);
    }
    if (first === "at" && second !== undefined) {
      const ok = now.path === second || `${now.path}/` === second || now.path === `${second}/`;
      return answer(ok, `to be at ${second}`, `this is ${now.path}`);
    }
    if (first === "focus" && second === "on" && third !== undefined) {
      if (this.#element(third) === null) return this.#unknown(third);
      return answer(now.focus === third, `focus on ${third}`, now.focus === null ? "nothing has focus" : `focus is on ${now.focus}`);
    }
    if (first === undefined || second === undefined) return [usage];
    if (this.#element(first) === null) return this.#unknown(first);
    const shown = now.visible.includes(first);
    switch (second) {
      case "shown": return answer(shown, `${first} to be shown`, "it is hidden");
      case "selected": {
        if (!now.panels.includes(first)) return [`${first} is not a tab`];
        return answer(now.selected.includes(first), `${first} to be selected`, `${now.selected.filter((handle) => now.panels.includes(handle)).join(", ") || "another tab"} is`);
      }
      case "hidden": return answer(!shown, `${first} to be hidden`, "it is shown");
      case "says": {
        if (third === undefined) return [usage];
        const said = now.texts[first] ?? (await this.#page!.evaluate<string>(`(() => { const node = window.__kdm.node(${JSON.stringify(first)}); return node ? node.textContent.replace(/\\s+/g, " ").trim() : ""; })()`));
        return answer(said === third.replace(/\s+/g, " ").trim(), `${first} to say ${JSON.stringify(third)}`, `it says ${JSON.stringify(said)}`);
      }
      case "is": {
        if (third === undefined) return [usage];
        const value = now.values[first];
        if (value === undefined) return [`${first} has no value; use says for words`];
        if (third === "checked" || third === "unchecked") return answer(value === String(third === "checked"), `${first} to be ${third}`, `it is ${value === "true" ? "checked" : "unchecked"}`);
        return answer(value === third, `${first} to be ${JSON.stringify(third)}`, `it is ${JSON.stringify(value)}`);
      }
      case "open":
      case "closed": {
        const state = now.dialogs.includes(first) ? "true" : now.expanded[first] ?? (this.#element(first)?.kind === "dialog" ? "false" : undefined);
        if (state === undefined) return [`${first} does not open or close; use shown or hidden`];
        return answer(state === String(second === "open"), `${first} to be ${second}`, `it is ${state === "true" ? "open" : "closed"}`);
      }
      default: return [usage];
    }
  }

  async #observe(): Promise<Observation> {
    return this.#page!.evaluate<Observation>("window.__kdm.observe()");
  }

  async #click(handle: string | undefined): Promise<string[]> {
    const element = this.#element(handle);
    if (element === null) return this.#unknown(handle);
    // Never leave the site: say where it goes instead.
    if (element.action?.kind === "external") return [`${handle} opens ${element.action.url} (another site; not followed)`];
    if (element.action?.kind === "href" && /^(mailto|tel):/.test(element.action.href)) return [`${handle} opens ${element.action.href} (not followed)`];
    const at = await this.#target(handle!);
    if (typeof at === "string") return [`cannot click ${handle}: ${at}`];
    const before = await this.#observe();
    this.#sending = await this.#page!.evaluate<boolean>(`(() => { const node = window.__kdm.node(${JSON.stringify(handle)}); return !!node && node.matches("button[type=submit], input[type=submit]") && !!node.form; })()`);
    for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) {
      await this.#page!.send("Input.dispatchMouseEvent", { type, x: at.x, y: at.y, button: "left", clickCount: 1 });
    }
    return this.#after(before, this.#expected(element));
  }

  async #hover(handle: string | undefined): Promise<string[]> {
    const element = this.#element(handle);
    if (element === null) return this.#unknown(handle);
    const at = await this.#target(handle!);
    if (typeof at === "string") return [`cannot hover ${handle}: ${at}`];
    const before = await this.#observe();
    await this.#page!.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: at.x, y: at.y });
    const lines = await this.#after(before, null);
    const tip = await this.#page!.evaluate<string | null>(`(() => { const node = window.__kdm.node(${JSON.stringify(handle)}); const tip = node && node.querySelector(".kdm-tooltip"); return tip && getComputedStyle(tip).opacity !== "0" ? tip.textContent : null; })()`);
    return tip === null ? lines : [...lines.filter((line) => line !== "nothing changed"), `its tooltip shows ${JSON.stringify(tip)}`];
  }

  async #type(handle: string | undefined, text: string | undefined): Promise<string[]> {
    const element = this.#element(handle);
    if (element === null) return this.#unknown(handle);
    if (text === undefined) return [`type needs the words in quotes: type ${handle} "..."`];
    const focused = await this.#page!.evaluate<boolean>(`(() => { const node = window.__kdm.node(${JSON.stringify(handle)}); const control = node && (node.matches("input, textarea, select") ? node : node.querySelector("input, textarea, select")); if (!control) return false; control.scrollIntoView({ block: "center" }); control.focus(); if (control.select) control.select(); return true; })()`);
    if (!focused) return [`${handle} is not something you can type in`];
    const before = await this.#observe();
    await this.#page!.send("Input.insertText", { text });
    return this.#after(before, null);
  }

  async #press(key: string | undefined): Promise<string[]> {
    const keys: Readonly<Record<string, { key: string; code: string; keyCode: number }>> = {
      Escape: { key: "Escape", code: "Escape", keyCode: 27 }, Enter: { key: "Enter", code: "Enter", keyCode: 13 }, Tab: { key: "Tab", code: "Tab", keyCode: 9 },
      Space: { key: " ", code: "Space", keyCode: 32 }, ArrowDown: { key: "ArrowDown", code: "ArrowDown", keyCode: 40 }, ArrowUp: { key: "ArrowUp", code: "ArrowUp", keyCode: 38 },
      ArrowLeft: { key: "ArrowLeft", code: "ArrowLeft", keyCode: 37 }, ArrowRight: { key: "ArrowRight", code: "ArrowRight", keyCode: 39 },
      Home: { key: "Home", code: "Home", keyCode: 36 }, End: { key: "End", code: "End", keyCode: 35 },
    };
    const chosen = keys[key ?? ""];
    if (chosen === undefined) return [`press takes ${Object.keys(keys).join(", ")}`];
    const before = await this.#observe();
    this.#sending = chosen.key === "Enter" && await this.#page!.evaluate<boolean>("!!(document.activeElement && document.activeElement.form && document.activeElement.matches('input'))");
    await this.#page!.send("Input.dispatchKeyEvent", { type: "keyDown", key: chosen.key, code: chosen.code, windowsVirtualKeyCode: chosen.keyCode, ...(chosen.key === "Enter" ? { text: "\r" } : {}) });
    await this.#page!.send("Input.dispatchKeyEvent", { type: "keyUp", key: chosen.key, code: chosen.code, windowsVirtualKeyCode: chosen.keyCode });
    return this.#after(before, null);
  }

  async #widthCommand(value: string | undefined): Promise<string[]> {
    const width = Number(value);
    if (!Number.isInteger(width) || width < 240 || width > 3840) return ["width takes a number of pixels from 240 to 3840, like width 390"];
    await this.#setWidth(width);
    await sleep(150);
    const problems = this.#current === null ? [] : await this.#page!.evaluate<string[]>("window.__kdm.problems()");
    return [`the window is ${width}px wide`, ...problems.map((problem) => `problem: ${problem}`)];
  }

  async #back(): Promise<string[]> {
    const before = this.#current === null ? null : await this.#observe();
    await this.#page!.evaluate("history.back(); true");
    await sleep(400);
    await this.#ready();
    return before === null ? [`now at ${this.#current?.route ?? "?"}`] : this.#describe(before, await this.#observe(), null);
  }

  async #check(): Promise<string[]> {
    if (this.#current === null) return ["no page is open; open / first"];
    const problems = await this.#page!.evaluate<string[]>("window.__kdm.problems()");
    return problems.length === 0 ? [`no problems on ${this.#current.route} at ${this.#width}px`] : problems.map((problem) => `problem: ${problem}`);
  }

  async #look(handle: string | undefined): Promise<string[]> {
    const element = this.#element(handle);
    if (element === null) return this.#unknown(handle);
    const box = await this.#page!.evaluate<{ x: number; y: number; width: number; height: number } | null>(`(() => { const node = window.__kdm.node(${JSON.stringify(handle)}); if (!node) return null; node.scrollIntoView({ block: "center" }); const b = node.getBoundingClientRect(); return { x: b.left + scrollX, y: b.top + scrollY, width: b.width, height: b.height }; })()`);
    if (box === null || box.width === 0) return [`cannot look at ${handle}: it is not shown`];
    // Small on purpose: a picture costs tokens.
    const scale = Math.min(1, 640 / box.width);
    const shot = await this.#page!.send("Page.captureScreenshot", { format: "png", captureBeyondViewport: true, clip: { ...box, scale } });
    const file = join(this.#lookDirectory, `kadam-look-${handle!.replace(/[^A-Za-z0-9-]/g, "")}.png`);
    writeFileSync(file, Buffer.from(String(shot.data), "base64"));
    return [`saved ${Math.round(box.width * scale)} by ${Math.round(box.height * scale)}px picture of ${handle} to ${file}`];
  }

  /** Only the handles whose parent is not in the list too: `dialog`, not each thing in it. */
  #outermost(handles: readonly string[]): string[] {
    if (this.#current === null) return [...handles];
    const map = pageHandles(this.#current);
    const parents = new Map<string, string | null>();
    const visit = (element: IrElement, parent: string | null): void => {
      const handle = map.get(element.nodeId) ?? element.nodeId;
      parents.set(handle, parent);
      element.children.forEach((child) => visit(child, handle));
    };
    this.#current.elements.forEach((element) => visit(element, null));
    const set = new Set(handles);
    return handles.filter((handle) => {
      // A row's parts (`text2[1]` in `group2[1]`) go with the row.
      const row = /\[\d+\]$/.exec(handle)?.[0] ?? "";
      const base = handle.slice(0, handle.length - row.length);
      for (let up = parents.get(base) ?? null; up !== null; up = parents.get(up) ?? null) if (set.has(`${up}${row}`) || set.has(up)) return false;
      return true;
    });
  }

  /** What clicking it should do, from the source. */
  #expected(element: IrElement): Expected | null {
    if (element.kind === "tab") return { shown: pageHandles(this.#current!).get(element.nodeId) ?? element.name };
    if (element.action?.kind === "navigate") return { path: element.action.route };
    if (element.action?.kind === "href" && element.action.href.startsWith("#")) return { path: `${this.#current!.route}${element.action.href}` };
    const handlers = this.#current?.runtime?.handlers.filter((handler) => handler.nodeId === element.nodeId && handler.trigger === "click") ?? [];
    const handles = this.#current === null ? new Map<string, string>() : pageHandles(this.#current);
    for (const effect of handlers.flatMap((handler) => handler.effects)) {
      if (effect.type === "open-dialog") return { dialog: handles.get(effect.target) ?? effect.target };
      if (effect.type === "visibility" && effect.mode === "show") return { shown: handles.get(effect.target) ?? effect.target };
      if (effect.type === "visibility" && effect.mode === "hide") return { hidden: handles.get(effect.target) ?? effect.target };
    }
    return null;
  }

  async #after(before: Observation, expected: Expected | null): Promise<string[]> {
    await sleep(250);
    // A new document (another page, or this one loaded again) needs the helpers again.
    const fresh = await this.#page!.evaluate<boolean>("typeof window.__kdm === 'undefined'").catch(() => true);
    if (fresh) await this.#ready();
    return this.#describe(before, await this.#observe(), expected);
  }

  #describe(before: Observation, after: Observation, expected: Expected | null): string[] {
    const lines: string[] = [];
    // Pictures and fonts from other sites are not news; pages and form posts are.
    const leaving = this.#blocked.filter((url) => !/\.(?:png|jpe?g|gif|webp|avif|svg|woff2?|ttf|css|js)(?:\?|$)/i.test(url));
    this.#blocked = [];
    for (const url of [...new Set(leaving)]) lines.push(`it tried to open ${url} (another site; stopped)`);
    if (after.path !== before.path) lines.push(`now at ${after.path}${this.#current !== null ? ` "${this.#current.title}"` : ""}`);
    for (const dialog of after.dialogs) if (!before.dialogs.includes(dialog)) lines.push(`dialog ${dialog} opened`);
    for (const dialog of before.dialogs) if (!after.dialogs.includes(dialog)) lines.push(`dialog ${dialog} closed`);
    if (after.path === before.path) {
      // A tab panel that comes and goes is said once, as the tab that is selected.
      for (const handle of after.selected) if (!before.selected.includes(handle)) lines.push(`${handle} is selected`);
      const tabChanged = after.selected.some((handle) => !before.selected.includes(handle));
      const quiet = (handle: string): boolean => after.panels.includes(handle) || (tabChanged && after.tabbed.includes(handle));
      const shown = after.visible.filter((handle) => !before.visible.includes(handle) && !quiet(handle));
      const hidden = before.visible.filter((handle) => !after.visible.includes(handle) && !quiet(handle));
      if (shown.length > 0) lines.push(`shown: ${list(this.#outermost(shown))}`);
      if (hidden.length > 0) lines.push(`hidden: ${list(this.#outermost(hidden))}`);
      for (const [handle, value] of Object.entries(after.expanded)) if (before.expanded[handle] !== value) lines.push(`${handle} is ${value === "true" ? "open" : "closed"}`);
      for (const [handle, value] of Object.entries(after.values)) if (before.values[handle] !== value) lines.push(`${handle} is now ${JSON.stringify(value)}`);
      // Words that changed in place: a counter, a total, a status line.
      for (const [handle, value] of Object.entries(after.texts)) {
        if (before.texts[handle] !== undefined && before.texts[handle] !== value && after.visible.includes(handle)) lines.push(`${handle} now says ${JSON.stringify(value)}`);
      }
    }
    if (after.focus !== before.focus && after.focus !== null) lines.push(`focus on ${after.focus}`);
    // A form the browser would not send: say which fields and why.
    if (this.#sending && after.path === before.path && after.invalid.length > 0) {
      lines.push(`not sent: ${after.invalid.map(([handle, said]) => `${handle} (${said})`).join(", ")}`);
    }
    this.#sending = false;
    if (expected !== null) {
      const met = (expected.path === undefined || after.path === expected.path || `${after.path}/` === expected.path)
        && (expected.dialog === undefined || after.dialogs.includes(expected.dialog))
        && (expected.shown === undefined || after.visible.includes(expected.shown))
        && (expected.hidden === undefined || !after.visible.includes(expected.hidden));
      const what = expected.path !== undefined ? `go to ${expected.path}` : expected.dialog !== undefined ? `open ${expected.dialog}` : expected.shown !== undefined ? `show ${expected.shown}` : `hide ${expected.hidden}`;
      lines.push(met ? `as the source says (${what})` : `problem: the source says it should ${what}, but it did not`);
    }
    return lines.length === 0 ? ["nothing changed"] : lines;
  }
}

function list(handles: readonly string[]): string {
  return handles.length <= 8 ? handles.join(", ") : `${handles.slice(0, 8).join(", ")} and ${handles.length - 8} more`;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Like splitCommand, and says which words were in quotes. */
export function splitQuoted(line: string): { text: string; quoted: boolean }[] {
  const out: { text: string; quoted: boolean }[] = [];
  const pattern = /"((?:[^"\\]|\\.)*)"|(\S+)/g;
  for (let match = pattern.exec(line); match !== null; match = pattern.exec(line)) {
    out.push(match[1] !== undefined ? { text: match[1].replace(/\\(.)/g, "$1"), quoted: true } : { text: match[2]!, quoted: false });
  }
  return out;
}

/** `type email "me@x.com"` into ["type", "email", "me@x.com"]. */
export function splitCommand(line: string): string[] {
  const out: string[] = [];
  const pattern = /"((?:[^"\\]|\\.)*)"|(\S+)/g;
  for (let match = pattern.exec(line); match !== null; match = pattern.exec(line)) {
    out.push(match[1] !== undefined ? match[1].replace(/\\(.)/g, "$1") : match[2]!);
  }
  return out;
}
