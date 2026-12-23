// What one thought row keeps: true when a click flipped that row.
export type Flipped = boolean

declare module 'claude-code' {
  interface PluginState {
    thoughts: {
      isFlipped: StateFamily<Flipped>
      // True while /thoughts shows every long thought in full.
      isAllOpen: boolean
    }
  }
}
