// D-56 part 3: pages as templates for server-rendered backends. Each list a
// page loads at run time becomes the engine's own loop, so the backend fills
// in the records and the page does not fetch them again. Everything else is
// the same page.

import type { PageIR } from "./ir.js";
import type { OutputFile } from "./compile.js";

export const TEMPLATE_ENGINES = ["jinja", "erb", "blade", "go", "ejs", "handlebars"] as const;
export type TemplateEngine = (typeof TEMPLATE_ENGINES)[number];

interface Syntax {
  readonly extension: string;
  each(source: string, item: string): string;
  readonly end: string;
  field(item: string, name: string): string;
  ifEmpty(source: string): string;
  readonly endIf: string;
}

const ENGINES: Readonly<Record<TemplateEngine, Syntax>> = {
  jinja: { extension: ".jinja", each: (s, i) => `{% for ${i} in ${s} %}`, end: "{% endfor %}", field: (i, n) => `{{ ${i}.${n} }}`, ifEmpty: (s) => `{% if not ${s} %}`, endIf: "{% endif %}" },
  erb: { extension: ".html.erb", each: (s, i) => `<% ${s}.each do |${i}| %>`, end: "<% end %>", field: (i, n) => `<%= ERB::Util.h(${i}["${n}"]) %>`, ifEmpty: (s) => `<% if ${s}.empty? %>`, endIf: "<% end %>" },
  blade: { extension: ".blade.php", each: (s, i) => `@foreach ($${s} as $${i})`, end: "@endforeach", field: (i, n) => `{{ $${i}['${n}'] }}`, ifEmpty: (s) => `@if (empty($${s}))`, endIf: "@endif" },
  go: { extension: ".gohtml", each: (s) => `{{range .${s}}}`, end: "{{end}}", field: (_i, n) => `{{.${n}}}`, ifEmpty: (s) => `{{if not .${s}}}`, endIf: "{{end}}" },
  ejs: { extension: ".ejs", each: (s, i) => `<% ${s}.forEach((${i}) => { %>`, end: "<% }) %>", field: (i, n) => `<%= ${i}.${n} %>`, ifEmpty: (s) => `<% if (${s}.length === 0) { %>`, endIf: "<% } %>" },
  handlebars: { extension: ".hbs", each: (s) => `{{#each ${s}}}`, end: "{{/each}}", field: (_i, n) => `{{this.${n}}}`, ifEmpty: (s) => `{{#unless ${s}.length}}`, endIf: "{{/unless}}" },
};

type Loader = NonNullable<PageIR["runtime"]>["loaders"][number];

/** Lists shaped by remembered values (search, paging) stay in the browser, as do remembered lists. */
function served(loader: Loader): boolean {
  return loader.url !== null && loader.params === undefined && loader.lists.every((list) => list.paging === null && list.filters.every(([, , , key]) => key === null));
}

/** The element whose data-kdm-id is `id`, from its tag to its end tag. */
function elementAt(html: string, id: string): { start: number; end: number } | null {
  const marker = html.indexOf(`data-kdm-id="${id}"`);
  if (marker === -1) return null;
  const open = html.lastIndexOf("<", marker);
  const tag = /^<([a-z0-9]+)/.exec(html.slice(open))?.[1];
  if (tag === undefined) return null;
  let depth = 0;
  const pattern = new RegExp(`<${tag}\\b|</${tag}>`, "g");
  pattern.lastIndex = open;
  for (let match = pattern.exec(html); match !== null; match = pattern.exec(html)) {
    depth += match[0].startsWith("</") ? -1 : 1;
    if (depth === 0) return { start: open, end: match.index + match[0].length };
  }
  return null;
}

function singular(source: string): string {
  const base = source.replace(/ies$/, "y").replace(/s$/, "");
  return base === source ? `${source}Item` : base;
}

export function pageTemplate(page: PageIR, html: string, engine: TemplateEngine): string {
  const syntax = ENGINES[engine];
  let out = html;
  for (const loader of page.runtime?.loaders ?? []) {
    if (!served(loader)) continue;
    // The records come from the server: no fetch, and no loading note.
    out = out.replace(`data-kdm-id="${loader.nodeId}"`, `data-kdm-id="${loader.nodeId}" data-kdm-served`);
    if (loader.loading !== null) out = out.replace(`data-kdm-id="${loader.loading}" role="status"`, `data-kdm-id="${loader.loading}" data-kdm-hidden role="status"`);
    if (loader.empty !== null) {
      const empty = elementAt(out, loader.empty);
      if (empty !== null) {
        const markup = out.slice(empty.start, empty.end).replace(" data-kdm-hidden", "");
        out = `${out.slice(0, empty.start)}${syntax.ifEmpty(loader.source)}${markup}${syntax.endIf}${out.slice(empty.end)}`;
      }
    }
    const item = singular(loader.source);
    for (const list of loader.lists) {
      const at = out.indexOf(`<template data-kdm-template="${list.template}">`);
      if (at === -1) continue;
      const close = out.indexOf("</template>", at);
      const inner = out.slice(out.indexOf(">", at) + 1, close).trim();
      const filled = inner
        .replace(/data-kdm-id="/g, 'data-kdm-of="')
        .replace(/https:\/\/kadam\.invalid\/field\/[a-z/-]+?\/([A-Za-z0-9]+)/g, (_whole, name: string) => syntax.field(item, name));
      out = `${out.slice(0, at)}${syntax.each(loader.source, item)}${filled}${syntax.end}${out.slice(close + "</template>".length)}`;
    }
  }
  return out;
}

/** One template per page, at templates/<route><extension>. */
export function templateFiles(pages: readonly PageIR[], files: readonly OutputFile[], engine: TemplateEngine): OutputFile[] {
  return pages.flatMap((page) => {
    const trimmed = page.route.replace(/^\//, "").replace(/\/$/, "");
    const path = trimmed === "" ? "index.html" : `${trimmed}/index.html`;
    const html = files.find((file) => file.path === path);
    if (html === undefined || typeof html.contents !== "string") return [];
    const name = trimmed === "" ? "index" : trimmed.replace(/\//g, "-");
    return [{ ...html, path: `templates/${name}${ENGINES[engine].extension}`, contents: pageTemplate(page, html.contents, engine) }];
  });
}
