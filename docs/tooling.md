# Kadam tooling (F7)

Everything here ships in the `kadam` package and works offline.

## `kadam new`

```bash
kadam new my-site                    # one page to start from
kadam new my-blog --template blog    # from a reference project
kadam new --list                     # minimal, blog, dashboard, docs, marketing, shop, server
```

The templates are the reference projects (`examples/reference/*`) and the
server fixture, built into the package by `scripts/generate-templates.mjs`. A
test fails when they drift apart. `kadam new` writes only into a new or empty
directory and names the project after it.

## `kadam format`

```bash
kadam format                 # every .kdm file under this folder
kadam format pages/home.kdm  # one file
kadam format --check         # change nothing; exit 1 if a file is not formatted (for CI)
```

Only whitespace changes: four spaces per open brace, one space between words
(quoted text and comments stay exactly as written), no space before a comma,
no trailing spaces, at most one blank line in a row and none just inside a
brace, LF line endings, and a final newline. Statement order never changes.
A file with an unclosed brace or quote is left untouched and reported. A test
formats every example project and checks that its build output is byte for
byte the same.

## `kadam explain`

```bash
kadam explain KDM3005        # what a code means and where its rules are
kadam explain 3005 KDM2001   # several at once; KDM is optional
kadam explain                # every code, by area
kadam explain KDM3005 --json
```

## `kadam fix`

The checker never guesses what a sentence means. When something close is in
the vocabulary, an error carries numbered fixes. `kadam fix` shows each
problem and asks which fix to apply; `kadam fix --first` applies fix 1 for
every problem and lists the changes. Without a terminal and without `--first`
it only lists them. The language server offers the same fixes as quick fixes.

## Hover in a paragraph page

In a kadam 0.4 page, hovering a sentence in the editor shows the block
sentences it is built as, so the meaning of every sentence is visible.

## `kadam explain --blocks`

`kadam explain --blocks pages/home.kdm` prints a kadam 0.4 paragraph page in
the block form it is built from (spec section 17).

## `kadam eject`

`kadam eject Card` copies a standard library component (D-46) into the
project's `components/` folder, lists the copy in `kadam.json`, and removes
`from kadam` from its uses, so the project owns it from then on. `kadam explain
Card` describes a library component first; `kadam explain --library` lists
them. See `docs/components.md`.

## `kadam fonts`

Fonts (D-51). 150 free families are built in; `The page font is Lora.` needs no
setup. The catalog lists every free family Fontsource publishes (about 2,100).

```bash
kadam fonts list --category serif
```

```bash
kadam fonts info "Noto Sans JP"
```

```bash
kadam fonts add "Noto Sans JP" --weights 400,700
```

`list` takes `--category`, `--built-in` and `--search`. `add` downloads a
family once into the project's `fonts/<family>/` folder with its licence and a
`font.json`; `--weights` limits a family that is not variable and
`--alphabets latin,devanagari` limits the alphabets. It is the only Kadam
command that uses the network; commit the folder and every build stays offline
and identical. Paid fonts you own go in `fonts/` as files.

Maintainers refresh the catalog and the built-in families (listed in
`library/fonts/built-in.txt`) with `node scripts/bundle-fonts.mjs` after
`npm run build`.

## For coding agents (D-53)

Three commands keep an agent's token use low.

**`kadam explain --agent`** prints a reference made for agents, about 900
tokens (the full spec is about 35,000): how a page is written, every noun and
describing word, components, fonts and the check-and-fix loop.
`kadam explain --agent layout` (or page, style, motion, content, forms,
behaviour) prints every sentence of one topic, so an agent reads only what the
page needs. It is generated from the compiler, so it never drifts.

**The token benchmark** (`node bench/run.mjs`, results in `bench/RESULTS.md`)
compares the whole loop against HTML with Tailwind on the same pages.

**`kadam outline [path] [--page /route]`** prints each page's structure in a
few hundred tokens: every element's handle, kind, what it says and what it
does. Repeated things from a data list are folded into one line.

```text
/ "Overview"
  workspace box
    teamRow box
      inviteButton button "Invite" (on click: open inviteDialog)
```

**`kadam drive [path] --do "..."`** builds the site in memory, opens it in a
hidden Chrome (or Chromium, Edge or Brave; `KADAM_CHROME` picks one), and
runs commands by handle, answering in short text instead of screenshots:

```text
> click inviteButton
  dialog inviteDialog opened
  focus on inviteEmail
  as the source says (open inviteDialog)
```

| Command | What it does |
| --- | --- |
| `open /route` | loads a page and reports any problems (`outline` prints its structure) |
| `click x`, `hover x`, `type x "words"`, `press Escape` | acts on an element by handle; reports what changed, and whether a click did what the source says |
| `width 390`, `back` | changes the window width, or goes back |
| `check` | problems as text: sideways scrolling, crowded or covered controls, controls off the screen, pictures that did not load or are stretched, text cut off by a box, text drawn over other text |
| `outline` | the outline of the page that is open |
| `look x` | saves a small picture of one element, for when a picture is really needed |
| `wait 3` | waits up to 10 seconds (for timers) and says what changed meanwhile (D-58) |
| `expect x says "..."` | `ok`, or what it found instead (D-54); also `expect x shown`, `hidden`, `selected` (a tab), `is "value"`, `is checked`, `open`, `closed`, `expect focus on x`, `expect at /route`, `expect no problems` |

A target in quotes is the one thing whose words those are: `click "Checkout"`,
`type "Address" "12 Elm St"` (a field by its label). When several things say
the same words, drive names them and picks none. While a dialog is open, `check`
looks only at the dialog: the page behind it cannot be used then.

Tabs (D-55): a tab's handle is its panel. `click monthly1` (or `click
"Monthly"`) presses its tab button, and the answer is one line, `monthly1 is
selected`, instead of listing everything the panels show and hide. `press`
also takes Home and End.

Commands come from `--do` (separated by `;`), from `--script file`, or one per
line on standard input. It runs with reduced motion so every step settles at
once, and exits with 1 when any step reports a problem or cannot be done.

Nothing leaves the site: every request to another site is stopped and
reported (`it tried to open POST https://example.com/contact (another site;
stopped)`), and the page stays where it was. Pressing a form's submit button,
or Enter in one of its fields, says which fields stop it and why:
`not sent: email (Enter an email address like you@example.com)`.

### `kadam test`: saved checks (D-54)

Drive steps saved in `checks/<name>.check`, one per line (`#` starts a
comment), are re-run with `kadam test [project] [--width 390]`. Each file
starts on the home page unless its first step opens another, and stops at its
first failing step. When everything passes the whole answer is one line, so
checking after an edit costs about 12 tokens instead of re-driving the page:

```text
kadam test: 2 checks, 16 expectations, all passed
```

```text
checks/shop.check:4: expect veg1 hidden
  problem: expected veg1 to be hidden, but it is shown
kadam test: 1 of 2 checks failed
```

A project's `checks/api.json` is a stand-in backend for drive and checks,
so a page that loads or sends can be tried without running one:

```json
{
  "GET /api/products": [{ "name": "Apples", "price": 3 }],
  "POST /api/orders": { "status": 201, "body": { "ok": true } }
}
```

A value with a numeric `status` gives the status and the body; anything else
is a 200 answer with that body.

Write targets by their words (`click "Checkout"`) or by `called` names: those
stay the same when an edit renumbers `button5`. `examples/showcase/pantry/checks`
has two examples.

### `kadam mcp`: the tools inside the agent

`kadam mcp [project]` serves the same tools over MCP (stdio), so an agent calls
them directly instead of running commands. The seven tool definitions together
are under 2,600 characters (a client sends them with every request).

| Tool | What it does |
| --- | --- |
| `kadam_reference` | the agent reference; with `topic`, every sentence of one topic |
| `kadam_check` | errors and warnings with fixes, one line each |
| `kadam_fix` | applies fix 1 of every fixable problem and says what changed |
| `kadam_outline` | handles, kinds, words and actions of each page |
| `kadam_drive` | drive steps (`click x; type y "..."; check`); one browser for the whole session, rebuilt only when files change |
| `kadam_test` | the saved checks in `checks/*.check`, in the same browser; one line when they pass |
| `kadam_look` | a small picture of one element, returned as an image |

Add it to Claude Code from the project folder:

```bash
claude mcp add kadam -- node /path/to/Kadam/dist/cli/main.js mcp
```

Or to Codex, in `~/.codex/config.toml`:

```toml
[mcp_servers.kadam]
command = "node"
args = ["/path/to/Kadam/dist/cli/main.js", "mcp"]
```

Once Kadam is published to npm, `npx kadam mcp` replaces the path.

## Browser tests

`npm run test:browser` runs the browser suite in Chrome; `npm run test:safari`
runs the same suite in Safari's engine (WebKit). WebKit is downloaded once with
`npx playwright install webkit`. Safari moves between buttons and links with
Option-Tab, so keyboard tests press that in WebKit.

## `kadam lsp`

A Language Server Protocol server over stdio, with no dependencies:

- **Diagnostics** from the same compile as `kadam check`, for the whole
  project, using the unsaved text of open files. A component edit updates the
  pages that use it.
- **Completion** of every canonical sentence (the template examples, the
  property table and the kind sentences), filtered by what the line already
  says, plus the project's components after `a `.
- **Hover**: the sentence a line is and its examples, and what any error on
  the line means.
- **Go to definition**: a component name opens its file, `go to page "..."`
  opens that page, a state name goes to its `it remembers` line, and an
  element name goes to its header.
- **Formatting**: the same as `kadam format`.

Any editor with a generic LSP client can use it. For example, in Neovim:

```lua
vim.lsp.start({ name = "kadam", cmd = { "kadam", "lsp" }, root_dir = vim.fs.root(0, { "kadam.json" }) })
```

## VS Code

`editors/vscode` is the Kadam extension: highlighting, plus everything above
from `kadam lsp`. It has no dependencies (it carries its own small LSP client).

```bash
node scripts/package-vscode.mjs                      # writes editors/vscode/kadam-0.3.0.vsix
code --install-extension editors/vscode/kadam-0.3.0.vsix
```

Publishing it to the Marketplace needs your own publisher account and access
token. Set `publisher` in `editors/vscode/package.json` to your publisher ID,
then run `npx @vscode/vsce publish --packagePath editors/vscode/kadam-0.3.0.vsix`.

## Live reload keeps your place

When `kadam dev` reloads a page after an edit, the page's state (a counter, an
open menu, a selected tab) and the scroll position stay as they were. Only the
development server does this; built pages always start from their declared
values.

## The documentation site

`site/` is the Kadam documentation, written in Kadam: a home page, guide pages
made from `site/data/guides.json` and Markdown in `site/content/`, and two
reference pages, every sentence and every error code, whose data
`scripts/generate-site-data.mjs` writes from the compiler itself.

```bash
kadam dev site
kadam build site --out site/dist
```

## In the browser: Alt-click

In `kadam dev`, Alt-click (Option-click on a Mac) any element to see its
name, kind and `file:line:column`, with a button to copy the location and a
link that opens it in VS Code. Elements from a component point into the
component file.
