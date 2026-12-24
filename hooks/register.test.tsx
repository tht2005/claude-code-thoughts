import { expect, mock, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'
import type { On, TurnStepChunk } from 'claude-code'

const think = (index: number, text: string): TurnStepChunk => ({ kind: 'thinking', index, text })
const tool = (index: number, id: string, name: string): TurnStepChunk => ({ kind: 'tool', index, id, name })
const say = (index: number, text: string): TurnStepChunk => ({ kind: 'text', index, text })

const group = (id: string, isActive = true) =>
  ({
    plugin: 'thoughts',
    surface: 'terminal',
    component: 'ToolGroup',
    requestId: id,
    props: {
      calls: [{ tool_use_id: id, tool: 'Bash', input: {}, isRunning: true, isErrored: false, isInterrupted: false }],
      isActive,
      isExpanded: false,
    },
  }) as const

// Runs one turn whose steps stream the given chunks, and hands back the texts
// of the rows the mod wrote and a look at the live block after each step.
const run = async ($: Engine, on: On, steps: TurnStepChunk[][], before?: () => Promise<unknown>) => {
  const session = mock.session(on)
  let step = 0
  on('turn.start', () => ({ turnId: 't1' }))
  on('turn.step', async function* () {
    const index = step++
    yield* steps[index] ?? []
    return { turnId: 't1', index, answer: '', toolUses: [], stopReason: 'end_turn', usage: null }
  })

  await before?.()

  const looks: string[] = []
  await $.turn.start({ text: 'go', turnId: 't1' })

  for (const index of steps.keys()) {
    for await (const _ of $.turn.step({ turnId: 't1', index, model: 'opus', messageCount: 1 })) {
      // The stream only has to run to its end.
    }

    const ui = await $.ui.mount(group('b1'))
    looks.push((await ui.findAll({ type: 'Text' })).map(t => t.text).join('|'))
    await ui.unmount()
  }

  const rows = session.appended().map(row => JSON.stringify(row.message.content))
  return { rows, looks }
}

test('a thought before a folded tool is shown above its block, with no row', async ($, on) => {
  const { rows, looks } = await run($, on, [[think(0, 'look first'), tool(1, 'b1', 'Bash')]])
  expect(rows.length).toBe(0)
  expect(looks[0]).toContain('look first')
})

test('the next thought replaces it, and written text takes it away', async ($, on) => {
  const { rows, looks } = await run($, on, [
    [think(0, 'first thought'), tool(1, 'b1', 'Bash')],
    [think(0, 'second thought'), tool(1, 'b2', 'Read')],
    [think(0, 'last thought'), say(1, 'done')],
  ])
  expect(rows.length).toBe(0)
  expect(looks[1]).toContain('second thought')
  expect(looks[1]).not.toContain('first thought')
  expect(looks[2]).not.toContain('thought')
})

test('the last thought comes back above the next block after written text', async ($, on) => {
  const { rows, looks } = await run($, on, [
    [think(0, 'old thought'), tool(1, 'b0', 'Bash')],
    [think(0, 'the plan'), say(1, 'Now I run it.')],
    [tool(0, 'b1', 'Bash')],
    [say(0, 'done')],
  ])
  expect(rows.length).toBe(0)
  expect(looks[1]).not.toContain('the plan')
  expect(looks[2]).toContain('the plan')
  expect(looks[2]).not.toContain('old thought')
  expect(looks[3]).not.toContain('the plan')
})

test('it comes back within one step too', async ($, on) => {
  const { rows, looks } = await run($, on, [
    [tool(0, 'b0', 'Bash')],
    [think(0, 'the plan'), say(1, 'Now I run it.'), tool(2, 'b1', 'Bash')],
  ])
  expect(rows.length).toBe(0)
  expect(looks[1]).toContain('the plan')
})

test('after a file edit the last thought comes back', async ($, on) => {
  const { rows, looks } = await run($, on, [
    [think(0, 'the plan'), tool(1, 'b0', 'Bash')],
    [tool(0, 'w1', 'Edit')],
    [tool(0, 'b1', 'Bash')],
  ])
  expect(rows.length).toBe(0)
  expect(looks[2]).toContain('the plan')
})

test('a thought with a row of its own does not come back', async ($, on) => {
  const { rows, looks } = await run($, on, [
    [think(0, 'held thought'), tool(1, 'b0', 'Bash')],
    [say(0, 'A word.')],
    [think(0, 'on my own'), say(1, 'Now I run it.'), tool(2, 'b1', 'Bash')],
  ])
  expect(rows.length).toBe(1)
  expect(rows[0]).toContain('on my own')
  expect(looks[2]).not.toContain('on my own')
  expect(looks[2]).not.toContain('held thought')
})

test('a thought that stands alone keeps a row', async ($, on) => {
  const { rows } = await run($, on, [[think(0, 'on my own'), say(1, 'answer')]])
  expect(rows.length).toBe(1)
  expect(rows[0]).toContain('on my own')
})

test('a thought before a file edit: a row alone, none after a block', async ($, on) => {
  const { rows } = await run($, on, [
    [think(0, 'edit alone'), tool(1, 'w1', 'Write')],
    [tool(0, 'b1', 'Bash')],
    [think(0, 'edit after block'), tool(1, 'w2', 'Edit')],
    [think(0, 'after the edit'), say(1, 'done')],
  ])
  expect(rows.length).toBe(2)
  expect(rows[0]).toContain('edit alone')
  expect(rows[1]).toContain('after the edit')
})

test('a reply summary gets no row, and ends the block', async ($, on) => {
  // The kind of the block stands at the start of its signature.
  const before = () => $.session.append({
    door: 'response',
    origin: { kind: 'model', model: 'opus' },
    uuid: 'u1',
    message: {
      type: 'assistant',
      content: [{ type: 'thinking', thinking: 'the summary', signature: 'CAEga2luZCBuYXJyYXRpb24gYmxvY2sgb25l' }],
    },
  })
  const { rows, looks } = await run($, on, [
    [tool(0, 'b1', 'Bash')],
    [think(0, 'the summary'), think(1, 'alone again'), say(2, 'done')],
  ], before)
  const own = rows.filter(row => !row.includes('signature'))
  expect(own.length).toBe(1)
  expect(own[0]).toContain('alone again')
  expect(looks[1]).not.toContain('summary')
})

// A step's items for `play`: a chunk of the stream, or something the test does
// at that point of it (store a row as Claude Code does, look at a value).
type Item = TurnStepChunk | (() => Promise<unknown>)

// Sets up one turn whose steps play the given items in order. `run` plays it;
// `session` reads the rows back.
const play = ($: Engine, on: On, steps: Item[][]) => {
  const session = mock.session(on)
  let step = 0
  on('turn.start', () => ({ turnId: 't1' }))
  on('turn.step', async function* () {
    const index = step++

    for (const item of steps[index] ?? []) {
      if (typeof item === 'function') {
        await item()
      } else {
        yield item
      }
    }

    return { turnId: 't1', index, answer: '', toolUses: [], stopReason: 'end_turn', usage: null }
  })

  const run = async () => {
    await $.turn.start({ text: 'go', turnId: 't1' })

    for (const index of steps.keys()) {
      for await (const _ of $.turn.step({ turnId: 't1', index, model: 'opus', messageCount: 1 })) {
        // The stream only has to run to its end.
      }
    }
  }

  return { session, run }
}

// Stores one complete block of the response, as Claude Code does at its end.
const stored = ($: Engine, uuid: string, block: { type: string; [field: string]: unknown }) => () =>
  $.session.append({
    door: 'response',
    origin: { kind: 'model', model: 'opus' },
    uuid,
    message: { type: 'assistant', content: [block] },
  })

const thought = (text: string) => ({ type: 'thinking', thinking: text, signature: 'c2lnbmVk' })

// The live block Claude Code opens for a thought: no call in it, and its id
// names the thought's row.
const thoughtBlock = (uuid: string) =>
  ({
    plugin: 'thoughts',
    surface: 'terminal',
    component: 'ToolGroup',
    requestId: `collapsed-${uuid}`,
    props: { calls: [], isActive: true, isExpanded: false },
  }) as const

// The texts the mod draws in the live block of the thought stored as `uuid`.
const blockTexts = async ($: Engine, uuid: string) => {
  const ui = await $.ui.mount(thoughtBlock(uuid))
  const texts = (await ui.findAll({ type: 'Text' })).map(t => t.text).join('|')
  await ui.unmount()
  return texts
}

// The id, at ui.render, of the row the mod wrote for a thought.
const rowOf = (session: ReturnType<typeof mock.session>, text: string) => {
  const row = session.appended().find(item => item.door !== 'response' && JSON.stringify(item.message).includes(text))
  return row === undefined ? '' : `row:${row.uuid}`
}

// Records each write of a row's moving mark: the row's id and the new value.
const markWrites = (on: On) => {
  const writes: string[] = []
  on('state.set', { plugin: 'thoughts', key: 'isMoving' }, ($, e, next) => {
    writes.push(`${e.id} ${String(e.value)}`)
    return next(e)
  })
  return writes
}

test('a thought alone: its live block is drawn as a line, with the thought in the row only', async ($, on) => {
  const { session, run } = play($, on, [[think(0, 'on my own'), stored($, 'u1', thought('on my own'))]])
  await run()

  expect(rowOf(session, 'on my own')).not.toBe('')
  expect(await blockTexts($, 'u1')).toBe('Thinking…')
  // A block that is not this thought's own is left to Claude Code.
  expect(await blockTexts($, 'u9')).toBe('')
})

test('the mark of the row moves until the row after the thought is complete', async ($, on) => {
  const writes = markWrites(on)
  const seen: string[] = []
  const { session, run } = play($, on, [
    [
      think(0, 'on my own'),
      stored($, 'u1', thought('on my own')),
      tool(1, 'w1', 'Write'),
      async () => seen.push(`edit begins: ${writes.join(', ')}`),
      stored($, 'u2', { type: 'tool_use', id: 'w1', name: 'Write', input: {} }),
      async () => seen.push(`edit complete: ${writes.join(', ')}`),
    ],
  ])
  await run()

  const row = rowOf(session, 'on my own')
  expect(row).not.toBe('')
  expect(seen).toEqual([`edit begins: ${row} true`, `edit complete: ${row} true, ${row} false`])
})

test('before written text the mark of the row stands still', async ($, on) => {
  const writes = markWrites(on)
  const { session, run } = play($, on, [
    [think(0, 'on my own'), stored($, 'u1', thought('on my own')), say(1, 'answer')],
  ])
  await run()

  expect(rowOf(session, 'on my own')).not.toBe('')
  expect(writes).toEqual([])
})

test('before a folded tool the thought stands above the line until the call joins the block', async ($, on) => {
  const { session, run } = play($, on, [
    [think(0, 'the plan'), stored($, 'u1', thought('the plan')), tool(1, 'b1', 'Bash')],
  ])
  await run()

  expect(rowOf(session, 'the plan')).toBe('')
  expect(await blockTexts($, 'u1')).toBe('the plan|Thinking…')
})

test('with a tool block open, a thought takes no block of its own', async ($, on) => {
  const { session, run } = play($, on, [
    [tool(0, 'b1', 'Bash'), stored($, 'u1', { type: 'tool_use', id: 'b1', name: 'Bash', input: {} })],
    [think(0, 'in the block'), stored($, 'u2', thought('in the block')), tool(1, 'b2', 'Read')],
  ])
  await run()

  expect(rowOf(session, 'in the block')).toBe('')
  expect(await blockTexts($, 'u2')).toBe('')
})

// The Text elements of the live block after one step that thinks `text` and
// then starts a shell command.
const popupTexts = async ($: Engine, on: On, text: string) => {
  const { looks } = await run($, on, [[think(0, text), tool(1, 'b1', 'Bash')]])
  return (looks[0] ?? '').split('|')
}

test('inline code and bold in a thought are drawn without their marks', async ($, on) => {
  const texts = await popupTexts($, on, 'I run `ls -la` and **stop** there')

  // The code and the bold part are elements of their own inside the thought.
  expect(texts).toContain('ls -la')
  expect(texts).toContain('stop')
  expect(texts.some(text => text.includes('`') || text.includes('*'))).toBe(false)
  expect(texts.some(text => text.includes('I run ls -la and stop there'))).toBe(true)
})

test('a mark with no partner stays as typed', async ($, on) => {
  const texts = await popupTexts($, on, 'the file `make_jobs.py is 2 * 3 ** 4 long')

  expect(texts.some(text => text.includes('the file `make_jobs.py is 2 * 3 ** 4 long'))).toBe(true)
})

test('the row of a thought colours its marks too', async $ => {
  const tree = JSON.stringify(
    await $.ui.render({
      plugin: 'thoughts',
      surface: 'terminal',
      component: 'note',
      requestId: 'row:n1',
      props: { text: 'I read `README.md` **twice**' },
    } as unknown as Parameters<Engine['ui']['render']>[0]),
  )

  expect(tree).toContain('"README.md"')
  expect(tree).toContain('"twice"')
  expect(tree.includes('`') || tree.includes('**')).toBe(false)
})

test('text that only looks like a mark stays as typed', async ($, on) => {
  const texts = await popupTexts($, on, 'I keep `__file__` aside: __pycache__ stays, x_{i+1} = a*b, 2 * 3 ** 4, and *.py or *.md files')

  expect(
    texts.some(text => text.includes('I keep __file__ aside: __pycache__ stays, x_{i+1} = a*b, 2 * 3 ** 4, and *.py or *.md files')),
  ).toBe(true)
})

test('emphasis, strike and a link are drawn without their marks', async ($, on) => {
  const texts = await popupTexts($, on, 'the *absorbs all* rival, ~~old~~ new, see [the page](https://example.com/a)')

  expect(texts).toContain('absorbs all')
  expect(texts).toContain('old')
  expect(texts.some(text => text.includes('the absorbs all rival, old new, see the page (https://example.com/a)'))).toBe(true)
})

test('a heading and a fenced block are drawn without their marks, joined or not', async ($, on) => {
  const text = '## The plan\nI run this:\n```\nls -la\ncat a.txt\n```\nThen I stop.'
  const texts = await popupTexts($, on, text)

  // Above a tool block the lines are joined.
  expect(texts.some(found => found.includes('The plan I run this: ls -la cat a.txt Then I stop.'))).toBe(true)

  // In a row of its own the lines stay.
  const tree = JSON.stringify(
    await $.ui.render({
      plugin: 'thoughts',
      surface: 'terminal',
      component: 'note',
      requestId: 'row:n2',
      props: { text },
    } as unknown as Parameters<Engine['ui']['render']>[0]),
  )

  expect(tree).toContain('"The plan"')
  expect(tree).toContain('"ls -la"')
  expect(tree).toContain('"cat a.txt"')
  expect(tree.includes('```') || tree.includes('##')).toBe(false)
})
