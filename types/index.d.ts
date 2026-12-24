// What one thought row keeps: true when a click opened that row.
export type Flipped = boolean

// The thought shown above the live tool block. `callId` is the first tool call
// of that block; an empty `text` shows nothing.
export type Popup = { callId: string; text: string }

declare module 'claude-code' {
  interface PluginState {
    thoughts: {
      isFlipped: StateFamily<Flipped>
      popup: Popup
    }
  }
}
