// D-52: CSS properties a hand-written site uses, one English sentence each.
// Each sentence becomes a `style-rule` statement: its declarations, the kinds
// it applies to, and a key for duplicate detection.

import type { StatementNode, StyleRuleApplies } from "../ast/nodes.js";
import type { Token } from "../lexer/token.js";
import { readColor, spanFromTokens } from "./values.js";
import type { DiagnosticSpec } from "../diagnostics/diagnostic.js";

type Body = { statement: StatementNode | null; diagnostics: readonly DiagnosticSpec[] } | null;

const lower = (token: Token | undefined): string => token?.text.toLowerCase() ?? "";
const phrase = (tokens: readonly Token[]): string => tokens.map((token) => (token.kind === "string" ? JSON.stringify(token.value) : token.text.toLowerCase())).join(" ");

function rule(tokens: readonly Token[], key: string, applies: StyleRuleApplies, declarations: readonly (readonly [string, string])[]): Body {
  return { statement: { type: "style-rule", key, applies, declarations, span: spanFromTokens(tokens) }, diagnostics: [] };
}
function fail(message: string, tokens: readonly Token[], hint: string): Body {
  return { statement: null, diagnostics: [{ code: "KDM3005", message, span: spanFromTokens(tokens), hint }] };
}
function lengthText(token: Token | undefined): string | null {
  if (token === undefined || token.kind !== "length") return null;
  return /^\d+(\.\d+)?(px|rem|em)$|^0$/.test(token.text) ? token.text : null;
}
function colorText(token: Token | undefined): string | null {
  if (token === undefined) return null;
  const color = readColor(token);
  if (color === null) return null;
  return color.kind === "token" ? `var(--kdm-color-${color.value})` : color.value;
}

const SHADOWS: Readonly<Record<string, string>> = {
  soft: "0 1px 2px rgb(0 0 0 / 0.25)",
  medium: "0 2px 6px rgb(0 0 0 / 0.35)",
  strong: "0 4px 14px rgb(0 0 0 / 0.5)",
};

const CURSORS: Readonly<Record<string, string>> = {
  "a pointer": "pointer", "a hand": "pointer", "a text cursor": "text", "text": "text", "a grab hand": "grab", "grab": "grab",
  "a question mark": "help", "help": "help", "waiting": "wait", "busy": "wait", "a move cursor": "move", "move": "move",
  "a crosshair": "crosshair", "not allowed": "not-allowed", "zoom in": "zoom-in", "zoom out": "zoom-out", "normal": "auto", "hidden": "none",
};

const BULLETS: Readonly<Record<string, string>> = { discs: "disc", dots: "disc", circles: "circle", squares: "square", none: "none" };
const NUMBERS: Readonly<Record<string, string>> = {
  roman: "upper-roman", "small roman": "lower-roman", letters: "upper-alpha", "small letters": "lower-alpha",
  numbers: "decimal", "numbers with leading zeros": "decimal-leading-zero",
};

const BLENDS = new Set(["multiply", "screen", "overlay", "darken", "lighten", "difference", "exclusion", "hue", "saturation", "color", "luminosity", "color dodge", "color burn", "hard light", "soft light"]);

const ORIGINS: Readonly<Record<string, string>> = {
  center: "center", centre: "center", middle: "center",
  "top left corner": "top left", "top right corner": "top right", "bottom left corner": "bottom left", "bottom right corner": "bottom right",
  "top edge": "top", "bottom edge": "bottom", "left edge": "left", "right edge": "right",
  top: "top", bottom: "bottom", left: "left", right: "right",
};

/**
 * the text has a soft shadow | the text has a 2px #00000040 shadow | the text has no shadow
 * the text does not wrap | the text is balanced | the text wraps neatly
 * the text is in small caps | the numbers are tabular | the first line is indented by 24px
 */
export function matchTextRule(tokens: readonly Token[]): Body {
  const head = phrase(tokens.slice(0, 3));
  const all = phrase(tokens);
  if (head === "the text has") {
    if (all === "the text has no shadow") return rule(tokens, "text-shadow", "text", [["text-shadow", "none"]]);
    if (lower(tokens.at(-1)) !== "shadow") return null;
    const middle = tokens.slice(4, -1);
    if (lower(tokens[3]) !== "a" && lower(tokens[3]) !== "an") return null;
    if (middle.length === 1 && SHADOWS[lower(middle[0])] !== undefined) return rule(tokens, "text-shadow", "text", [["text-shadow", SHADOWS[lower(middle[0])]!]]);
    const size = lengthText(middle[0]);
    const color = colorText(middle.length === 2 ? middle[1] : middle[0]);
    if (middle.length === 1 && color !== null) return rule(tokens, "text-shadow", "text", [["text-shadow", `0 2px 6px ${color}`]]);
    if (middle.length === 2 && size !== null && color !== null) {
      const value = Number.parseFloat(size);
      const unit = size.replace(/^[\d.]+/, "") || "px";
      return rule(tokens, "text-shadow", "text", [["text-shadow", `0 ${size} ${value * 2}${unit} ${color}`]]);
    }
    return fail("a text shadow is soft, medium or strong, or a length and a colour", tokens, "for example: the text has a soft shadow, or the text has a 2px #00000040 shadow");
  }
  if (all === "the text does not wrap") return rule(tokens, "white-space", "text", [["white-space", "nowrap"]]);
  if (all === "the text is balanced") return rule(tokens, "text-wrap", "text", [["text-wrap", "balance"]]);
  if (all === "the text wraps neatly") return rule(tokens, "text-wrap", "text", [["text-wrap", "pretty"]]);
  if (all === "the text is in small caps") return rule(tokens, "font-variant-caps", "text", [["font-variant-caps", "small-caps"]]);
  if (all === "the numbers are tabular" || all === "the numbers line up") return rule(tokens, "font-variant-numeric", "text", [["font-variant-numeric", "tabular-nums"]]);
  if (phrase(tokens.slice(0, 6)) === "the first line is indented by") {
    const size = lengthText(tokens[6]);
    if (size === null || tokens.length !== 7) return fail("the first line is indented by a length", tokens, "for example: the first line is indented by 24px");
    return rule(tokens, "text-indent", "text", [["text-indent", size]]);
  }
  return null;
}

/** the cursor is a pointer | the cursor is not allowed */
export function matchCursor(tokens: readonly Token[]): Body {
  if (phrase(tokens.slice(0, 3)) !== "the cursor is") return null;
  const value = CURSORS[phrase(tokens.slice(3))];
  if (value === undefined) return fail(`I don't know the cursor ${JSON.stringify(phrase(tokens.slice(3)))}`, tokens, "use a pointer, a text cursor, a grab hand, a question mark, waiting, a move cursor, a crosshair, not allowed, zoom in, zoom out, normal or hidden");
  return rule(tokens, "cursor", "any", [["cursor", value]]);
}

/** the bullets are squares | the bullets are "✓" | the list has no bullets | the numbers are roman */
export function matchListMarker(tokens: readonly Token[]): Body {
  const all = phrase(tokens);
  if (all === "the list has no bullets" || all === "it has no bullets") return rule(tokens, "list-style-type", "list", [["list-style-type", "none"]]);
  if (phrase(tokens.slice(0, 3)) === "the bullets are") {
    const mark = tokens[3];
    if (tokens.length === 4 && mark?.kind === "string" && String(mark.value).length > 0 && String(mark.value).length <= 3) {
      return rule(tokens, "list-style-type", "list", [["list-style-type", JSON.stringify(`${String(mark.value)} `)]]);
    }
    const value = BULLETS[phrase(tokens.slice(3))];
    if (value === undefined) return fail("bullets are discs, circles, squares, none, or a mark in quotes", tokens, 'for example: the bullets are squares, or the bullets are "✓"');
    return rule(tokens, "list-style-type", "list", [["list-style-type", value]]);
  }
  if (phrase(tokens.slice(0, 3)) === "the numbers are") {
    const value = NUMBERS[phrase(tokens.slice(3))];
    if (value === undefined) return null;
    return rule(tokens, "list-style-type", "numbered list", [["list-style-type", value]]);
  }
  return null;
}

/** it is skewed by 10deg | it is flipped horizontally | it turns around its top left corner */
export function matchTransformRule(tokens: readonly Token[]): Body {
  const all = phrase(tokens);
  if (all === "it is flipped horizontally") return rule(tokens, "transform", "any", [["transform", "scaleX(-1)"]]);
  if (all === "it is flipped vertically") return rule(tokens, "transform", "any", [["transform", "scaleY(-1)"]]);
  if (phrase(tokens.slice(0, 4)) === "it is skewed by") {
    const angle = tokens[4];
    const value = angle?.kind === "angle" ? Number.parseFloat(angle.text) : Number.NaN;
    if (tokens.length !== 5 || !(Math.abs(value) <= 60)) return fail("a skew is -60deg to 60deg", tokens, "for example: it is skewed by 10deg");
    return rule(tokens, "transform", "any", [["transform", `skew(${angle!.text})`]]);
  }
  if (phrase(tokens.slice(0, 4)) === "it turns around its") {
    const value = ORIGINS[phrase(tokens.slice(4))];
    if (value === undefined) return fail("it turns around its center, an edge, or a corner", tokens, "for example: it turns around its top left corner");
    return rule(tokens, "transform-origin", "any", [["transform-origin", value]]);
  }
  return null;
}

/** it blends as multiply */
export function matchBlend(tokens: readonly Token[]): Body {
  if (phrase(tokens.slice(0, 3)) !== "it blends as") return null;
  const mode = phrase(tokens.slice(3));
  if (!BLENDS.has(mode)) return fail(`I don't know the blend ${JSON.stringify(mode)}`, tokens, `use one of: ${[...BLENDS].join(", ")}`);
  return rule(tokens, "mix-blend-mode", "any", [["mix-blend-mode", mode.replace(" ", "-")]]);
}

/** the placeholder is gray (a field) */
export function matchPlaceholderColor(tokens: readonly Token[]): Body {
  if (phrase(tokens.slice(0, 3)) !== "the placeholder is" || tokens.length !== 4) return null;
  const color = colorText(tokens[3]);
  if (color === null) return null;
  return rule(tokens, "placeholder-color", "field", [["--kdm-placeholder", color]]);
}

/** its changes take 300ms */
export function matchChangeTime(tokens: readonly Token[]): Body {
  if (phrase(tokens.slice(0, 3)) !== "its changes take" && phrase(tokens.slice(0, 3)) !== "changes take") return null;
  const time = tokens.at(-1);
  if (time?.kind !== "duration" || tokens.length !== (lower(tokens[0]) === "its" ? 4 : 3)) return fail("its changes take a time", tokens, "for example: its changes take 300ms");
  return rule(tokens, "transition-duration", "any", [["--kdm-change-time", time.text]]);
}
