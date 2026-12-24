// What one thought row keeps: true when a click opened that row.
export type Flipped = boolean

// The thought shown above the live tool block. `callId` is the first tool call
// of that block; an empty `text` shows nothing.
export type Popup = { callId: string; text: string }

// What one thought row keeps while Claude Code still shows its thought as
// "Thinking for 4s…": true, and the row's mark moves.
export type Moving = boolean

// The row whose mark moves, by its id at ui.render; '' when none does. Kept so
// that a mod loaded again in the middle of a turn can still stop the mark.
export type MovingRow = string

// The live block that holds a thought and no tool call, when the mod shows that
// thought itself. Claude Code draws such a block as "Thinking for 4s…" with the
// whole thought under it; the mod draws that line alone. `block` is the block's
// id at ui.render, '' when none. `above` is the thought while a call is about
// to join the block, where it stands above the line; '' when it has a row.
export type ThoughtOnly = { block: string; above: string }

declare module 'claude-code' {
  interface PluginState {
    thoughts: {
      isFlipped: StateFamily<Flipped>
      isMoving: StateFamily<Moving>
      movingRow: MovingRow
      popup: Popup
      thoughtOnly: ThoughtOnly
    }
  }
}
