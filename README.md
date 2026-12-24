# thoughts

A mod for Claude Code that shows the model's thinking summaries in the normal
conversation view, while tool output stays folded.

Without it, Claude Code shows only "Thought for 3s" in the normal view. The
text of a thinking summary appears in the transcript view (Ctrl+O), or in
verbose view, which also prints the full output of every tool call.

## What it does

Claude Code keeps the full text of most thoughts inside the folded line of the
tool calls they belong to (`Thought for 6s, ran 3 shell commands`; a click
opens it). The mod shows such a thought only while it is new:

- **Above the live tool block.** The current thought of the main conversation is
  shown above the running tool, up to 6 lines, with a moving mark
  (`·`, `:`, `∴`). It grows as the model thinks. The next thought replaces it.
  It goes away when the model starts to write, and comes back above the next
  tool if no new thought came first. It is gone when the turn ends.
- **In a row of its own**, where no tool block holds the thought, for example a
  thought just before an answer. The row is dim italic, starts with `∴` and
  stays. A thought that would take more than 7 lines is cut to 6; a click opens
  it, and a second click folds it again.

  After such a thought, Claude Code can take a while to write the next row, for
  example the text of a long file edit. For that time it shows
  `Thinking for 4s…` with the whole thought under it, so the thought would be
  on screen twice. The mod draws the line `Thinking…` in its place, and the mark
  of the row moves. When the next row is complete, the line reads
  `Thought for 4s`, the mark stands still, and nothing else moves.

## Markdown in a thought

A thought is drawn as dim italic text, and the Markdown marks in it are drawn,
not shown:

- Inline code stands in the colour that code has in a reply, without its
  backticks. The lines of a fenced block are drawn the same way, without the
  fence.
- Bold is bold, and a heading is a bold line without its hashes.
- Strike is struck through. Emphasis loses its stars and stays italic like the
  text around it.
- A link shows its words and then its address in brackets.

A star counts as a mark only where Markdown wants it, so `2 * 3` and `a*b` stay
as typed. Underscores are never read as marks, because thoughts hold names such
as `__file__` and `x_{i+1}` far more often than emphasis. Lists, quotes and
tables stay as typed.

## Install

At the prompt of a Claude Code terminal session:

```
/plugin install thoughts --marketplace tht2005/claude-code-thoughts
```

Answer `y` to add the marketplace, then choose a scope (the user scope loads
the mod in every session).

From a shell:

```
claude plugin install thoughts --marketplace tht2005/claude-code-thoughts
```

In the desktop app, where `/plugin` does not run: click + next to the prompt
box, then Plugins, Add marketplace with `tht2005/claude-code-thoughts`, then
Add plugin.

## Settings it needs

- Thinking summaries must be on, or there is no text to show. In
  `~/.claude/settings.json`:

  ```json
  { "showThinkingSummaries": true }
  ```

- Verbose output should be off (`/config`, "Verbose output"). With it on,
  Claude Code prints the thinking itself and each thought shows twice.

## Limits

- A row of its own appears when a thinking block is complete, not word by word.
- Only the main conversation's thinking is shown, not a subagent's.
- Which tools Claude Code folds into a block is a list in the mod (`Bash`,
  `Read`, `Grep`, `Glob`, `ToolSearch` and the tools of MCP servers). A thought
  before any other tool, with no block before it, gets a row of its own.
- When a tool starts, Claude Code itself shows the thought under the tool for a
  moment, until the tool's own line replaces it.
- The line `Thinking…` above a live row has no time in it. A mod cannot remove
  only the copy of the thought that Claude Code draws under its own
  `Thinking for 4s…`, so the mod draws the whole line. This is done in the
  terminal only, and it rests on the ids that Claude Code 2.1.358 gives a block
  and a row. Where they differ, Claude Code draws its line as before, the
  thought shows twice until the next row is complete, and the mark stands
  still.
- The number of hidden lines is an estimate from the terminal's width.
- The transcript view (Ctrl+O) shows the thinking itself, so a thought with a
  row of its own can appear there twice. So does a click on Claude Code's
  `Thought for 3s` line above such a row.
- Each row is saved in the session's transcript file as a notice. According to
  Claude Code's mod documentation, a notice is not sent to the model.
- A click needs a terminal that reports mouse clicks to Claude Code. Where it
  does not, Ctrl+O shows the whole thought.
- The mark stands still when reduced motion is on.

## Tested

On Claude Code 2.1.357 and 2.1.358, in short terminal sessions on Linux; the
`Thinking…` line and the moving mark of a row on 2.1.358 only. Other versions,
the desktop app and the VS Code extension are not tested.

## Change it

- The most lines a thought takes: `MAX_ROWS` at the top of `hooks/register.tsx`.
- The frames of the moving mark and their speed: `FRAMES` and `FRAME_MS` at the
  top of `hooks/mark.tsx`.

## License

MIT
