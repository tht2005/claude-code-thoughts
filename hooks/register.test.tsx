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
