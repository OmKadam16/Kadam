import type {
  BuiltinKindName,
  Effect,
  ElementNode,
  ElementReference,
  ExternalDeclaration,
  StateLiteral,
  StateReference,
  StateType,
  StatementNode,
} from "../ast/nodes.js";
import type { DiagnosticBag } from "../diagnostics/diagnostic.js";

/**
 * kadam 0.3 (F4 step 2, D-36): resolve every element and state name used by
 * events and bindings on a page, and check their types. Every mistake is a
 * compile error, so the generated runtime never meets an unknown name.
 */

export interface DeclaredState {
  readonly owner: ElementNode;
  readonly name: string;
  readonly type: StateType;
  readonly initial: StateLiteral;
}

export interface PageRuntimeIndex {
  /** Elements by name; a name used twice on the page maps to null. */
  readonly elements: ReadonlyMap<string, ElementNode | null>;
  readonly states: readonly DeclaredState[];
  readonly parents: ReadonlyMap<ElementNode, ElementNode | null>;
}

function kindOf(element: ElementNode): BuiltinKindName | null {
  return element.kind?.reference.type === "builtin-kind" ? element.kind.reference.name : null;
}

export function inner(statement: StatementNode): StatementNode {
  return statement.type === "responsive" || statement.type === "scoped" ? statement.statement : statement;
}

export function indexPage(elements: readonly ElementNode[]): PageRuntimeIndex {
  const byName = new Map<string, ElementNode | null>();
  const states: DeclaredState[] = [];
  const parents = new Map<ElementNode, ElementNode | null>();
  const visit = (list: readonly ElementNode[], parent: ElementNode | null): void => {
    for (const element of list) {
      parents.set(element, parent);
      byName.set(element.name, byName.has(element.name) ? null : element);
      for (const statement of element.statements) {
        if (statement.type === "remember") {
          states.push({ owner: element, name: statement.name, type: statement.valueType, initial: statement.initial });
        }
      }
      visit(element.children, element);
    }
  };
  visit(elements, null);
  return { elements: byName, states, parents };
}

/** True when any element on the page needs the runtime. */
export function usesRuntime(elements: readonly ElementNode[]): boolean {
  const visit = (list: readonly ElementNode[]): boolean =>
    list.some(
      (element) =>
        kindOf(element) === "dialog" || kindOf(element) === "tab group" ||
        element.statements.some((statement) => {
          if (statement.type === "scoped" && statement.scope.kind === "state") return true;
          const type = inner(statement).type;
          return type === "event" || type === "timer" || type === "remember" || type === "field-binding" || type === "list-state" || type === "text-binding" || type === "visibility-binding" || type === "starts-hidden" || type === "data-load" || type === "form-state" || type === "background-play" || type === "lightbox" || type === "embed" || type === "cursor-effect" ||
            (statement.type === "button-effect" && (statement.effect === "magnetic" || statement.effect === "ripple")) ||
            (statement.type === "text-effect" && statement.effect === "scramble");
        }) ||
        visit(element.children),
    );
  return visit(elements);
}

export type ResolvedState = DeclaredState | string;

/** Find the state a reference names, or a message saying why not. */
export function resolveState(reference: StateReference, from: ElementNode, index: PageRuntimeIndex): ResolvedState {
  if (reference.owner !== null) {
    const owner = index.elements.get(reference.owner);
    if (owner === undefined) return `no element named ${JSON.stringify(reference.owner)} on this page`;
    if (owner === null) return `${reference.owner} appears more than once on this page; give it a unique name`;
    const state = index.states.find((candidate) => candidate.owner === owner && candidate.name === reference.name);
    return state ?? `${reference.owner} has no state named ${reference.name}; add it remembers ${reference.name}, ...`;
  }
  // The element itself, then its nearest ancestor that remembers the name.
  for (let owner: ElementNode | null = from; owner !== null; owner = index.parents.get(owner) ?? null) {
    const own = index.states.find((candidate) => candidate.owner === owner && candidate.name === reference.name);
    if (own !== undefined) return own;
  }
  const matches = index.states.filter((candidate) => candidate.name === reference.name);
  if (matches.length === 1) return matches[0]!;
  if (matches.length === 0) return `no element on this page remembers ${reference.name}`;
  return `${reference.name} is remembered by ${matches.map((m) => m.owner.name).join(" and ")}; write ${reference.name} of <element>`;
}

/** The element a reference names (`it` is the element itself). */
export function resolveElement(reference: ElementReference, from: ElementNode, index: PageRuntimeIndex): ElementNode | string {
  if (reference.name === null) return from;
  const element = index.elements.get(reference.name);
  if (element === undefined) return `no element named ${JSON.stringify(reference.name)} on this page`;
  if (element === null) {
    // D-58: a name used in each copy of a component means the one in the same copy: the nearest around `from`.
    for (let around: ElementNode | null = from; around !== null; around = index.parents.get(around) ?? null) {
      const found: ElementNode[] = [];
      const look = (list: readonly ElementNode[]): void => {
        for (const child of list) {
          if (child.name === reference.name) found.push(child);
          look(child.children);
        }
      };
      look([around]);
      if (found.length === 1) return found[0]!;
      if (found.length > 1) break;
    }
    return `${reference.name} appears more than once on this page; give it a unique name`;
  }
  return element;
}

export function checkRuntime(
  elements: readonly ElementNode[],
  diagnostics: DiagnosticBag,
  externals: readonly ExternalDeclaration[] = [],
): void {
  const index = indexPage(elements);
  const visibilityTargets = new Map<ElementNode, true>();
  /** D-56: buttons with a send effect. */
  const sends = new Set<ElementNode>();
  const bound = new Set<ElementNode>();
  const loaders = checkLoaders(elements, index, diagnostics);
  // F5 step 7: each state kept in the address has its own query name.
  const addressed = new Map<string, DeclaredState>();
  for (const declared of index.states) {
    const statement = declared.owner.statements.find((s) => s.type === "remember" && s.name === declared.name);
    if (statement?.type !== "remember" || statement.inAddress !== true) continue;
    const previous = addressed.get(declared.name);
    if (previous !== undefined) {
      diagnostics.error("KDM3044", `two states named ${declared.name} are kept in the address`, statement.nameSpan, "give each state kept in the address its own name");
    }
    addressed.set(declared.name, declared);
  }

  const state = (reference: StateReference, from: ElementNode, expected: StateType | null, what: string): DeclaredState | null => {
    const resolved = resolveState(reference, from, index);
    if (typeof resolved === "string") {
      // Say where a value of that name lives, so the fix is one word.
      const owners = [...new Set(index.states.filter((declared) => declared.name === reference.name).map((declared) => declared.owner.name))];
      diagnostics.error("KDM3012", resolved, reference.span, owners.length > 0
        ? `${reference.name} is remembered by ${owners.join(", ")}: write ${reference.name} of ${owners[0]} (or just ${reference.name} inside it)`
        : `remember it first, on the box that holds what uses it: It remembers ${reference.name}, ${expected === "number" ? "a number that starts as 0" : expected === "boolean" ? "a boolean that starts as false" : 'a text that starts as ""'}.`);
      return null;
    }
    if (expected !== null && resolved.type !== expected) {
      diagnostics.error("KDM3005", `${what} needs a ${expected} state, but ${resolved.name} is a ${resolved.type}`, reference.span,
        what.startsWith("value ") ? `the external declares this value as ${expected === "text" ? "text" : `a ${expected}`}`
          : expected === "boolean" ? "flip and true/false conditions need a boolean" : "add and subtract need a number");
      return null;
    }
    return resolved;
  };
  const literal = (resolved: DeclaredState | null, value: StateLiteral): void => {
    if (resolved !== null && value.kind !== resolved.type) {
      diagnostics.error("KDM3005", `${resolved.name} is a ${resolved.type}, not ${value.kind === "text" ? "text" : `a ${value.kind}`}`, value.span,
        `compare or set it with a ${resolved.type} value`);
    }
  };
  const target = (reference: ElementReference, from: ElementNode): ElementNode | null => {
    const resolved = resolveElement(reference, from, index);
    if (typeof resolved === "string") {
      const named = [...index.elements.entries()].filter(([, element]) => element !== null).map(([name]) => name);
      diagnostics.error("KDM3012", resolved, reference.span, named.length > 0 && named.length <= 12 ? `names on this page: ${named.join(", ")}` : "name an element on this page, in quotes (kadam outline lists them)");
      return null;
    }
    return resolved;
  };

  const effect = (value: Effect, from: ElementNode): void => {
    switch (value.type) {
      case "visibility": {
        const element = target(value.target, from);
        if (element === null) return;
        visibilityTargets.set(element, true);
        if (element.statements.some((s) => s.type === "visibility")) {
          diagnostics.error("KDM3005", `${element.name} is always hidden (it is hidden), so ${value.mode} cannot change it`, value.target.span,
            `write it starts hidden in ${element.name} instead`);
        }
        return;
      }
      case "open-dialog": {
        const element = target(value.target, from);
        if (element !== null && kindOf(element) !== "dialog") {
          diagnostics.error("KDM3012", `${element.name} is not a dialog`, value.target.span, "open dialog names an element that is a dialog");
        }
        return;
      }
      case "close-dialog": {
        let ancestor = index.parents.get(from) ?? null;
        let inside = kindOf(from) === "dialog";
        while (!inside && ancestor !== null) {
          inside = kindOf(ancestor) === "dialog";
          ancestor = index.parents.get(ancestor) ?? null;
        }
        if (!inside) diagnostics.error("KDM3012", "close the dialog is only used inside a dialog", value.span, "put the button inside the dialog it closes");
        return;
      }
      case "focus":
        target(value.target, from);
        return;
      case "set-state":
        literal(state(value.state, from, null, "set"), value.value);
        return;
      case "flip-state":
        state(value.state, from, "boolean", "flip");
        return;
      case "add-state":
        state(value.state, from, "number", value.amount >= 0 ? "add" : "subtract");
        return;
      case "message":
        return;
      case "scroll":
        target(value.target, from);
        return;
      case "list-add":
      case "list-clear": {
        const owner = loaders.get(value.source);
        const listed = owner?.statements.find((s) => s.type === "list-state");
        if (listed?.type !== "list-state") {
          diagnostics.error("KDM3012", `nothing on this page remembers a list called ${value.source}`, value.type === "list-add" ? value.sourceSpan : value.span, "remember one first: it remembers todos, a list where each todo has a title as text");
          return;
        }
        if (value.type === "list-clear") return;
        const field = target(value.field, from);
        if (field !== null && !["text field", "text area", "dropdown"].includes(kindOf(field) ?? "")) {
          diagnostics.error("KDM3005", `${field.name} is not a field, so it has no words to add`, value.field.span, "name the text field people type into");
        }
        const texts = listed.shape.fields.filter((f) => f.type === "text" || f.type === "url");
        if (value.as === null && texts.length !== 1) {
          diagnostics.error("KDM3005", `each ${listed.shape.item} has ${texts.length === 0 ? "no text field" : "more than one text field"}, so say which one gets the words`, value.span,
            texts.length === 0 ? `give each ${listed.shape.item} a text field` : `end with: as the ${texts[0]!.name}`);
        } else if (value.as !== null && !texts.some((f) => f.name === value.as)) {
          diagnostics.error("KDM3005", `each ${listed.shape.item} has no text field ${value.as}`, value.span, `its text fields: ${texts.map((f) => f.name).join(", ") || "none"}`);
        }
        return;
      }
      case "item-set": {
        // D-58: inside the list that shows each <item>, a field its records have, with a value of its type.
        let ancestor: ElementNode | null = from;
        while (ancestor !== null && !(ancestor.runtimeList !== undefined && ancestor.runtimeList.item === value.item)) ancestor = index.parents.get(ancestor) ?? null;
        const owner = ancestor === null ? undefined : loaders.get(ancestor.runtimeList!.source);
        if (ancestor === null || owner === undefined) {
          diagnostics.error("KDM3005", `this ${value.item} means the row it is in, so it goes inside the list that shows each ${value.item}`, value.span, `put the button under: For each ${value.item} in ...`);
          return;
        }
        const listed = owner.statements.find((s) => s.type === "list-state");
        const shape = listed?.type === "list-state" ? listed.shape : owner.statements.find((s) => s.type === "data-shape");
        const field = shape?.type === "data-shape" ? shape.fields.find((f) => f.name === value.field) : undefined;
        if (field === undefined) {
          diagnostics.error("KDM3005", `each ${value.item} has no ${value.field}`, value.span, shape?.type === "data-shape" ? `it has: ${shape.fields.map((f) => f.name).join(", ")}` : "say what each record has");
          return;
        }
        const want = field.type === "yes/no" ? "boolean" : field.type === "number" ? "number" : "text";
        if (value.value === "flip" ? want !== "boolean" : value.value.kind !== want) {
          diagnostics.error("KDM3005", value.value === "flip" ? `flip changes a yes/no field, and ${value.field} is ${field.type}` : `${value.field} is ${field.type}, so it cannot be set to ${value.value.kind === "text" ? "text" : `a ${value.value.kind}`}`, value.span,
            value.value === "flip" ? `give each ${value.item} a yes/no field, such as: a done as yes/no` : `set it to ${want === "boolean" ? "true or false" : want === "number" ? "a number" : "quoted text"}`);
        }
        return;
      }
      case "list-remove": {
        let ancestor: ElementNode | null = from;
        while (ancestor !== null && !(ancestor.runtimeList !== undefined && ancestor.runtimeList.item === value.item)) ancestor = index.parents.get(ancestor) ?? null;
        const owner = ancestor === null ? undefined : loaders.get(ancestor.runtimeList!.source);
        if (ancestor === null || owner?.statements.some((s) => s.type === "list-state") !== true) {
          diagnostics.error("KDM3005", `remove this ${value.item} goes inside the list that shows each ${value.item} of a remembered list`, value.span, `put the button under: For each ${value.item} in ...`);
        }
        return;
      }
      case "send":
        for (const reference of value.states) state(reference, from, null, "send");
        sends.add(from);
        return;
      case "reload":
        if (!loaders.has(value.source)) {
          diagnostics.error("KDM3012", `nothing on this page loads "${value.source}"`, value.span, "reload names the data an element loads with it loads <name> from \"...\"");
        }
        return;
      case "tell":
        if (from.componentOrigin === undefined) {
          diagnostics.error("KDM3012", "tell the page is only used inside a component", value.span,
            "put it in a component file; a page can use show, set, or call instead");
        }
        return;
      case "call": {
        // F6 (D-42): the call matches the external's declared types.
        const external = externals.find((candidate) => candidate.name === value.name);
        if (external === undefined) {
          diagnostics.error("KDM3012", `no external named ${value.name} on this page`, value.nameSpan,
            `declare it in the page body: external ${value.name} from "${value.name}.js" takes text and returns nothing`);
          return;
        }
        if (value.args.length !== external.parameters.length) {
          const count = (n: number): string => (n === 0 ? "nothing" : n === 1 ? "1 value" : `${n} values`);
          diagnostics.error("KDM3005", `${value.name} takes ${count(external.parameters.length)}, but this call passes ${count(value.args.length)}`, value.span,
            external.parameters.length === 0 ? `write: call ${value.name}` : `pass ${external.parameters.map((p) => (p === "text" ? "text" : `a ${p}`)).join(" and ")}`);
          return;
        }
        value.args.forEach((arg, position) => {
          const expected = external.parameters[position]!;
          if (arg.kind === "literal") {
            if (arg.value.kind !== expected) {
              diagnostics.error("KDM3005", `value ${position + 1} of ${value.name} must be ${expected === "text" ? "text" : `a ${expected}`}`, arg.value.span,
                `the external declares: takes ${external.parameters.map((p) => (p === "text" ? "text" : `a ${p}`)).join(" and ")}`);
            }
          } else {
            state(arg.state, from, expected, `value ${position + 1} of ${value.name}`);
          }
        });
        return;
      }
    }
  };

  const visit = (list: readonly ElementNode[]): void => {
    for (const element of list) {
      for (const scoped of element.statements) {
        // kadam 0.3: a style that follows a state names a real state, with a value of its type.
        if (scoped.type === "scoped" && scoped.scope.kind === "state") {
          literal(state(scoped.scope.state, element, null, "a style that follows state"), scoped.scope.value);
        }
        const statement = inner(scoped);
        if (statement.type === "event" || statement.type === "timer") {
          for (const item of statement.effects) effect(item, element);
        } else if (statement.type === "field-binding") {
          // D-58: a checkbox keeps a boolean, a slider a number, the others text (a number field may keep a number).
          const kind = kindOf(element);
          const want = kind === "checkbox" ? "boolean" : kind === "slider" ? "number" : null;
          const kept = state(statement.state, element, want, kind === "checkbox" || kind === "slider" ? "its value goes into" : "its words go into");
          if (kept !== null && want === null && kept.type === "boolean") {
            diagnostics.error("KDM3005", `a ${kind} keeps words or a number, but ${kept.name} is a boolean`, statement.state.span, "use a checkbox for true or false");
          }
        } else if (statement.type === "text-binding") {
          if (statement.template === undefined) state(statement.state, element, null, "the text shows");
          else {
            for (const part of statement.template) {
              if (typeof part === "string") continue;
              if (!("kind" in part)) {
                state(part, element, null, "the text shows");
                continue;
              }
              // D-58: worked-out values name real lists, number fields and number states.
              if (part.kind === "count" || part.kind === "sum") {
                const owner = loaders.get(part.source);
                if (owner === undefined) {
                  diagnostics.error("KDM3012", `nothing on this page remembers or loads a list called ${part.source}`, part.span, "name a list the page loads (It loads ... from) or remembers (It remembers ..., a list where ...)");
                  continue;
                }
                if (part.kind === "sum") {
                  const listed = owner.statements.find((s) => s.type === "list-state");
                  const shape = listed?.type === "list-state" ? listed.shape : owner.statements.find((s) => s.type === "data-shape");
                  const field = shape?.type === "data-shape" ? shape.fields.find((f) => f.name === part.field) : undefined;
                  if (field === undefined || field.type !== "number") {
                    diagnostics.error("KDM3005", `each record of ${part.source} has no number called ${part.field}`, part.span, shape?.type === "data-shape" ? `its number fields: ${shape.fields.filter((f) => f.type === "number").map((f) => f.name).join(", ") || "none"}` : "say what each record has");
                  }
                }
                continue;
              }
              for (const side of [part.left, part.right]) if (typeof side !== "number") state(side, element, "number", `${part.op}`);
            }
          }
        } else if (statement.type === "visibility-binding") {
          literal(state(statement.state, element, null, "it is hidden unless"), statement.value);
          bound.add(element);
        }
      }
      visit(element.children);
    }
  };
  visit(elements);

  // D-56: a button's sent and failed states belong to a send, and name things on the page.
  const buttons = (list: readonly ElementNode[]): void => {
    for (const element of list) {
      if (kindOf(element) === "button") {
        const states = element.statements.filter((s) => s.type === "form-state");
        if (states.length > 0 && !sends.has(element)) {
          diagnostics.error("KDM3005", `${element.name} has a sent state but sends nothing`, states[0]!.span, 'add: when clicked, send count to "/api/orders"');
        }
        for (const s of states) {
          if (s.type !== "form-state") continue;
          const shown = index.elements.get(s.target);
          if (shown === undefined || shown === null) {
            diagnostics.error("KDM3012", `nothing on this page is called ${JSON.stringify(s.target)}`, s.targetSpan, "name a note on this page that says it was sent (or that it failed)");
          }
        }
      }
      buttons(element.children);
    }
  };
  buttons(elements);

  for (const element of visibilityTargets.keys()) {
    if (bound.has(element)) {
      diagnostics.error("KDM3005", `${element.name} is shown by a state condition and also by show/hide/flip`, element.nameSpan,
        "control it one way: either it is hidden unless ..., or show/hide/flip with it starts hidden");
    }
  }
}

const STATE_WORDS = { loading: "while loading", empty: "when there are none", error: "when loading fails" } as const;

/**
 * kadam 0.3 (D-41): every element that loads data declares its shape and all
 * three states, each state names an element inside it, and a list shows it.
 * Returns the loaders by name.
 */
function checkLoaders(elements: readonly ElementNode[], index: PageRuntimeIndex, diagnostics: DiagnosticBag): Map<string, ElementNode> {
  const loaders = new Map<string, ElementNode>();
  const lists = new Map<string, ElementNode[]>();
  const descendants = (element: ElementNode): Set<ElementNode> => {
    const found = new Set<ElementNode>();
    const walk = (list: readonly ElementNode[]): void => {
      for (const child of list) {
        found.add(child);
        walk(child.children);
      }
    };
    walk(element.children);
    return found;
  };
  const visit = (list: readonly ElementNode[]): void => {
    for (const element of list) {
      if (element.runtimeList !== undefined) {
        const entry = lists.get(element.runtimeList.source) ?? [];
        entry.push(element);
        lists.set(element.runtimeList.source, entry);
      }
      const load = element.statements.find((s) => s.type === "data-load");
      const shape = element.statements.find((s) => s.type === "data-shape");
      const states = element.statements.filter((s): s is Extract<StatementNode, { type: "data-state" }> => s.type === "data-state");
      // D-56: a remembered list: shown by a list, with an optional empty note and nothing to load.
      const remembered = element.statements.find((s) => s.type === "list-state");
      if (remembered?.type === "list-state" && load === undefined) {
        if (loaders.has(remembered.name)) diagnostics.error("KDM3045", `two elements remember or load "${remembered.name}"`, remembered.nameSpan, "give each list its own name");
        loaders.set(remembered.name, element);
        for (const state of states) {
          if (state.state !== "empty") diagnostics.error("KDM3045", "a remembered list does not load, so it has no loading or error note", state.span, "keep only: when there are none, it shows <note>");
          const note = index.elements.get(state.target);
          if (note !== undefined && note !== null) hiddenInside(note, state.target, diagnostics);
        }
        visit(element.children);
        continue;
      }
      if (load === undefined) {
        const stray = shape ?? states[0];
        if (stray !== undefined) {
          diagnostics.error("KDM3045", "this line describes loaded data, but this element does not load any", stray.span, 'add it loads <name> from "..." to the same element');
        }
        visit(element.children);
        continue;
      }
      if (load.type !== "data-load") continue;
      // D-58: `{query}` in the address is a remembered value; the data loads again when it changes.
      // ({:id} is the page's own address, on a page for one record.)
      for (const match of load.url.matchAll(/\{([a-z][A-Za-z0-9]*)(?: of ([a-z][A-Za-z0-9]*))?\}/g)) {
        const resolved = resolveState({ name: match[1]!, owner: match[2] ?? null, span: load.urlSpan }, element, index);
        if (typeof resolved === "string") diagnostics.error("KDM3012", `{${match[1]}} in the address: ${resolved}`, load.urlSpan, `remember it first: It remembers ${match[1]}, a text that starts as "".`);
      }
      if (loaders.has(load.name)) {
        diagnostics.error("KDM3045", `two elements load "${load.name}"`, load.nameSpan, "give each loaded data its own name");
      }
      loaders.set(load.name, element);
      if (shape === undefined) {
        diagnostics.error("KDM3045", `${element.name} loads ${load.name} but does not say what each record has`, load.span, "add: each <record> has a <field> as text, ...");
      }
      const inside = descendants(element);
      const used = new Map<ElementNode, string>();
      for (const want of ["loading", "empty", "error"] as const) {
        const state = states.find((s) => s.state === want);
        if (state === undefined) {
          diagnostics.error("KDM3045", `${element.name} loads ${load.name} but has no ${STATE_WORDS[want]} state`, load.span, `add: ${STATE_WORDS[want]}, it shows <element name>`);
          continue;
        }
        const target = index.elements.get(state.target);
        // D-56: the note can be anywhere on the page.
        void inside;
        if (target === undefined || target === null) {
          diagnostics.error("KDM3012", `${STATE_WORDS[want]} names "${state.target}", and nothing on this page is called that`, state.targetSpan, "name a note on this page, or make one: a header such as Empty note: with Text says \"...\" under it");
          continue;
        }
        if (used.has(target)) {
          diagnostics.error("KDM3045", `${state.target} is already the ${used.get(target)} state`, state.targetSpan, "use a different element for each state");
          continue;
        }
        used.set(target, want);
        if (target.statements.some((s) => { const t = inner(s).type; return t === "visibility" || t === "visibility-binding" || t === "starts-hidden"; })) {
          diagnostics.error("KDM3005", `${state.target} is shown and hidden by the data, so it cannot also be hidden by another statement`, state.targetSpan, `remove the hidden statement from ${state.target}`);
        }
        hiddenInside(target, state.target, diagnostics);
      }
      visit(element.children);
    }
  };
  visit(elements);
  // F5 step 7: state filters and paging follow states of the right type.
  const FIELD_STATE: Readonly<Record<string, StateType>> = { text: "text", url: "text", number: "number", "yes/no": "boolean" };
  for (const [name, listElements] of lists) {
    const loader = loaders.get(name);
    const listed = loader?.statements.find((s) => s.type === "list-state");
    const shape = listed?.type === "list-state" ? listed.shape : loader?.statements.find((s) => s.type === "data-shape");
    if (shape === undefined || shape.type !== "data-shape") continue;
    for (const list of listElements) {
      const runtime = list.runtimeList!;
      for (const filter of runtime.filters) {
        if (filter.state === undefined) continue;
        const resolved = resolveState(filter.state, list, index);
        if (typeof resolved === "string") {
          diagnostics.error("KDM3012", resolved, filter.state.span, "state is declared with it remembers <name>, a boolean|number|text that starts as <value>");
          continue;
        }
        if (filter.unless !== undefined && typeof filter.unless.value !== (resolved.type === "boolean" ? "boolean" : resolved.type === "number" ? "number" : "string")) {
          diagnostics.error("KDM3005", `${resolved.name} is a ${resolved.type}, so unless it is ... needs a ${resolved.type} value`, filter.unless.span, `use a ${resolved.type} value`);
        }
        const fieldType = shape.fields.find((field) => field.name === filter.field.name)?.type;
        if (fieldType !== undefined && FIELD_STATE[fieldType] !== resolved.type) {
          diagnostics.error("KDM3005", `the field ${filter.field.name} is ${fieldType === "yes/no" ? "true or false" : fieldType}, but ${resolved.name} is a ${resolved.type}`, filter.state.span, "compare a field with a state of the same type");
        }
      }
      if (runtime.paging !== null) {
        const resolved = resolveState(runtime.paging.state, list, index);
        if (typeof resolved === "string") {
          diagnostics.error("KDM3012", resolved, runtime.paging.state.span, "page through with a number state: it remembers page, a number that starts as 1");
        } else if (resolved.type !== "number") {
          diagnostics.error("KDM3005", `paging needs a number state, but ${resolved.name} is a ${resolved.type}`, runtime.paging.state.span, "use a number state that starts as 1");
        }
      }
    }
  }
  for (const [name, element] of loaders) {
    if (!lists.has(name)) {
      const load = element.statements.find((s) => s.type === "data-load" || s.type === "list-state")!;
      diagnostics.error("KDM3045", `${name} is loaded but no list shows it`, load.span, `add a component inside ${element.name}: a ProductCard for each <record> in ${name}`);
    }
  }
  return loaders;
}

/**
 * D-56: a note the data shows (`when there are none, it shows emptyNote`) needs
 * nothing hidden inside it: `It starts hidden.` written after its text hides
 * the text, so the note would show empty.
 */
function hiddenInside(note: ElementNode, name: string, diagnostics: DiagnosticBag): void {
  const walk = (list: readonly ElementNode[]): void => {
    for (const child of list) {
      const hidden = child.statements.find((s) => inner(s).type === "starts-hidden");
      if (hidden !== undefined) {
        diagnostics.error("KDM3005", `${child.name} inside ${name} starts hidden, so ${name} would show nothing`, hidden.span,
          `remove It starts hidden: the list shows and hides ${name} by itself`);
      }
      walk(child.children);
    }
  };
  walk(note.children);
}
