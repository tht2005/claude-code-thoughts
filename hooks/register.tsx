import { atom, memberOf, read, update } from 'claude-code'
import type { Register } from 'claude-code'

// A thought that would take more rows than FOLD_ROWS + 1 is cut to FOLD_ROWS.
const FOLD_ROWS = 3

const isFlipped = atom({ plugin: 'thoughts', key: 'isFlipped' } as const, false)
const isAllOpen = atom({ plugin: 'thoughts', key: 'isAllOpen' } as const, false)

// The rows a text takes at a width, counted by characters.
const countRows = (text: string, columns: number): number =>
  text
    .split('\n')
    .reduce((sum, line) => sum + Math.max(1, Math.ceil(line.length / columns)), 0)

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

// Copies each thinking block of the main conversation into the transcript as a
// notice row (type "system": the model never reads it), so the thinking summary
// is visible in the normal view. The stream itself is passed on unchanged.
export const register: Register = on => {
  // The texts of the reply summaries seen so far and not yet met in the stream.
  const replySummaries = new Set<string>()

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

  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'thoughts',
      description: 'Show long thinking rows in full, or fold them again',
    })

    return next(e)
  })

  on('command.run', { command: 'thoughts' }, async $ => {
    const wasOpen = await read($, isAllOpen)
    await update($, isAllOpen, () => !wasOpen)

    return {
      text: wasOpen
        ? 'Long thoughts are folded again.'
        : 'Long thoughts are shown in full.',
    }
  })

  on('turn.step', async function* ($, e, next) {
    if (e.agentId !== undefined) {
      return yield* next(e)
    }

    let openIndex = -1
    let text = ''

    const flush = async () => {
      const body = text.trim()
      text = ''
      openIndex = -1

      // Claude Code draws a reply summary itself: no second row for it.
      if (body === '' || replySummaries.delete(body)) {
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
        if (chunk.index !== openIndex && text !== '') {
          await flush()
        }

        openIndex = chunk.index
        text += chunk.text
      } else if (chunk.kind !== 'engine' && text !== '') {
        await flush()
      }

      yield chunk
    }

    if (text !== '') {
      await flush()
    }
  })

  on('ui.render', { plugin: 'thoughts', component: 'note' }, async ($, e) => {
    const { Box, Button, Text } = $.ui.resolve(e)
    const body = typeof e.props.text === 'string' ? e.props.text : ''
    const columns = Math.max(20, (e.viewport?.columns ?? 100) - 4)
    const rows = countRows(body, columns)
    const isLong = rows > FOLD_ROWS + 1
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
    // A click flips one row; /thoughts flips them all.
    const isOpen = (await read($, flipped)) !== (await read($, isAllOpen))
    const canClick = e.viewport?.isFullscreen === true
    const hint = isOpen
      ? canClick
        ? 'click to fold'
        : '/thoughts to fold'
      : `… ${rows - FOLD_ROWS} more lines · ${canClick ? 'click' : '/thoughts'} to expand`

    // Folded, the paragraphs are joined, so no row of the preview is blank.
    const shown = isOpen ? body : body.replace(/\s*\n\s*/g, ' ')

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
                <Text dimColor italic maxLines={FOLD_ROWS}>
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
