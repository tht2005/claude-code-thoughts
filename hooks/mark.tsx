import type { ClientModule } from 'claude-code'

// The frames of the moving mark, and how long each one stays.
const FRAMES = ['·', ':', '∴', '∴']
const FRAME_MS = 300

// The mark beside a live thought. It runs on the drawing thread, so a frame
// redraws this one cell and not the tool block around it.
const Mark: ClientModule<null, number> = (_, surface) => {
  const { Text } = surface.elements

  if (surface.state === undefined) {
    let frame = 0
    surface.setState(frame)
    surface.every(FRAME_MS, () => {
      if (surface.isWindowFocused && !surface.isMotionReduced) {
        frame = (frame + 1) % FRAMES.length
        surface.setState(frame)
      }
    })
  }

  return (
    <Text dimColor>
      {surface.isMotionReduced ? '∴' : (FRAMES[surface.state ?? 0] ?? '∴')}
    </Text>
  )
}

export default Mark
