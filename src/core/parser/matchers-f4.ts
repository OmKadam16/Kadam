import { matchDataShape } from "./matchers-f5.js";
import type { WorkedOut } from "../ast/nodes.js";
import type { CallArgument, ClickStatement, Effect, ElementReference, F4Statement, StateLiteral, StateReference, StateType } from "../ast/nodes.js";
import type { Token } from "../lexer/token.js";
import type { StatementMatchBody } from "./statement-types.js";
import { isAnyWord, isKeyword, isString, spanFromTokens } from "./values.js";

/**
 * kadam 0.3 (F4 step 1): interactions plain HTML can do without JavaScript.
 * Every template that uses these matchers declares `since: "0.3"`.
 */

type Body = StatementMatchBody | null;

function fail(message: string, tokens: readonly Token[], hint: string): StatementMatchBody {
  return { statement: null, diagnostics: [{ code: "KDM3005", message, span: spanFromTokens(tokens), hint }] };
}

function ok(statement: F4Statement | ClickStatement): StatementMatchBody {
  return { statement, diagnostics: [] };
}

/** The click actions added in 0.3. `matchClick` (0.1) steps aside for them. */
export function isF4ClickAction(rest: readonly Token[]): boolean {
  if (isKeyword(rest[0], "go") && isKeyword(rest[1], "to") && isString(rest[2])) return true;
  const verb = rest[0]?.text.toLowerCase();
  // `call "+1 555 0100"` is a phone link; `call trackEvent` is an F6 effect.
  if (verb === "call") return isString(rest[1]);
  // `send an email to "..."` is an email link; D-56 `send count to "/api/orders"` is an effect.
  if (verb === "send") return isAnyWord(rest[1], "an") && isAnyWord(rest[2], "email");
  return verb === "download";
}

const EMAIL = /^[^\s@"<>]+@[^\s@"<>]+\.[^\s@"<>]+$/;
const PHONE = /^\+?[0-9][0-9 ().-]{2,30}$/;
const NAME = /^[a-z][A-Za-z0-9]{0,63}$/;

/**
 * when clicked, go to "features"            (an element on this page)
 * when clicked, send an email to "hi@acme.com"
 * when clicked, call "+1 555 0100"
 * when clicked, download "assets/guide.pdf"
 */
export function matchF4Click(tokens: readonly Token[]): Body {
  if (!isKeyword(tokens[0], "when") || !isKeyword(tokens[1], "clicked") || tokens[2]?.kind !== "comma") return null;
  const rest = tokens.slice(3);
  if (!isF4ClickAction(rest)) return null;
  const span = spanFromTokens(tokens);
  const verb = rest[0]!.text.toLowerCase();

  if (verb === "go") {
    const target = rest[2] as Token & { value: string };
    // D-58: go to "/products/7": a path on this site.
    if (rest.length === 3 && /^\/(?!\/)[^\s"<>]*$/.test(target.value)) {
      return ok({ type: "click", action: { type: "path", path: target.value, valueSpan: target.span }, span });
    }
    if (rest.length !== 3 || !NAME.test(target.value)) {
      return fail("an in-page link names one element on this page", tokens, 'for example: when clicked, go to "features"');
    }
    return ok({ type: "click", action: { type: "anchor", elementName: target.value, elementSpan: target.span }, span });
  }
  if (verb === "send") {
    const address = rest[4];
    const hint = 'for example: when clicked, send an email to "hello@acme.com"';
    if (rest.length !== 5 || !isAnyWord(rest[1], "an") || !isAnyWord(rest[2], "email") || !isKeyword(rest[3], "to") || !isString(address)) {
      return fail('an email link is send an email to "address"', tokens, hint);
    }
    if (!EMAIL.test(address.value)) return fail("expected an email address such as hello@acme.com", [address], hint);
    return ok({ type: "click", action: { type: "email", address: address.value, valueSpan: address.span }, span });
  }
  const value = rest[1];
  if (verb === "call") {
    if (rest.length !== 2 || !isString(value) || !PHONE.test(value.value)) {
      return fail("a phone link is call \"number\"", tokens, 'for example: when clicked, call "+1 555 0100"');
    }
    return ok({ type: "click", action: { type: "phone", number: value.value, valueSpan: value.span }, span });
  }
  if (rest.length !== 2 || !isString(value) || value.value.trim() === "") {
    return fail("a download link is download \"path\"", tokens, 'for example: when clicked, download "assets/guide.pdf"');
  }
  return ok({ type: "click", action: { type: "download", path: value.value, valueSpan: value.span }, span });
}

function stringSentence(
  tokens: readonly Token[],
  words: readonly string[],
  type: "summary" | "field-error",
  example: string,
): Body {
  if (!words.every((word, index) => isAnyWord(tokens[index], word))) return null;
  const value = tokens[words.length];
  if (tokens.length !== words.length + 1 || !isString(value) || value.value.trim() === "") {
    return fail(`${words.join(" ")} requires one quoted, non-empty string`, tokens, `for example: ${example}`);
  }
  return ok({ type, value: value.value, valueSpan: value.span, span: spanFromTokens(tokens) });
}

// the title says "What is Kadam?"   (an expandable section's summary)
export const matchSummary = (tokens: readonly Token[]): Body =>
  stringSentence(tokens, ["the", "title", "says"], "summary", 'the title says "What is Kadam?"');

// the error says "Enter a valid email address"
export const matchFieldError = (tokens: readonly Token[]): Body =>
  stringSentence(tokens, ["the", "error", "says"], "field-error", 'the error says "Enter a valid email address"');

// it starts open
export function matchStartsOpen(tokens: readonly Token[]): Body {
  if (!isKeyword(tokens[0], "it") || !isAnyWord(tokens[1], "starts") || isAnyWord(tokens[2], "hidden")) return null;
  // D-52: `it starts at 50` is a slider's starting value.
  if (tokens[2]?.text.toLowerCase() === "at") return null;
  // D-55: `it starts on "yearly"` is the tab a tab group shows first.
  if (tokens[2]?.text.toLowerCase() === "on") return null;
  if (tokens.length !== 3 || !isAnyWord(tokens[2], "open")) return fail("write: it starts open", tokens, "an expandable section starts closed unless it starts open");
  return ok({ type: "starts-open", span: spanFromTokens(tokens) });
}

// ---------------------------------------------------------------------------
// Step 2 (D-36): state, events, effects, and bindings.


const STATE_NAME = /^[a-z][A-Za-z0-9]{0,63}$/;
const ELEMENT_NAME = /^[a-z][A-Za-z0-9]{0,63}$/;

function isWordToken(token: Token | undefined): boolean {
  return token !== undefined && (token.kind === "identifier" || token.kind === "word" || token.kind === "keyword");
}

/** true | false | a number | "text" */
export function readStateLiteral(tokens: readonly Token[]): StateLiteral | null {
  if (tokens.length === 1) {
    const token = tokens[0]!;
    const word = token.text.toLowerCase();
    if (word === "true" || word === "false") return { kind: "boolean", value: word === "true", span: token.span };
    if (token.kind === "number" && typeof token.value === "number") return { kind: "number", value: token.value, span: token.span };
    if (token.kind === "length" && token.value === 0 && token.text === "0") return { kind: "number", value: 0, span: token.span };
    if (isString(token)) return { kind: "text", value: token.value, span: token.span };
  }
  return null;
}

/** `count` or `count of cart1`. */
export function readStateReference(tokens: readonly Token[]): StateReference | null {
  const name = tokens[0];
  if (name === undefined || !isWordToken(name) || !STATE_NAME.test(name.text)) return null;
  if (tokens.length === 1) return { name: name.text, owner: null, span: name.span };
  if (tokens.length === 3 && isAnyWord(tokens[1], "of") && isWordToken(tokens[2]) && ELEMENT_NAME.test(tokens[2]!.text)) {
    return { name: name.text, owner: tokens[2]!.text, span: spanFromTokens(tokens) };
  }
  return null;
}

/** A quoted element name, or `it`. */
function readTarget(tokens: readonly Token[]): ElementReference | null {
  if (tokens.length !== 1) return null;
  const token = tokens[0]!;
  if (isKeyword(token, "it")) return { name: null, span: token.span };
  if (isString(token) && ELEMENT_NAME.test(token.value)) return { name: token.value, span: token.span };
  return null;
}

/** Split `a and b and c` at top-level `and` words. */
function splitAnd(tokens: readonly Token[]): Token[][] {
  const parts: Token[][] = [[]];
  for (const token of tokens) {
    if (isKeyword(token, "and")) parts.push([]);
    else parts.at(-1)!.push(token);
  }
  return parts;
}

const EFFECT_VERBS: ReadonlySet<string> = new Set(["show", "hide", "flip", "open", "close", "focus", "set", "add", "subtract", "reload", "call", "tell", "send", "put", "patch", "delete", "remove", "clear", "scroll"]);

/** The click effects added in step 2. `matchClick` (0.1) steps aside for them. */
export function isEffectList(rest: readonly Token[]): boolean {
  const verb = rest[0]?.text.toLowerCase() ?? "";
  if (verb === "open") return isAnyWord(rest[1], "dialog");
  // `call "+1 555 0100"` is a phone link; `call trackEvent` runs an external (F6).
  if (verb === "call") return rest[1] !== undefined && rest[1].kind !== "string";
  if (verb === "send") return !(isAnyWord(rest[1], "an") && isAnyWord(rest[2], "email"));
  return EFFECT_VERBS.has(verb) || (isKeyword(rest[0], "it") && isKeyword(rest[1], "is"));
}

const EFFECT_HINT =
  'use show "name", hide "name", flip "name", open dialog "name", close the dialog, focus "name", set count of cart1 to 0, flip isOpen of menu1, add 1 to count of cart1, reload products, send count to "/api/orders", call trackEvent with "hero", or it is hidden';

function readEffect(tokens: readonly Token[]): Effect | string {
  const verb = tokens[0]?.text.toLowerCase() ?? "";
  const rest = tokens.slice(1);
  if (isKeyword(tokens[0], "it") && isKeyword(tokens[1], "is") && tokens.length === 3) {
    const word = tokens[2]!.text.toLowerCase();
    if (word === "hidden" || word === "shown") {
      return { type: "visibility", mode: word === "hidden" ? "hide" : "show", target: { name: null, span: tokens[0]!.span } };
    }
  }
  // D-56: add the words of "newTodo" to todos [as the title]
  if (verb === "add" && isKeyword(tokens[1], "the") && isAnyWord(tokens[2], "words") && isAnyWord(tokens[3], "of")) {
    const usage = 'write: add the words of "newTodo" to todos, or ... to todos as the title';
    const field = tokens[4];
    const source = tokens[6];
    if (!isString(field) || !ELEMENT_NAME.test(field.value) || !isKeyword(tokens[5], "to") || source === undefined || !isWordToken(source) || !STATE_NAME.test(source.text)) return usage;
    let as: string | null = null;
    if (tokens.length === 10 && isAnyWord(tokens[7], "as") && isKeyword(tokens[8], "the") && isWordToken(tokens[9]) && STATE_NAME.test(tokens[9]!.text)) as = tokens[9]!.text;
    else if (tokens.length !== 7) return usage;
    return { type: "list-add", source: source.text, sourceSpan: source.span, field: { name: field.value, span: field.span }, as, span: spanFromTokens(tokens) };
  }
  // D-56: remove this todo | clear todos
  if (verb === "remove") {
    const item = tokens[2];
    if (tokens.length === 3 && isAnyWord(tokens[1], "this") && item !== undefined && isWordToken(item) && STATE_NAME.test(item.text)) return { type: "list-remove", item: item.text, span: spanFromTokens(tokens) };
    return "write: remove this todo (inside the list that shows todos)";
  }
  if (verb === "clear") {
    const source = tokens[1];
    if (tokens.length === 2 && source !== undefined && isWordToken(source) && STATE_NAME.test(source.text)) return { type: "list-clear", source: source.text, span: spanFromTokens(tokens) };
    return "write: clear todos";
  }
  // D-58: scroll "photos1" forward | back
  if (verb === "scroll") {
    const target = tokens.length === 3 ? readTarget([tokens[1]!]) : null;
    const way = tokens[2]?.text.toLowerCase();
    if (target === null || target.name === null || (way !== "forward" && way !== "back")) return 'write: scroll "photos1" forward, or scroll "photos1" back';
    return { type: "scroll", target, forward: way === "forward", span: spanFromTokens(tokens) };
  }
  // D-56: show the message "Saved"
  if (verb === "show" && isKeyword(tokens[1], "the") && isAnyWord(tokens[2], "message")) {
    const words = tokens[3];
    if (tokens.length === 4 && isString(words) && words.value.trim() !== "" && words.value.length <= 160) return { type: "message", text: words.value, span: spanFromTokens(tokens) };
    return 'write: show the message "Saved" (at most 160 characters)';
  }
  if (verb === "show" || verb === "hide") {
    const target = readTarget(rest);
    if (target !== null) return { type: "visibility", mode: verb, target };
    return `${verb} names one element in quotes`;
  }
  // D-58: flip the done of this todo | set the done of this todo to true
  if ((verb === "flip" || verb === "set") && isKeyword(tokens[1], "the") && isAnyWord(tokens[3], "of") && isAnyWord(tokens[4], "this")) {
    const field = tokens[2];
    const item = tokens[5];
    if (field === undefined || item === undefined || !isWordToken(field) || !isWordToken(item) || !STATE_NAME.test(field.text) || !STATE_NAME.test(item.text)) {
      return verb === "flip" ? "write: flip the done of this todo" : 'write: set the title of this todo to "x"';
    }
    if (verb === "flip") {
      if (tokens.length !== 6) return "write: flip the done of this todo";
      return { type: "item-set", field: field.text, item: item.text, value: "flip", span: spanFromTokens(tokens) };
    }
    const value = isKeyword(tokens[6], "to") ? readStateLiteral(tokens.slice(7)) : null;
    if (value === null) return 'write: set the done of this todo to true, or set the title of this todo to "x"';
    return { type: "item-set", field: field.text, item: item.text, value, span: spanFromTokens(tokens) };
  }
  if (verb === "flip") {
    const target = readTarget(rest);
    if (target !== null) return { type: "visibility", mode: "flip", target };
    const state = readStateReference(rest);
    if (state !== null) return { type: "flip-state", state };
    return "flip names an element in quotes or a true-or-false state";
  }
  if (verb === "open" && isAnyWord(tokens[1], "dialog")) {
    const target = readTarget(tokens.slice(2));
    if (target !== null && target.name !== null) return { type: "open-dialog", target };
    return 'open dialog names one dialog in quotes';
  }
  if (verb === "close") {
    if (tokens.length === 3 && isKeyword(tokens[1], "the") && isAnyWord(tokens[2], "dialog")) {
      return { type: "close-dialog", span: spanFromTokens(tokens) };
    }
    return "write: close the dialog";
  }
  // D-56: send count, items to "/api/orders" | put ... to "..." | patch ... | delete "/api/orders/1" | send to "/api/ping"
  if (verb === "send" || verb === "put" || verb === "patch" || verb === "delete") {
    const method = verb === "send" ? "POST" : verb === "put" ? "PUT" : verb === "patch" ? "PATCH" : "DELETE";
    const url = tokens.at(-1);
    const toAt = tokens.length - 2;
    const usage = verb === "delete" ? 'write: delete "/api/orders/1"' : `write: ${verb} count, items to "/api/orders" (the values to send, then the address in quotes)`;
    if (!isString(url)) return usage;
    if (verb === "delete") {
      if (tokens.length !== 2) return usage;
      return { type: "send", method, states: [], url: url.value, urlSpan: url.span, span: spanFromTokens(tokens) };
    }
    if (!isKeyword(tokens[toAt], "to")) return usage;
    const states: StateReference[] = [];
    let part: Token[] = [];
    const parts: Token[][] = [part];
    for (const token of tokens.slice(1, toAt)) {
      if (token.kind === "comma") parts.push((part = []));
      else part.push(token);
    }
    for (const words of parts) {
      if (words.length === 0 && parts.length === 1) break;
      const state = readStateReference(words);
      if (state === null) return `${usage}; each value is a remembered value, such as count or count of cart1`;
      states.push(state);
    }
    return { type: "send", method, states, url: url.value, urlSpan: url.span, span: spanFromTokens(tokens) };
  }
  if (verb === "reload") {
    const name = tokens[1];
    if (tokens.length === 2 && name !== undefined && isWordToken(name) && STATE_NAME.test(name.text)) {
      return { type: "reload", source: name.text, span: spanFromTokens(tokens) };
    }
    return "reload names the data an element loads, e.g. reload products";
  }
  if (verb === "tell") {
    // F6 (D-43): tell the page "select"
    const event = tokens[3];
    if (tokens.length === 4 && isKeyword(tokens[1], "the") && isAnyWord(tokens[2], "page") && isString(event) && /^[a-z][a-z0-9-]{0,63}$/.test(event.value)) {
      return { type: "tell", event: event.value, span: spanFromTokens(tokens) };
    }
    return 'write: tell the page "select", with a lowercase event name';
  }
  if (verb === "call") {
    // F6 (D-42): call trackEvent, or call trackEvent with "hero", count
    const name = tokens[1];
    if (name === undefined || !isWordToken(name) || !STATE_NAME.test(name.text)) return 'call names an external function, e.g. call trackEvent with "hero"';
    const args: CallArgument[] = [];
    if (tokens.length > 2) {
      if (!isAnyWord(tokens[2], "with") || tokens.length === 3) return "write call <name> with <value>, <value>";
      let part: Token[] = [];
      const parts: Token[][] = [part];
      for (const token of tokens.slice(3)) {
        if (token.kind === "comma") parts.push((part = []));
        else part.push(token);
      }
      for (const words of parts) {
        const literal = readStateLiteral(words);
        if (literal !== null) {
          args.push({ kind: "literal", value: literal });
          continue;
        }
        const state = readStateReference(words);
        if (state === null) return "each value is quoted text, a number, true, false, or a state";
        args.push({ kind: "state", state });
      }
    }
    return { type: "call", name: name.text, nameSpan: name.span, args, span: spanFromTokens(tokens) };
  }
  if (verb === "focus") {
    const target = readTarget(rest);
    if (target !== null && target.name !== null) return { type: "focus", target };
    return "focus names one element in quotes";
  }
  if (verb === "set") {
    const to = rest.findIndex((token) => isKeyword(token, "to"));
    const state = to === -1 ? null : readStateReference(rest.slice(0, to));
    const value = to === -1 ? null : readStateLiteral(rest.slice(to + 1));
    if (state !== null && value !== null) return { type: "set-state", state, value };
    return "set is set <state> [of <element>] to <value>";
  }
  if (verb === "add" || verb === "subtract") {
    const amount = rest[0];
    const joiner = verb === "add" ? "to" : "from";
    const state = readStateReference(rest.slice(2));
    if (amount?.kind === "number" && typeof amount.value === "number" && isKeyword(rest[1], joiner) || (amount?.kind === "number" && isAnyWord(rest[1], joiner))) {
      if (state !== null) {
        const value = amount.value as number;
        return { type: "add-state", state, amount: verb === "add" ? value : -value, amountSpan: amount.span };
      }
    }
    return `${verb} is ${verb} <number> ${joiner} <state> [of <element>]`;
  }
  return EFFECT_HINT;
}

function readEffects(tokens: readonly Token[]): Effect[] | string {
  const effects: Effect[] = [];
  for (const part of splitAnd(tokens)) {
    if (part.length === 0) return "expected an effect";
    const effect = readEffect(part);
    if (typeof effect === "string") return effect;
    effects.push(effect);
  }
  return effects;
}

// when clicked, show "menu1" and hide "promo1"
export function matchClickEffects(tokens: readonly Token[]): Body {
  if (!isKeyword(tokens[0], "when") || !isKeyword(tokens[1], "clicked") || tokens[2]?.kind !== "comma") return null;
  const rest = tokens.slice(3);
  if (!isEffectList(rest)) return null;
  const effects = readEffects(rest);
  if (typeof effects === "string") return fail(effects, rest, EFFECT_HINT);
  return ok({ type: "event", trigger: "click", effects, span: spanFromTokens(tokens) });
}

// when the Escape key is pressed, hide "menu1"
export function matchKeyEvent(tokens: readonly Token[]): Body {
  if (!isKeyword(tokens[0], "when") || !isKeyword(tokens[1], "the") || !isAnyWord(tokens[3], "key")) return null;
  const key = tokens[2]?.text;
  const hint = 'for example: when the Escape key is pressed, hide "menu1"';
  if (key !== "Escape" && key !== "Enter") return fail("the key is Escape or Enter", tokens, hint);
  if (!isAnyWord(tokens[4], "is") || !isAnyWord(tokens[5], "pressed") || tokens[6]?.kind !== "comma") {
    return fail(`write: when the ${key} key is pressed, <effect>`, tokens, hint);
  }
  const effects = readEffects(tokens.slice(7));
  if (typeof effects === "string") return fail(effects, tokens.slice(7), EFFECT_HINT);
  return ok({ type: "event", trigger: "key", key, effects, span: spanFromTokens(tokens) });
}

const TYPES: Readonly<Record<string, StateType>> = { boolean: "boolean", number: "number", text: "text" };

// it remembers isOpen, a boolean that starts as false
export function matchRemember(tokens: readonly Token[]): Body {
  if (!isKeyword(tokens[0], "it") || !isAnyWord(tokens[1], "remembers")) return null;
  // D-56: it remembers todos, a list where each todo has a title as text[, kept across visits]
  if (tokens[3]?.kind === "comma" && isKeyword(tokens[4], "a") && isAnyWord(tokens[5], "list") && isAnyWord(tokens[6], "where")) {
    const name = tokens[2]!;
    if (!isWordToken(name) || !STATE_NAME.test(name.text)) return fail("a list is named like a state: it remembers todos, a list where ...", tokens, "for example: it remembers todos, a list where each todo has a title as text");
    let shapeTokens = tokens.slice(7);
    const tail = shapeTokens.map((token) => token.text.toLowerCase());
    const acrossVisits = tail.length >= 4 && tail.slice(-4).join(" ") === ", kept across visits";
    if (acrossVisits) shapeTokens = shapeTokens.slice(0, -4);
    const shaped = matchDataShape(shapeTokens);
    if (shaped === null || shaped.statement === null || shaped.statement.type !== "data-shape") {
      return shaped ?? fail("write: it remembers todos, a list where each todo has a title as text", tokens, "the words after where are like a loaded list's: each todo has a title as text, and a done as yes/no");
    }
    return ok({ type: "list-state", name: name.text, nameSpan: name.span, shape: shaped.statement, ...(acrossVisits ? { acrossVisits: true as const } : {}), span: spanFromTokens(tokens) });
  }
  const hint = "for example: it remembers isOpen, a boolean that starts as false";
  const name = tokens[2];
  const valueType = TYPES[tokens[5]?.text.toLowerCase() ?? ""];
  if (
    name === undefined || !isWordToken(name) || !STATE_NAME.test(name.text) || tokens[3]?.kind !== "comma" ||
    !isKeyword(tokens[4], "a") || valueType === undefined ||
    !isAnyWord(tokens[6], "that") || !isAnyWord(tokens[7], "starts") || !isAnyWord(tokens[8], "as")
  ) {
    return fail("state is it remembers <name>, a boolean|number|text that starts as <value>", tokens, hint);
  }
  // kadam 0.3 (F5 step 7): `..., kept in the address`.
  let valueTokens = tokens.slice(9);
  const tail = valueTokens.map((token) => token.text.toLowerCase());
  const inAddress = tail.length >= 5 && tail.slice(-5).join(" ") === ", kept in the address";
  if (inAddress) valueTokens = valueTokens.slice(0, -5);
  // D-56: `..., kept across visits`.
  const acrossVisits = !inAddress && tail.length >= 4 && tail.slice(-4).join(" ") === ", kept across visits";
  if (acrossVisits) valueTokens = valueTokens.slice(0, -4);
  const initial = readStateLiteral(valueTokens);
  if (initial === null) return fail("a state starts as true, false, a number, or quoted text", tokens.slice(9), hint);
  if (initial.kind !== valueType) {
    return fail(`${name.text} is a ${valueType}, so it cannot start as ${describeLiteral(initial)}`, tokens.slice(9), hint);
  }
  return ok({ type: "remember", name: name.text, nameSpan: name.span, valueType, initial, ...(inAddress ? { inAddress: true as const } : {}), ...(acrossVisits ? { acrossVisits: true as const } : {}), span: spanFromTokens(tokens) });
}

export function describeLiteral(literal: StateLiteral): string {
  return literal.kind === "text" ? JSON.stringify(literal.value) : String(literal.value);
}

// it starts hidden
export function matchStartsHidden(tokens: readonly Token[]): Body {
  if (!isKeyword(tokens[0], "it") || !isAnyWord(tokens[1], "starts") || !isKeyword(tokens[2], "hidden")) return null;
  if (tokens.length !== 3) return fail("write: it starts hidden", tokens, "an element shown later by an effect starts hidden");
  return ok({ type: "starts-hidden", span: spanFromTokens(tokens) });
}

// the text shows count of cart1
export function matchTextBinding(tokens: readonly Token[]): Body {
  if (!isKeyword(tokens[0], "the") || !isKeyword(tokens[1], "text") || !isAnyWord(tokens[2], "shows")) return null;
  // D-56: the text shows "{count} items in your cart"
  const quoted = tokens[3];
  if (tokens.length === 4 && isString(quoted)) {
    const template: (string | StateReference | WorkedOut)[] = [];
    let at = 0;
    for (const match of quoted.value.matchAll(/\{([^{}]+)\}/g)) {
      const part = readWorkedOut(match[1]!.trim(), quoted.span);
      if (part === null) return fail(`{${match[1]}} is not a value Kadam can show`, tokens, "use a remembered value ({count}), {number of todos}, {sum of price in cart}, or {count times price}");
      if (match.index! > at) template.push(quoted.value.slice(at, match.index));
      template.push(part);
      at = match.index! + match[0].length;
    }
    if (at < quoted.value.length) template.push(quoted.value.slice(at));
    if (!template.some((part) => typeof part !== "string")) return fail("the text shows words with a value in braces", tokens, 'for example: the text shows "{count} items in your cart"');
    const first = template.find((part): part is StateReference => typeof part !== "string" && !("kind" in part)) ?? { name: "", owner: null, span: quoted.span };
    return ok({ type: "text-binding", state: first, template, span: spanFromTokens(tokens) });
  }
  const state = readStateReference(tokens.slice(3));
  if (state === null) return fail("the text shows <state> [of <element>]", tokens, "for example: the text shows count of cart1");
  return ok({ type: "text-binding", state, span: spanFromTokens(tokens) });
}

/** `it is hidden unless ...`: `matchSizeState` (0.1) steps aside. */
export function isVisibilityBinding(tokens: readonly Token[]): boolean {
  return isKeyword(tokens[0], "it") && isKeyword(tokens[1], "is") && isKeyword(tokens[2], "hidden") && (isAnyWord(tokens[3], "unless") || (isKeyword(tokens[3], "when") && tokens.length > 5));
}

// it is hidden unless isOpen of menu1 is true
export function matchVisibilityBinding(tokens: readonly Token[]): Body {
  if (!isVisibilityBinding(tokens)) return null;
  const rest = tokens.slice(4);
  const is = rest.findIndex((token) => isKeyword(token, "is"));
  const state = is === -1 ? null : readStateReference(rest.slice(0, is));
  const value = is === -1 ? null : readStateLiteral(rest.slice(is + 1));
  if (state === null || value === null) {
    return fail("write: it is hidden unless <state> [of <element>] is <value>", tokens, "for example: it is hidden unless isOpen of menu1 is true");
  }
  return ok({ type: "visibility-binding", state, value, ...(isKeyword(tokens[3], "when") ? { when: true as const } : {}), span: spanFromTokens(tokens) });
}

// D-56: its words go into query (a text field, text area or dropdown)
export function matchFieldBinding(tokens: readonly Token[]): Body {
  // D-58: also `its value goes into done` (a checkbox, slider, dropdown or number field).
  const four = tokens.slice(0, 4).map((token) => token.text.toLowerCase()).join(" ");
  const five = tokens.slice(0, 5).map((token) => token.text.toLowerCase()).join(" ");
  if (four !== "its words go into" && four !== "its value goes into" && five !== "what it says goes into") return null;
  const start = four === "its words go into" || four === "its value goes into" ? 4 : 5;
  const state = readStateReference(tokens.slice(start));
  if (state === null) return fail("write: its words go into <state>, or its value goes into <state>", tokens, "for example: its words go into query, after it remembers query, a text that starts as \"\"");
  return ok({ type: "field-binding", state, span: spanFromTokens(tokens) });
}

/** D-58: what is inside braces in `the text shows "..."`. */
function readWorkedOut(inner: string, span: import("../source/source-file.js").Span): StateReference | WorkedOut | null {
  const name = "[a-z][A-Za-z0-9]*";
  const ref = (text: string): StateReference | number | null => {
    if (/^\d+(?:\.\d+)?$/.test(text)) return Number(text);
    const m = new RegExp(`^(${name})(?: of (${name}))?$`).exec(text);
    return m === null ? null : { name: m[1]!, owner: m[2] ?? null, span };
  };
  let m: RegExpExecArray | null;
  if ((m = new RegExp(`^(?:the )?(?:number|count) of (${name})$`).exec(inner)) !== null) return { kind: "count", source: m[1]!, span };
  if ((m = new RegExp(`^(?:the )?(?:sum|total) of (?:the )?(${name}) (?:in|of) (${name})$`).exec(inner)) !== null) return { kind: "sum", field: m[1]!, source: m[2]!, span };
  if ((m = new RegExp(`^(.+?) (times|plus|minus|divided by) (.+)$`).exec(inner)) !== null) {
    const left = ref(m[1]!);
    const right = ref(m[3]!);
    if (left === null || right === null) return null;
    return { kind: "calc", op: m[2] as "times" | "plus" | "minus" | "divided by", left, right, span };
  }
  const single = ref(inner);
  return single === null || typeof single === "number" ? null : single;
}

// D-58: every 30 seconds, reload products | after 3 seconds, hide "banner" | every minute, ...
export function matchTimer(tokens: readonly Token[]): Body {
  const first = tokens[0]?.text.toLowerCase();
  if (first !== "every" && first !== "after") return null;
  const hint = 'for example: every 30 seconds, reload products, or after 3 seconds, hide "banner"';
  const comma = tokens.findIndex((token) => token.kind === "comma");
  if (comma === -1) return fail(`write: ${first} 30 seconds, <effect>`, tokens, hint);
  const when = tokens.slice(1, comma).map((token) => token.text.toLowerCase());
  let seconds: number | null = null;
  if (when.length === 1 && /^(second|minute)$/.test(when[0]!)) seconds = when[0] === "minute" ? 60 : 1;
  else if (when.length === 2 && /^\d+(\.\d+)?$/.test(when[0]!) && /^(seconds?|minutes?)$/.test(when[1]!)) seconds = Number(when[0]) * (when[1]!.startsWith("minute") ? 60 : 1);
  if (seconds === null || seconds <= 0) return fail(`write: ${first} 30 seconds, <effect> (a number of seconds or minutes)`, tokens, hint);
  if (first === "every" && seconds < 1) return fail("a repeating timer runs at most once a second", tokens, "use every 1 second or more");
  const effects = readEffects(tokens.slice(comma + 1));
  if (typeof effects === "string") return fail(effects, tokens.slice(comma + 1), EFFECT_HINT);
  return ok({ type: "timer", every: first === "every", seconds, effects, span: spanFromTokens(tokens) });
}
