# Token benchmark (D-53)

The same pages written in Kadam (paragraphs and blocks) and in HTML with
Tailwind, and the tokens an agent spends on each part of the work.

```bash
npm run build && node bench/run.mjs
```

Set `ANTHROPIC_API_KEY` to count with Anthropic's token counter instead of the
built-in estimate. Results go to [`RESULTS.md`](RESULTS.md).

- `dashboard/paragraphs`, `dashboard/tailwind`: the reference dashboard
  (`examples/reference/dashboard` is its block form).
- `fernwood/tailwind`: the Fernwood showcase (`examples/showcase/fernwood`).
- `edits.json`: three typical edits per page, in each form, as an editing tool
  would send them. The script checks that each edit's old text is in the file.
