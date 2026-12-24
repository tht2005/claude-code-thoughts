import { atom, memberOf, read, update } from 'claude-code'
import type { Register } from 'claude-code'
import type { Popup } from '../types'

// The most lines a thought takes before it is cut.
const MAX_ROWS = 6

// While a thought streams, it is drawn again each time it grew by this many
// characters.
const GROW_STEP = 40

// The tools whose calls Claude Code folds into one block, as seen on 2.1.357;
// the tools of MCP servers are folded too. A tool missing here costs only this:
// a thought before it keeps a row of its own.
const FOLDED_TOOLS = new Set(['Bash', 'Read', 'Grep', 'Glob', 'ToolSearch'])

const isFoldedTool = (name: string): boolean =>
  FOLDED_TOOLS.has(name) || name.startsWith('mcp__')

const NO_POPUP: Popup = { callId: '', text: '' }

const isFlipped = atom({ plugin: 'thoughts', key: 'isFlipped' } as const, false)
const popup = atom({ plugin: 'thoughts', key: 'popup' } as const, NO_POPUP)

// The rows a text takes at a width, counted by characters.
const countRows = (text: string, columns: number): number =>
  text
    .split('\n')
    .reduce((sum, line) => sum + Math.max(1, Math.ceil(line.length / columns)), 0)

// The paragraphs joined, so no row of a cut thought is blank.
const joined = (text: string): string => text.replace(/\s*\n\s*/g, ' ')

const BASE64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'

// The printable characters among the first bytes of a base64 text.
const headOf = (encoded: string, length: number): string => {
  let bits = 0
  let held = 0
  let out = ''

  for (const char of encoded.slice(0, length)) {
    const value = BASE64.indexOf(char)

    if (value < 0) {
      break
    }

    bits = (bits << 6) | value
    held += 6

    if (held >= 8) {
      held -= 8
      const byte = (bits >> held) & 255
      out += byte >= 32 && byte < 127 ? String.fromCharCode(byte) : ' '
    }
  }

  return out
}

// On some models Claude Code gets the text written between two tool calls as a
// summary in a block of the thinking kind, and draws it itself as a reply row
// marked "summary". Nothing the engine hands a mod names that kind; the start of
// the block's signature does, as seen on Claude Code 2.1.357. Where that stops
// being true this answers false, and the summary shows twice, as before.
const isReplySummary = (block: { type: string; [field: string]: unknown }): boolean =>
  block.type === 'thinking' &&
  typeof block.signature === 'string' &&
  headOf(block.signature, 80).includes('narration')

// Claude Code keeps the full thought inside a tool block when the thought stands
// before or after one of the block's calls. Such a thought is only shown above
// the block while the block is live, and again above the next block when no new
// thought came first. Any other thought gets a row of its own in the transcript,
// a notice (type "system": the model never reads it). The stream itself is
// passed on unchanged.
export const register: Register = on => {
  // The texts of the reply summaries seen so far and not yet met in the stream.
  const replySummaries = new Set<string>()

  // The first call of the tool block that is still open; '' when none is.
  let openBlock = ''

  // The last thought, when a tool block holds it; '' when it has a row of its own.
  let heldThought = ''

  on('session.append', { door: 'response' }, ($, e, next) => {
    if (e.agentId === undefined) {
      for (const block of e.message.content) {
        if (isReplySummary(block) && typeof block.thinking === 'string') {
          if (replySummaries.size > 50) {
            replySummaries.clear()
          }

          replySummaries.add(block.thinking.trim())
        }
      }
    }

    return next(e)
  })

  on('turn.start', async ($, e, next) => {
    if (e.agentId === undefined) {
      openBlock = ''
      heldThought = ''
      await update($, popup, () => NO_POPUP)
    }

    return next(e)
  })

  on('turn.complete', async ($, e, next) => {
    if (e.agentId === undefined) {
      openBlock = ''
      heldThought = ''
      await update($, popup, () => NO_POPUP)
    }

    return next(e)
  })

  on('turn.step', async function* ($, e, next) {
    if (e.agentId !== undefined) {
      return yield* next(e)
    }

    let index = -1
    let text = ''
    let shownLength = 0

    // Ends the thought read so far: above the block of `callId`, or in a row of
    // its own where no block holds it.
    const settle = async (callId: string) => {
      const body = text.trim()
      index = -1
      text = ''
      shownLength = 0

      if (body === '') {
        return
      }

      // Claude Code draws a reply summary itself, and it ends the block.
      if (replySummaries.delete(body)) {
        openBlock = ''
        await update($, popup, () => NO_POPUP)
        return
      }

      heldThought = callId !== '' ? body : ''

      if (callId !== '') {
        await update($, popup, () => ({ callId, text: body }))
        return
      }

      try {
        await $.session.append({
          message: {
            type: 'system',
            name: 'thoughts.note',
            content: [{ type: 'text', text: body }],
          },
        })
      } catch {
        // A refused row costs only the display of this one thought.
      }
    }

    for await (const chunk of next(e)) {
      if (chunk.kind === 'thinking') {
        if (chunk.index !== index && text !== '') {
          await settle(openBlock)
        }

        index = chunk.index
        text += chunk.text

        if (openBlock !== '' && text.length - shownLength >= GROW_STEP) {
          const grown = { callId: openBlock, text: text.trim() }
          shownLength = text.length
          await update($, popup, () => grown)
        }
      } else if (chunk.kind === 'tool') {
        const isFolded = isFoldedTool(chunk.name)
        await settle(openBlock !== '' ? openBlock : isFolded ? chunk.id : '')

        if (!isFolded) {
          openBlock = ''
        } else if (openBlock === '') {
          openBlock = chunk.id

          // The model wrote, or used another tool, since its last thought: that
          // thought comes back above the new block.
          if (heldThought !== '') {
            const held = { callId: chunk.id, text: heldThought }
            await update($, popup, () => held)
          }
        }
      } else if (chunk.kind === 'text' && chunk.text.trim() !== '') {
        await settle(openBlock)

        if (openBlock !== '') {
          openBlock = ''
          await update($, popup, () => NO_POPUP)
        }
      }

      yield chunk
    }

    await settle(openBlock)
  })

  // The live thought is drawn in the block's own row, so what Claude Code draws
  // under a running tool (its ctrl+b hint) stays directly under the tool.
  on('ui.render', { component: 'ToolGroup' }, async ($, e, next) => {
    const row = await next(e)
    const { callId, text } = await read($, popup)

    if (
      text === '' ||
      !e.props.isActive ||
      e.props.isExpanded ||
      !e.props.calls.some(call => call.tool_use_id === callId)
    ) {
      return row
    }

    if (e.surface === 'terminal') {
      const { Box, Client, Text } = $.ui.resolve(e)

      return (
        <Box flexDirection="column">
          <Box flexDirection="row" marginTop={1}>
            <Box width={2} flexShrink={0}>
              <Client key="mark" module="./mark.tsx" props={null} width={1} height={1} />
            </Box>
            <Box flexGrow={1} flexShrink={1}>
              <Text dimColor italic maxLines={MAX_ROWS}>
                {joined(text)}
              </Text>
            </Box>
          </Box>
          {row}
        </Box>
      )
    }

    const { Box, Text } = $.ui.resolve(e)

    return (
      <Box flexDirection="column">
        <Text dimColor italic maxLines={MAX_ROWS}>
          {`∴ ${joined(text)}`}
        </Text>
        {row}
      </Box>
    )
  })

  on('ui.render', { plugin: 'thoughts', component: 'note' }, async ($, e) => {
    const { Box, Button, Text } = $.ui.resolve(e)
    const body = typeof e.props.text === 'string' ? e.props.text : ''
    const columns = Math.max(20, (e.viewport?.columns ?? 100) - 4)
    const rows = countRows(body, columns)
    const isLong = rows > MAX_ROWS + 1
    // The mark has a fixed width: without one a wide thought squeezed it, and
    // the text moved a column to the left. A long thought is a Button, which
    // the terminal draws with one column of its own at the left, so there the
    // mark takes one column and the text still starts in the third.
    const marker = (
      <Box width={isLong ? 1 : 2} flexShrink={0}>
        <Text dimColor>{'∴'}</Text>
      </Box>
    )

    if (!isLong) {
      return (
        <Box flexDirection="row" marginTop={1}>
          {marker}
          <Box flexGrow={1} flexShrink={1}>
            <Text dimColor italic>
              {body}
            </Text>
          </Box>
        </Box>
      )
    }

    const flipped = memberOf(isFlipped, e)
    const isOpen = await read($, flipped)
    const canClick = e.viewport?.isFullscreen === true
    const hint = isOpen
      ? 'click to fold'
      : `… ${rows - MAX_ROWS} more lines · ${canClick ? 'click to expand' : 'ctrl+o shows all'}`
    const shown = isOpen ? body : joined(body)

    return (
      <Box flexDirection="row" marginTop={1}>
        {marker}
        <Box flexGrow={1} flexShrink={1}>
          <Button
            key="toggle"
            plain
            label={isOpen ? 'Fold this thought' : 'Show the whole thought'}
            onPress={() => update($, flipped, value => !value)}
          >
            <Box flexDirection="column">
              {isOpen ? (
                <Text dimColor italic>
                  {shown}
                </Text>
              ) : (
                <Text dimColor italic maxLines={MAX_ROWS}>
                  {shown}
                </Text>
              )}
              <Text dimColor>{hint}</Text>
            </Box>
          </Button>
        </Box>
      </Box>
    )
  })
}
