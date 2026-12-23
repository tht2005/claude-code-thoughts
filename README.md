# thoughts

A mod for Claude Code that shows the model's thinking summaries in the normal
conversation view, while tool output stays folded.

Without it, Claude Code shows only "Thought for 3s" in the normal view. The
text of a thinking summary appears in the transcript view (Ctrl+O), or in
verbose view, which also prints the full output of every tool call.

## What it does

- Each thinking summary of the main conversation appears as a dim italic row
  that starts with `∴`, before the tool call or answer that follows it.
- A thought that would take more than 4 lines is cut to 3 lines, followed by a
  line such as `… 7 more lines · click to expand`.
- A click on a folded thought opens it. A second click folds it again.
- `/thoughts` opens every long thought at once. Typing it again folds them.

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

- A row appears when a thinking block is complete, not word by word.
- Only the main conversation's thinking is shown, not a subagent's.
- The number of hidden lines is an estimate from the terminal's width.
- The transcript view (Ctrl+O) shows the thinking itself, so a thought can
  appear there twice.
- Each row is saved in the session's transcript file as a notice. According to
  Claude Code's mod documentation, a notice is not sent to the model.
- A click needs a terminal that reports mouse clicks to Claude Code. Where it
  does not, use `/thoughts`.

## Tested

On Claude Code 2.1.357 only, in short terminal sessions on Linux. Other
versions, the desktop app and the VS Code extension are not tested.

## Change the fold

The number of lines a long thought is cut to is `FOLD_ROWS` at the top of
`hooks/register.tsx`.

## License

MIT
