import { expect, mock, test } from 'claude-code/testing'

import type { Crew } from '../types'

const BAND = {
  plugin: 'crab-crew',
  component: 'AbovePrompt',
  props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 30, bodyColumns: 100, scroll: { offset: 0, bodyRows: 30 }, view: {} },
} as const

const PANE = {
  plugin: 'crab-crew',
  component: 'Pane',
  requestId: 'crab-crew',
  props: { title: 'crew', isFocused: false, bodyColumns: 80, placement: 'dock', scroll: { offset: 0, bodyRows: 40 }, view: {} },
} as const

const T0 = 1_000_000
const CREW: Crew = {
  now: T0 + 95_000,
  hidden: [],
  sessions: [
    { id: 'local_a', kind: 'session', title: 'SIS-802: байты фото снимаются один раз', short: 'байты фото снимаются', activity: 'code', isRunning: true, startedAt: T0, model: 'claude-opus-5-5', effort: 'high', context: 140_000, thought: 'Переношу снятие байтов в фасад', branch: 'claude/sis-802', worktree: 'sis-802-photo' },
    { id: 'local_b', kind: 'session', title: 'SIS-773: токен админки', short: 'токен админки', activity: 'ask', isRunning: false, startedAt: T0 + 5_000 },
  ],
  agents: [
    { id: 'ag1', kind: 'agent', title: 'Find deck filters', short: 'Find deck filters', activity: 'done', isRunning: false, startedAt: T0, endedAt: T0 + 42_000, agentType: 'Explore', tokens: 84_000, steps: 7 },
  ],
}

// A state store that versions its writes, as the engine's does, one value per key.
const RANK: Record<string, number> = { ask: 0, error: 1, done: 3 }
const castOf = (c: Crew) =>
  [...c.sessions, ...c.agents]
    .sort((a, b) => (RANK[a.activity] ?? 2) - (RANK[b.activity] ?? 2) || a.startedAt - b.startedAt)
    .map(m => ({ id: m.id, kind: m.kind, short: m.short, activity: m.activity, isRunning: m.isRunning }))
function store(on: any, initial: Crew, isParent = false) {
  const shapes: Record<string, string> = { crew: 'crew-3', cast: 'cast-1', clock: 'clock-1', doneOpen: 'done-open-1', parent: 'parent-1' }
  const values: Record<string, unknown> = { crew: initial, cast: castOf(initial), clock: initial.now, doneOpen: false, parent: isParent }
  const box = {
    version: 1,
    get value() {
      return values.crew as Crew
    },
  }
  on('state.get', (_: unknown, e: { key: string }) => ({ value: { value: { shape: shapes[e.key], value: values[e.key] }, version: box.version } }))
  on('state.set', (_: unknown, e: { key: string; value: { value: unknown } }) => {
    values[e.key] = e.value.value
    box.version += 1
    return { value: { isSet: true, version: box.version } }
  })
  return box
}

// The side pane as the engine keeps it: open, close, and the list of what is open.
function panes(on: any) {
  const open = new Set<string>()
  on('ui.open', (_: unknown, e: { id: string }) => (open.add(e.id), { value: { isPlaced: true } }))
  on('ui.close', (_: unknown, e: { id: string }) => (open.delete(e.id), { value: undefined }))
  on('ui.panes', () => ({ value: [...open].map(id => ({ id, title: id, isShown: true, isFocused: false, isPlaced: true })) }))
  return open
}

async function start($: any, on: any) {
  on('session.start', (_: unknown, e: { cwd: string }) => ({ cwd: e.cwd }))
  on('clock.every', () => ({ value: undefined }))
  on('clock.now', () => ({ value: T0 + 95_000 }))
  on('env.get', () => ({ value: undefined }))
  on('settings.read', () => ({ value: {} }))
  on('ui.log', () => ({ value: undefined }))
  on('process.run', () => ({ value: { exitCode: 1, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
}

test('the band is one line: the parade and a summary that opens and closes the side pane', { options: { language: 'ru' } }, async ($, on) => {
  store(on, CREW)
  const open = panes(on)
  await start($, on)

  for (const surface of ['terminal', 'desktop'] as const) {
    const band = await $.ui.mount({ ...BAND, surface })
    const summary = await band.find({ key: 'crew' })
    expect(summary?.text).toBe('2 исполнителя · 1 работает · 1 подагент ›')
    if (surface === 'desktop') {
      // Urgent first: the one waiting on you leads the parade.
      const parade = (await band.findAll({ type: 'Svg' }))[0]
      expect(String(parade?.props.alt)).toMatch(/^токен админки: ждёт ответа, байты фото снимаются: пишет код, 1 подагент: готово$/)
    } else {
      expect(await band.find({ type: 'Text', text: /❓ ⌨ ✓/ })).toBeDefined()
    }
    await band.press({ key: 'crew' })
    expect(open.has('crab-crew')).toBe(true)
    await band.press({ key: 'crew' })
    expect(open.has('crab-crew')).toBe(false)
    await band.unmount()
  }
})

test('the count of who waits for you opens the first of them in one press', { options: { language: 'ru' } }, async ($, on) => {
  store(on, CREW)
  const calls: unknown[] = []
  on('mcp.call', (_: unknown, e: unknown) => (calls.push(e), { value: { isError: false, content: [{ type: 'text', text: 'ok' }] } }))
  await start($, on)
  const band = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect((await band.find({ key: 'ask' }))?.text).toBe('1 ждёт тебя ›')
  await band.press({ key: 'ask' })
  expect(calls).toContainEqual(expect.objectContaining({ tool: 'open_session_in', args: { session_id: 'local_b', target: 'focus' } }))
  await band.unmount()
})

test('with no one waiting for you there is no such button', async ($, on) => {
  store(on, { ...CREW, sessions: [CREW.sessions[0]!] })
  await start($, on)
  const band = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await band.find({ key: 'ask' })).toBeUndefined()
  await band.unmount()
})

test('the side pane shows every card, the one waiting on you first, finished subagents folded last', { options: { language: 'ru' } }, async ($, on) => {
  store(on, CREW)
  await start($, on)

  const pane = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const cards = (await pane.findAll({ type: 'Svg' })).map(e => String(e.props.source))
  expect(cards).toHaveLength(2)
  expect(cards[0]).toContain('SIS-773')
  for (const fact of ['Переношу снятие байтов', 'Opus 5.5', 'высокое', 'пишет код · 1:35', '140k из 1M', 'claude/sis-802', 'sis-802-photo']) expect(cards[1]).toContain(fact)
  expect((await pane.find({ key: 'done' }))?.text).toBe('Готово: 1 ›')
  await pane.press({ key: 'done' })
  await pane.unmount()
  // The stub store does not redraw a mounted pane: mount it again to see the write.
  const open = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const opened = (await open.findAll({ type: 'Svg' })).map(e => String(e.props.source))
  expect(opened).toHaveLength(3)
  expect(opened[2]).toContain('Find deck filters')
  expect((await open.find({ key: 'done' }))?.text).toBe('Готово: 1 ⌄')
  await open.press({ key: 'done' })
  await open.unmount()
})

test('a card opens its session in the main pane, or its subagent\'s transcript', { options: { language: 'ru' } }, async ($, on) => {
  store(on, CREW)
  const calls: unknown[] = []
  on('mcp.call', (_: unknown, e: unknown) => (calls.push(e), { value: { isError: false, content: [{ type: 'text', text: 'ok' }] } }))
  on('ui.view', (_: unknown, e: unknown) => (calls.push(e), { value: {} }))
  await start($, on)
  const pane = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect((await pane.find({ key: 'go:local_a' }))?.text).toBe('Открыть сессию ›')
  expect(String((await pane.findAll({ type: 'Svg' }))[1]?.props.alt)).toBe('SIS-802: байты фото снимаются один раз. пишет код · 1:35. Переношу снятие байтов в фасад. модель: Opus 5.5, высокое. контекст: 140k из 1M. ветка: claude/sis-802. worktree: sis-802-photo')
  await pane.press({ key: 'go:local_a' })
  expect(calls).toContainEqual(expect.objectContaining({ server: 'ccd_window', tool: 'open_session_in', args: { session_id: 'local_a', target: 'focus' } }))
  await pane.press({ key: 'done' })
  await pane.unmount()
  const open = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect((await open.find({ key: 'go:ag1' }))?.text).toBe('В задачах ›')
  await open.press({ key: 'go:ag1' })
  expect(calls).toContainEqual(expect.objectContaining({ server: 'ccd_view', tool: 'show_pane', args: { pane: 'tasks' } }))
  await open.unmount()
  const term = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await term.press({ key: 'go:ag1' })
  expect(calls).toContainEqual({ agentId: 'ag1' })
  await term.unmount()

  const text = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect(await text.find({ type: 'Text', text: /Opus 5\.5 ■■■□□ высокое/ })).toBeDefined()
  await text.unmount()
})

test('a pane with no one at work says so', { options: { language: 'en' } }, async ($, on) => {
  store(on, { ...CREW, sessions: [], agents: [] })
  const pane = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect((await pane.find({ type: 'Text' }))?.text).toMatch(/No one is at work/)
  await pane.unmount()
})

test('with no one started the band is left to the engine', async ($, on) => {
  on('ui.render', ($e: any, e: any) => {
    const { Text } = $e.ui.resolve(e)
    return <Text>engine</Text>
  })
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect((await ui.find({ type: 'Text' }))?.text).toBe('engine')
  await ui.unmount()
})

test('a spawned subagent joins the parade and turns done when its turn ends', async ($, on) => {
  on('agent.spawn', () => ({ model: 'claude-haiku-5-5', agentId: 'x1' }))
  on('clock.now', () => ({ value: T0 }))
  on('turn.complete', () => ({ text: '' }))
  await $.agent.spawn({ tool_use_id: 't', prompt: 'p', description: 'Find deck filters', subagentType: 'Explore', provider: 'anthropic', parentModel: 'claude-opus-5-5' } as never)
  let band = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(String((await band.findAll({ type: 'Svg' }))[0]?.props.alt)).toMatch(/Find deck filters: researching/)
  await band.unmount()
  await $.turn.complete({ agentId: 'x1', reason: 'answer', answer: 'Found them in DeckFilters.tsx', text: '', turnId: 't' } as never)
  band = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(String((await band.findAll({ type: 'Svg' }))[0]?.props.alt)).toBe('1 subagent: done')
  await band.unmount()
  const pane = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await pane.press({ key: 'done' })
  expect((await pane.findAll({ type: 'Svg' })).some(e => String(e.props.source).includes('Found them in DeckFilters'))).toBe(true)
  await pane.unmount()
})

test('the finished fold by kind: one big crab with a count for sessions, one small for subagents', { options: { language: 'en' } }, async ($, on) => {
  const done = (id: string) => ({ ...CREW.agents[0]!, id, title: id, short: id })
  const doneSession = (id: string) => ({ ...CREW.sessions[0]!, id, short: id, activity: 'done' as const, isRunning: false })
  store(on, { ...CREW, sessions: [CREW.sessions[0]!, doneSession('s1'), doneSession('s2')], agents: [done('a1'), done('a2'), done('a3')] })
  await start($, on)
  const band = await $.ui.mount({ ...BAND, surface: 'desktop' })
  const parade = (await band.findAll({ type: 'Svg' }))[0]
  expect(String(parade?.props.alt)).toBe('байты фото снимаются: writing code, 2 sessions: done, 3 subagents: done')
  const moving = String(parade?.props.source).split('<g class="still">')[0] ?? ''
  expect(moving).toContain('×2')
  expect(moving).toContain('×3')
  expect(moving.match(/<svg x=/g)).toHaveLength(3)
  // A session is a full-size crab, the subagents a small one drawn on its own grid.
  expect(moving).toMatch(/<svg x="44" y="0" width="48" height="32" viewBox="-1 -4 24 16".*<svg x="118" y="8" width="36" height="24" viewBox="-1 -4 18 12"/)
  await band.unmount()

  // The pane folds the finished of both kinds into one line.
  const pane = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect((await pane.find({ key: 'done' }))?.text).toBe('Done: 5 ›')
  expect((await pane.findAll({ type: 'Svg' })).length).toBe(1)
  await pane.unmount()
})

test('a refused switch says what to do about it', { options: { language: 'ru' } }, async ($, on) => {
  store(on, CREW)
  const toasts: unknown[] = []
  on('ui.toast', (_: unknown, e: unknown) => (toasts.push(e), { value: undefined }))
  on('mcp.call', () => ({ value: { isError: true, content: [{ type: 'text', text: "Refused while the user's cursor is in a text field." }] } }))
  await start($, on)
  const pane = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await pane.press({ key: 'go:local_a' })
  expect(JSON.stringify(toasts)).toContain("Не открылось: Refused while the user's cursor is in a text field. Убери курсор из поля ввода и нажми ещё раз.")
  await pane.unmount()
})

// Every `$.mcp.call` runs the tool hooks of the whole setup, so the timer must never make one.
async function startWithClock($: any, on: any) {
  const clock = mock.clock(on, { now: T0 })
  on('session.start', (_: unknown, e: { cwd: string }) => ({ cwd: e.cwd }))
  on('env.get', (_: unknown, e: { name: string }) => ({ value: e.name === 'HOME' ? '/home' : undefined }))
  on('settings.read', () => ({ value: {} }))
  on('ui.log', () => ({ value: undefined }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  return clock
}

const answer = (v: unknown) => ({ value: { isError: false, content: [{ type: 'text', text: JSON.stringify(v) }] } })

test('a session asks the app as it starts and as each of its turns ends, never on the timer', async ($, on) => {
  store(on, { ...CREW, sessions: [] })
  const calls: { tool: string }[] = []
  on('mcp.call', (_: unknown, e: { tool: string }) => (calls.push(e), answer(e.tool === 'list_sessions' ? [] : { sessionId: 'local_self' })))
  on('turn.complete', () => ({ text: '' }))
  const clock = await startWithClock($, on)
  await clock.settle()
  expect(calls.map(c => c.tool)).toEqual(['get_session', 'list_sessions'])
  calls.length = 0
  await clock.advance(10 * 60_000)
  expect(calls).toEqual([])
  await $.turn.complete({ reason: 'answer', answer: 'ok', text: '', turnId: 't' } as never)
  await clock.settle()
  expect(calls.map(c => c.tool)).toEqual(['list_sessions'])
})

test('the app not answering at start is tried again at the next turn end', async ($, on) => {
  const box = store(on, { ...CREW, sessions: [], agents: [] })
  let isUp = false
  on('mcp.call', (_: unknown, e: { tool: string; args: { session_id?: string } }) => {
    if (!isUp) throw new Error('ccd_session_mgmt is not connected')
    return answer(e.tool === 'list_sessions' ? [{ sessionId: 'local_c', title: 'SIS-3: child', startedBy: 'local_self', isRunning: true }] : e.args.session_id === 'self' ? { sessionId: 'local_self' } : { cwd: '/w' })
  })
  on('fs.list', () => ({ value: [] }))
  on('turn.complete', () => ({ text: '' }))
  const clock = await startWithClock($, on)
  await clock.settle()
  expect(box.value.sessions).toEqual([])
  isUp = true
  await $.turn.complete({ reason: 'answer', answer: 'ok', text: '', turnId: 't' } as never)
  await clock.settle()
  expect(box.value.sessions.map(m => m.id)).toEqual(['local_c'])
})

test('a child started in a turn shows up as that turn ends, with no step seen', async ($, on) => {
  const box = store(on, { ...CREW, sessions: [], agents: [] })
  let children: unknown[] = []
  on('mcp.call', (_: unknown, e: { tool: string; args: { session_id?: string } }) =>
    answer(e.tool === 'list_sessions' ? children : e.args.session_id === 'self' ? { sessionId: 'local_self' } : { cwd: '/w' }))
  on('fs.list', () => ({ value: [] }))
  on('turn.complete', () => ({ text: '' }))
  const clock = await startWithClock($, on)
  await clock.settle()
  expect(box.value.sessions).toEqual([])
  children = [{ sessionId: 'local_c', title: 'SIS-2: child', startedBy: 'local_self', isRunning: true }]
  await $.turn.complete({ reason: 'answer', answer: 'ok', text: '', turnId: 't' } as never)
  await clock.settle()
  expect(box.value.sessions.map(m => m.id)).toEqual(['local_c'])
})

test('children started before this start (or this version) show up as the session starts', async ($, on) => {
  const box = store(on, { ...CREW, sessions: [], agents: [] })
  on('mcp.call', (_: unknown, e: { tool: string; args: { session_id?: string } }) =>
    answer(e.tool === 'list_sessions' ? [{ sessionId: 'local_c', title: 'SIS-1: child', startedBy: 'local_self', isRunning: true }] : e.args.session_id === 'self' ? { sessionId: 'local_self' } : { cwd: '/w' }))
  on('fs.list', () => ({ value: [] }))
  const clock = await startWithClock($, on)
  await clock.settle()
  expect(box.value.sessions.map(m => m.id)).toEqual(['local_c'])
})

test('a parent asks the app as its turn ends, then follows the child from its transcript alone', async ($, on) => {
  const box = store(on, { ...CREW, sessions: [], agents: [] }, true)
  const calls: { tool: string }[] = []
  const json = (v: unknown) => ({ value: { isError: false, content: [{ type: 'text', text: JSON.stringify(v) }] } })
  on('mcp.call', (_: unknown, e: { tool: string; args: { session_id?: string } }) => {
    calls.push(e)
    if (e.tool === 'list_sessions') return json([{ sessionId: 'local_c', title: 'SIS-1: child', startedBy: 'local_self', isRunning: true }])
    return json(e.args.session_id === 'self' ? { sessionId: 'local_self' } : { cwd: '/w' })
  })
  on('turn.complete', () => ({ text: '' }))
  on('fs.list', () => ({ value: [{ name: 't.jsonl', kind: 'file', mtimeMs: 5, isLink: false, size: 1 }] }))
  const tails: unknown[] = []
  const answer = JSON.stringify({ type: 'assistant', message: { model: 'claude-sonnet-5-5', stop_reason: 'end_turn', content: [{ type: 'text', text: 'Done.' }] } })
  on('process.run', (_: unknown, e: { argv: readonly string[] }) => (e.argv[0] === 'tail' && tails.push(e), { value: { exitCode: 0, stdout: answer, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }))
  const clock = await startWithClock($, on)

  // A parent already: it asked once as the session started.
  await clock.settle()
  expect(calls.map(c => c.tool)).toEqual(['get_session', 'list_sessions', 'get_session'])
  calls.length = 0
  await $.turn.complete({ reason: 'answer', answer: 'ok', text: '', turnId: 't' } as never)
  await clock.settle()
  expect(calls.map(c => c.tool)).toEqual(['list_sessions'])
  expect(box.value.sessions.map(m => m.id)).toEqual(['local_c'])

  await clock.advance(10 * 60_000)
  expect(calls).toHaveLength(1)
  // The transcript did not change after the first look: read once.
  expect(tails).toHaveLength(1)
  // Its last row is an answer with no tool waiting: the child is done.
  expect(box.value.sessions[0]?.activity).toBe('done')
})

test('a child whose turn is over keeps working in the parade until its background agent reports', async ($, on) => {
  const box = store(on, { ...CREW, sessions: [], agents: [] }, true)
  on('mcp.call', (_: unknown, e: { tool: string; args: { session_id?: string } }) =>
    // The app says the child is not running: its turn is over.
    answer(e.tool === 'list_sessions' ? [{ sessionId: 'local_c', title: 'SIS-1: child', startedBy: 'local_self', isRunning: false }] : e.args.session_id === 'self' ? { sessionId: 'local_self' } : { cwd: '/w' }))
  const row = (o: unknown) => JSON.stringify(o) + '\n'
  const said = (text: string) => row({ type: 'assistant', message: { model: 'claude-sonnet-5-5', stop_reason: 'end_turn', content: [{ type: 'text', text }] } })
  const launch = row({ type: 'user', message: { content: [] }, toolUseResult: { status: 'async_launched', agentId: 'bg' } })
  // The launch is far behind the tail.
  let file = launch + said('x'.repeat(100_000)) + said('Started.')
  let mtimeMs = 1
  on('fs.list', () => ({ value: [{ name: 't.jsonl', kind: 'file', mtimeMs, isLink: false, size: file.length }] }))
  on('process.run', (_: unknown, e: { argv: readonly string[] }) => {
    const stdout = e.argv[0] === 'grep'
      ? file.split('\n').filter(l => new RegExp(e.argv[2] ?? '').test(l)).join('\n')
      : e.argv[0] === 'tail' ? file.slice(Number(e.argv[2]) - 1) : ''
    return { value: { exitCode: 0, stdout, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
  const clock = await startWithClock($, on)
  await clock.settle()
  expect(box.value.sessions[0]).toMatchObject({ activity: 'wait', isRunning: true })
  await clock.advance(60_000)
  expect(box.value.sessions[0]).toMatchObject({ activity: 'wait', isRunning: true })

  // The report, then more than a tail's worth of rows before the next look.
  file += row({ type: 'user', message: { content: '<task-notification>\n<task-id>bg</task-id>\n<status>completed</status>\n</task-notification>' } }) + said('y'.repeat(100_000)) + said('All done.')
  mtimeMs = 2
  await clock.advance(10_000)
  expect(box.value.sessions[0]).toMatchObject({ activity: 'done', isRunning: false })
})

// Children the app lists, each stopped or running as `running` says; a sync runs as each of this session's turns ends.
async function crewAtWork($: any, on: any, running: Record<string, boolean>, notify: () => unknown) {
  store(on, { ...CREW, sessions: [], agents: [] })
  const notices: { text: string; title?: string }[] = []
  const toasts: { text: string }[] = []
  on('mcp.call', (_: unknown, e: { tool: string; args: { session_id?: string } }) =>
    answer(e.tool === 'list_sessions'
      ? Object.entries(running).map(([id, isRunning]) => ({ sessionId: id, title: `Task ${id}`, startedBy: 'local_self', isRunning }))
      : e.args.session_id === 'self' ? { sessionId: 'local_self' } : { cwd: '/w' }))
  on('fs.list', () => ({ value: [] }))
  on('turn.complete', () => ({ text: '' }))
  on('ui.notify', (_: unknown, e: { text: string }) => (notices.push(e), notify()))
  on('ui.toast', (_: unknown, e: { text: string }) => (toasts.push(e), { value: undefined }))
  const clock = await startWithClock($, on)
  await clock.settle()
  const sync = async () => {
    await $.turn.complete({ reason: 'answer', answer: 'ok', text: '', turnId: 't' } as never)
    await clock.settle()
  }
  return { notices, toasts, sync }
}
const SENT = () => ({ value: { isSent: true, channel: 'client' } })

test('one notification when the last of the crew is done, and none again until they work again', { options: { language: 'en' } }, async ($, on) => {
  const running: Record<string, boolean> = { a: true, b: true, old: false }
  const { notices, toasts, sync } = await crewAtWork($, on, running, SENT)
  running.a = false
  await sync()
  expect(notices).toEqual([])
  running.b = false
  await sync()
  // The session done before they started is no part of it.
  expect(notices).toEqual([expect.objectContaining({ title: 'The crew is done: 2 sessions', text: 'Task a, Task b' })])
  await sync()
  // One session back at work alone is no crew.
  running.a = true
  await sync()
  running.a = false
  await sync()
  expect(notices).toHaveLength(1)
  expect(toasts).toEqual([])
})

test('archiving the last one at work is not the crew finishing', async ($, on) => {
  const running: Record<string, boolean> = { a: true, b: true, c: true }
  const { notices, sync } = await crewAtWork($, on, running, SENT)
  running.a = running.b = false
  await sync()
  delete running.c
  await sync()
  expect(notices).toEqual([])
})

test('where no notification can be sent, a toast says it', { options: { language: 'en' } }, async ($, on) => {
  const running: Record<string, boolean> = { a: true, b: true }
  const { toasts, sync } = await crewAtWork($, on, running, () => ({ value: { isSent: false, reason: 'no-channel' } }))
  running.a = running.b = false
  await sync()
  expect(toasts.map(x => x.text)).toEqual(['The crew is done: 2 sessions. Task a, Task b'])
})

test('with notify off nothing is said', { options: { notify: false } }, async ($, on) => {
  const running: Record<string, boolean> = { a: true, b: true }
  const { notices, toasts, sync } = await crewAtWork($, on, running, SENT)
  running.a = running.b = false
  await sync()
  expect([...notices, ...toasts]).toEqual([])
})
