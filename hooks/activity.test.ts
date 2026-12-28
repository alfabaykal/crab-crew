import { expect, test } from 'claude-code/testing'

import { BACKGROUND_ROWS, classifyTool, modelName, projectSlug, readTail, sessionActivity, shortName, STRINGS } from './activity'

test('tool calls map to a kind of work, never to the command itself', () => {
  expect(classifyTool('Read', { file_path: '/x' })).toBe('research')
  expect(classifyTool('Grep', {})).toBe('research')
  expect(classifyTool('Edit', {})).toBe('code')
  expect(classifyTool('Bash', { command: 'pnpm vitest run src/a.test.ts' })).toBe('tests')
  expect(classifyTool('Bash', { command: 'mvn -q clean verify -pl apps/chat -am' })).toBe('tests')
  expect(classifyTool('Bash', { command: 'mvn -q package -DskipTests' })).toBe('build')
  expect(classifyTool('Bash', { command: 'git push origin HEAD:main' })).toBe('build')
  expect(classifyTool('Bash', { command: "perl -e 'select(undef,undef,undef,240)'; echo waited" })).toBe('wait')
  expect(classifyTool('Bash', { command: 'ls -la' })).toBe('research')
  expect(classifyTool('Bash', { command: 'grep -rn "export" hooks' })).toBe('research')
  expect(classifyTool('Bash', { command: 'cd /x && git log --oneline -5' })).toBe('research')
  expect(classifyTool('Bash', { command: 'python3 scripts/fix.py' })).toBe('code')
  expect(classifyTool('Skill', { skill: 'code-review' })).toBe('review')
  expect(classifyTool('AskUserQuestion', {})).toBe('ask')
  expect(classifyTool('mcp__ccd_turn__wrap_up', { blocked: true })).toBe('ask')
  expect(classifyTool('mcp__ccd_turn__wrap_up', { recap: 'x' })).toBe('research')
  expect(classifyTool('ScheduleWakeup', {})).toBe('wait')
})

const line = (o: unknown) => JSON.stringify(o)
const assistant = (content: { type: string; [field: string]: unknown }[], usage?: Record<string, number>, stop_reason: string | null = content.some(b => b.type === 'tool_use') ? 'tool_use' : 'end_turn') =>
  line({ type: 'assistant', message: { model: 'claude-sonnet-5-5', content, usage, stop_reason } })
const result = (id: string) => line({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: id }] } })

test('the tail of a transcript gives the last call, the last words and the context', () => {
  const text = [
    '{"cut off half a line',
    assistant([{ type: 'text', text: 'Зависимости **установлены**; запускаю тесты' }, { type: 'tool_use', id: 't1', name: 'Bash', input: { command: 'pnpm vitest run' } }], {
      input_tokens: 10, cache_read_input_tokens: 90_000, cache_creation_input_tokens: 5_000, output_tokens: 1_000,
    }),
  ].join('\n')
  const facts = readTail(text)
  expect(facts.thought).toBe('Зависимости установлены; запускаю тесты')
  expect(facts.lastTool?.name).toBe('Bash')
  expect(facts.hasPendingTool).toBe(true)
  expect(facts.context).toBe(96_010)
  expect(facts.model).toBe('claude-sonnet-5-5')
  expect(sessionActivity(true, facts)).toBe('tests')
  expect(readTail(text + '\n' + result('t1')).hasPendingTool).toBe(false)
})

test('a stopped session is done, unless it stopped on a question', () => {
  const asked = readTail(assistant([{ type: 'tool_use', id: 'q', name: 'AskUserQuestion', input: {} }]))
  expect(sessionActivity(false, asked)).toBe('ask')
  const blocked = readTail(assistant([{ type: 'tool_use', id: 'w', name: 'mcp__ccd_turn__wrap_up', input: { blocked: true } }]) + '\n' + result('w'))
  expect(sessionActivity(false, blocked)).toBe('ask')
  const finished = readTail(assistant([{ type: 'text', text: 'Готово' }]))
  expect(sessionActivity(false, finished)).toBe('done')
})

test('a thought or a text written ahead of its tool call is not the end of the turn', () => {
  expect(readTail(assistant([{ type: 'thinking' }], undefined, 'tool_use')).isIdle).toBe(false)
  expect(readTail(assistant([{ type: 'text', text: 'Запускаю тесты' }], undefined, 'tool_use')).isIdle).toBe(false)
  expect(readTail(assistant([{ type: 'text' }], undefined, 'end_turn')).isIdle).toBe(true)
  // A row that does not say how the answer stopped leaves the question open.
  expect(readTail(assistant([{ type: 'text' }], undefined, null)).isIdle).toBeUndefined()
})

const outcome = (toolUseResult: unknown) => line({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'x' }] }, toolUseResult })
const notice = (id: string, status?: string) =>
  line({ type: 'user', message: { content: `<task-notification>\n<task-id>${id}</task-id>\n${status ? `<status>${status}</status>` : '<event>line</event>'}\n</task-notification>` } })
const started = assistant([{ type: 'text' }])

test('a session whose turn is over waits while its background work runs, and is done once all of it ended', () => {
  const launched = [
    outcome({ stdout: '', backgroundTaskId: 'cmd' }),
    outcome({ isAsync: true, status: 'async_launched', agentId: 'agent' }),
    outcome({ taskId: 'monitor', timeoutMs: 0, persistent: true }),
    // A to-do item is no background work.
    outcome({ success: true, taskId: '1', updatedFields: ['status'] }),
    started,
  ]
  const waiting = readTail(launched.join('\n'))
  expect(waiting.background).toEqual(['cmd', 'agent', 'monitor'])
  expect(sessionActivity(true, waiting)).toBe('wait')

  const some = readTail([notice('agent', 'completed'), notice('monitor'), notice('cmd', 'failed'), started].join('\n'), waiting.background)
  expect(some.background).toEqual(['monitor'])
  expect(sessionActivity(true, some)).toBe('wait')

  const all = readTail([outcome({ message: 'Stopped', task_id: 'monitor', task_type: 'local_bash' }), started].join('\n'), some.background)
  expect(all.background).toEqual([])
  expect(sessionActivity(false, all)).toBe('done')
})

test('a report that comes in the middle of a turn, written as a queue row alone, ends its task', () => {
  const queued = line({ type: 'queue-operation', operation: 'enqueue', content: '<task-notification>\n<task-id>cmd</task-id>\n<status>completed</status>\n</task-notification>' })
  const facts = readTail([outcome({ backgroundTaskId: 'cmd' }), queued, started].join('\n'))
  expect(facts.background).toEqual([])
  expect(sessionActivity(false, facts)).toBe('done')
})

test('the rows picked out of the whole transcript are the ones that start or end background work', () => {
  const picked = new RegExp(BACKGROUND_ROWS)
  for (const row of [
    outcome({ backgroundTaskId: 'a' }), outcome({ status: 'async_launched', agentId: 'a' }), outcome({ status: 'remote_launched', taskId: 'a' }),
    outcome({ taskId: 'a', timeoutMs: 0 }), outcome({ task_id: 'a', task_type: 'local_bash' }), notice('a', 'completed'),
  ]) expect(picked.test(row)).toBe(true)
  expect(picked.test(started)).toBe(false)
})

test('names, paths and models read short', () => {
  expect(shortName('SIS-1107: протухший initData в мини-аппе')).toBe('протухший initData в')
  expect(shortName('SIS-802: байты фото снимаются один раз')).toBe('байты фото снимаются')
  expect(shortName('Explore deck filters')).toBe('Explore deck filters')
  expect(projectSlug('/Users/a/IdeaProjects/sisterra/.claude/worktrees/x-1')).toBe('-Users-a-IdeaProjects-sisterra--claude-worktrees-x-1')
  expect(modelName('claude-sonnet-5-5')).toBe('Sonnet 5.5')
  expect(modelName('claude-opus-5-5[1m]')).toBe('Opus 5.5')
  expect(modelName('claude-haiku-4-5-20251001')).toBe('Haiku 4.5')
})

test('russian counts agree with their numbers', () => {
  const s = STRINGS.ru.summary
  expect(s.sessions(1)).toBe('1 исполнитель')
  expect(s.sessions(3)).toBe('3 исполнителя')
  expect(s.sessions(11)).toBe('11 исполнителей')
  expect(s.asking(2)).toBe('2 ждут тебя')
  expect(STRINGS.en.summary.agents(1)).toBe('1 subagent')
})
