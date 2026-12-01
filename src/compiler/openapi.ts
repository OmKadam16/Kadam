// D-56: check a project's pages against its backend's OpenAPI description, so a
// field the backend renamed is a build error instead of a broken page. OpenAPI
// is what FastAPI, Django REST framework, Rails (rswag), Laravel, Spring,
// ASP.NET and Go tools write; the backend's language does not matter.

import type { DiagnosticBag } from "../core/diagnostics/diagnostic.js";
import type { ElementNode, ShapeFieldType, StateType } from "../core/ast/nodes.js";
import type { Span } from "../core/source/source-file.js";

type Schema = Record<string, unknown>;

export interface OpenApi {
  readonly paths: Readonly<Record<string, Readonly<Record<string, Schema>>>>;
  readonly components?: { readonly schemas?: Readonly<Record<string, Schema>> };
}

/** Reads the file's JSON; null with a message when it is not OpenAPI. */
export function readOpenApi(text: string): OpenApi | string {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    return `it is not JSON (${error instanceof Error ? error.message : String(error)})`;
  }
  const value = parsed as { openapi?: unknown; paths?: unknown };
  if (typeof value !== "object" || value === null || typeof value.openapi !== "string" || !value.openapi.startsWith("3")) {
    return 'it is not an OpenAPI 3 file (it needs "openapi": "3.x")';
  }
  if (typeof value.paths !== "object" || value.paths === null) return 'it has no "paths"';
  return parsed as OpenApi;
}

/** The path's operations: "/api/products/{id}" matches "/api/products/7". */
function operations(api: OpenApi, url: string): Readonly<Record<string, Schema>> | null {
  const path = url.split("?")[0]!.replace(/^https?:\/\/[^/]+/, "");
  if (api.paths[path] !== undefined) return api.paths[path]!;
  for (const [template, ops] of Object.entries(api.paths)) {
    const pattern = new RegExp(`^${template.replace(/[.*+?^$()|[\]\\]/g, "\\$&").replace(/\\\{[^}]+\\\}|\{[^}]+\}/g, "[^/]+")}$`);
    if (pattern.test(path)) return ops;
  }
  return null;
}

function resolve(api: OpenApi, schema: unknown, depth = 0): Schema | null {
  if (typeof schema !== "object" || schema === null || depth > 16) return null;
  const ref = (schema as { $ref?: unknown }).$ref;
  if (typeof ref === "string") {
    const name = /^#\/components\/schemas\/(.+)$/.exec(ref)?.[1];
    return name === undefined ? null : resolve(api, api.components?.schemas?.[decodeURIComponent(name)], depth + 1);
  }
  // allOf: the fields of every part.
  const all = (schema as { allOf?: unknown }).allOf;
  if (Array.isArray(all)) {
    const properties: Record<string, unknown> = {};
    const required: string[] = [];
    for (const part of all) {
      const resolved = resolve(api, part, depth + 1);
      Object.assign(properties, (resolved?.properties as Record<string, unknown> | undefined) ?? {});
      required.push(...(((resolved?.required as string[] | undefined) ?? [])));
    }
    return { type: "object", properties, required };
  }
  return schema as Schema;
}

function json(api: OpenApi, holder: unknown): Schema | null {
  const content = (holder as { content?: Record<string, { schema?: unknown }> } | undefined)?.content;
  const media = content?.["application/json"] ?? (content === undefined ? undefined : Object.entries(content).find(([type]) => type.includes("json"))?.[1]);
  return media === undefined ? null : resolve(api, media.schema);
}

/** What the backend calls a type, in Kadam's words. */
function kadamType(api: OpenApi, schema: unknown): ShapeFieldType | StateType | "list" | "record" | null {
  const resolved = resolve(api, schema);
  if (resolved === null) return null;
  const type = Array.isArray(resolved.type) ? resolved.type.find((t) => t !== "null") : resolved.type;
  if (type === "string") return resolved.format === "uri" || resolved.format === "url" ? "url" : "text";
  if (type === "integer" || type === "number") return "number";
  if (type === "boolean") return "boolean";
  if (type === "array") return "list";
  if (type === "object") return "record";
  return null;
}

const SAME: Readonly<Record<string, readonly string[]>> = {
  text: ["text", "url"],
  url: ["url", "text"],
  number: ["number"],
  "yes/no": ["boolean"],
  boolean: ["boolean"],
};

/**
 * Every load must be a GET the backend has, answering a list (or { items })
 * whose records have each field the page reads, with the same type. Every
 * send must be a method the backend has, with a JSON body whose fields are
 * the values sent, and nothing it requires left out.
 */
export function checkAgainstOpenApi(elements: readonly ElementNode[], api: OpenApi, file: string, diagnostics: DiagnosticBag): void {
  const states = new Map<string, StateType>();
  const collect = (list: readonly ElementNode[]): void => {
    for (const element of list) {
      for (const statement of element.statements) if (statement.type === "remember") states.set(statement.name, statement.valueType);
      collect(element.children);
    }
  };
  collect(elements);
  const error = (message: string, span: Span, hint: string): void => diagnostics.error("KDM3062", message, span, hint);
  const visit = (list: readonly ElementNode[]): void => {
    for (const element of list) {
      for (const statement of element.statements) {
        if (statement.type === "data-load" && statement.server === undefined) {
          const ops = operations(api, statement.url);
          if (ops === null) {
            error(`${file} has no ${statement.url}`, statement.urlSpan, `the backend's paths: ${Object.keys(api.paths).slice(0, 8).join(", ")}`);
            continue;
          }
          if (ops.get === undefined) {
            error(`${file} has no GET for ${statement.url}`, statement.urlSpan, `it has: ${Object.keys(ops).map((m) => m.toUpperCase()).join(", ")}`);
            continue;
          }
          const responses = (ops.get.responses ?? {}) as Record<string, unknown>;
          const answer = json(api, responses["200"] ?? responses["2XX"] ?? responses.default);
          if (answer === null) continue;
          const list = kadamType(api, answer) === "list" ? answer : resolve(api, (answer.properties as Record<string, unknown> | undefined)?.items);
          const record = list === null ? null : resolve(api, list.items);
          if (record === null) {
            error(`${statement.url} does not answer a list`, statement.urlSpan, "a load shows a list of records: the backend should answer [ ... ] or { \"items\": [ ... ] }");
            continue;
          }
          const shape = element.statements.find((s) => s.type === "data-shape");
          if (shape?.type !== "data-shape") continue;
          const properties = (record.properties ?? {}) as Record<string, unknown>;
          for (const field of shape.fields) {
            if (properties[field.name] === undefined) {
              const near = Object.keys(properties);
              error(`${statement.url} records have no ${field.name}`, field.span, near.length > 0 ? `they have: ${near.join(", ")}` : "the backend's record has no fields");
              continue;
            }
            const type = kadamType(api, properties[field.name]);
            if (type !== null && !(SAME[field.type] ?? []).includes(type)) {
              error(`${field.name} is ${type === "boolean" ? "yes/no" : type} in ${file}, but the page reads it as ${field.type}`, field.span, `write: ${field.name} as ${type === "boolean" ? "yes/no" : type}`);
            }
          }
        }
        if (statement.type !== "event") continue;
        for (const effect of statement.effects) {
          if (effect.type !== "send") continue;
          const ops = operations(api, effect.url);
          if (ops === null) {
            error(`${file} has no ${effect.url}`, effect.urlSpan, `the backend's paths: ${Object.keys(api.paths).slice(0, 8).join(", ")}`);
            continue;
          }
          const operation = ops[effect.method.toLowerCase()];
          if (operation === undefined) {
            error(`${file} has no ${effect.method} for ${effect.url}`, effect.urlSpan, `it has: ${Object.keys(ops).map((m) => m.toUpperCase()).join(", ")}`);
            continue;
          }
          const body = json(api, operation.requestBody);
          if (body === null || effect.method === "DELETE") continue;
          const properties = (body.properties ?? {}) as Record<string, unknown>;
          for (const sent of effect.states) {
            if (properties[sent.name] === undefined) {
              error(`${effect.method} ${effect.url} takes no ${sent.name}`, sent.span, `it takes: ${Object.keys(properties).join(", ") || "nothing"}`);
              continue;
            }
            const want = kadamType(api, properties[sent.name]);
            const have = states.get(sent.name);
            if (want !== null && have !== undefined && !(SAME[have] ?? []).includes(want)) {
              error(`${sent.name} is ${want} in ${file}, but the page remembers it as ${have}`, sent.span, `remember ${sent.name} as ${want === "boolean" ? "a boolean" : want === "number" ? "a number" : want}`);
            }
          }
          for (const required of ((body.required as string[] | undefined) ?? [])) {
            if (!effect.states.some((sent) => sent.name === required)) {
              error(`${effect.method} ${effect.url} needs ${required}, and the page does not send it`, effect.span, `send it too: send ${[...effect.states.map((s) => s.name), required].join(", ")} to "${effect.url}"`);
            }
          }
        }
      }
      visit(element.children);
    }
  };
  visit(elements);
}
