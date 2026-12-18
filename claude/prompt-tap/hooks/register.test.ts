import { expect, test } from 'claude-code/testing'

// The engine's own guess after a turn, as Claude Code offers it.
const GUESS = { text: 'run the tests', origin: { kind: 'suggestion' } } as const
const SESSION = '0b1c2d3e-aaaa-4bbb-8ccc-1234567890ab'

// The hooks here stand for the engine: the environment, the session and the disk.
function engine(on: any, env: Record<string, string>) {
  const writes: { path: string; data: any }[] = []
  on('env.get', (_: any, e: any) => ({ value: env[e.name] }))
  on('session.info', () => ({ value: { transcriptPath: `/h/.claude/projects/-w/${SESSION}.jsonl` } }))
  on('fs.write', (_: any, e: any) => {
    writes.push({ path: e.path, data: JSON.parse(e.text) })
    return { value: undefined }
  })
  on('session.start', (_: any, e: any) => ({ cwd: e.cwd }))
  on('prompt.suggest', () => ({ isShown: true }))
  return writes
}

test('a shown suggestion is recorded under the terminal, with the box empty', async ($, on) => {
  const writes = engine(on, { HOME: '/h', HC_TERMINAL_ID: 't7' })
  await $.session.start({ cwd: '/w', surface: 'terminal', isInteractive: true })
  await $.prompt.suggest(GUESS)
  const last = writes.at(-1)!
  expect(last.path).toBe('/h/.cache/herdr-chat/prompt/t7.json')
  expect({ ...last.data, at: 0 }).toEqual({ v: 1, session: SESSION, typed: false, suggestion: 'run the tests', at: 0 })
})

test('outside a Herdr terminal nothing is written', async ($, on) => {
  const writes = engine(on, { HOME: '/h' })
  await $.session.start({ cwd: '/w', surface: 'terminal', isInteractive: true })
  await $.prompt.suggest(GUESS)
  expect(writes.length).toBe(0)
})

test('the same box is written once', async ($, on) => {
  const writes = engine(on, { HOME: '/h', HC_TERMINAL_ID: 't7' })
  await $.session.start({ cwd: '/w', surface: 'terminal', isInteractive: true })
  await $.prompt.suggest(GUESS)
  await $.prompt.suggest(GUESS)
  expect(writes.map(w => w.data.suggestion)).toEqual([null, 'run the tests'])
})
