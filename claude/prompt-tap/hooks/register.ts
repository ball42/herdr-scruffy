// The prompt tap: tells the rail whether a person typed in this session's
// prompt box, and what dim suggestion it shows, since the screen alone can't
// (tap.js). Only while the session runs in a Herdr terminal (HC_TERMINAL_ID).
// It writes only when that changes, and never stands in the way: every hook
// passes the event on first, and a failed write is dropped.
import type { Register } from 'claude-code'
import { EMPTY_TAP, sessionOf, tapPath, tapRecord, tapStep } from './tap.js'
import type { Tap, TapEvent } from './tap.js'

let state: Tap = { ...EMPTY_TAP }
let path: string | null | undefined
let session: string | null = null
let written = ''

async function save($: any, ev: TapEvent, fresh: boolean) {
  try {
    state = tapStep(state, ev)
    if (path === undefined) path = tapPath((await $.env.get('HOME')) ?? '', (await $.env.get('HC_TERMINAL_ID')) ?? '')
    if (path === null) return
    if (fresh || session === null) session = sessionOf((await $.session.info()).transcriptPath)
    if (session === null) return
    const key = JSON.stringify([session, state.typed, state.suggestion])
    if (key === written) return
    written = key
    await $.fs.write(path, tapRecord(state, session, Date.now()))
  } catch {
    written = ''
  }
}

// A hook that fails still hands the event on, once.
const passOn = ($: any, e: any, next: any) => next(e)

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const r = await next(e)
    state = { ...EMPTY_TAP }
    await save($, null, true)
    return r
  }).catch(passOn)

  on('prompt.suggest', async ($, e, next) => {
    const r = await next(e)
    await save($, { kind: 'suggest', text: e.text, shown: r?.isShown === true }, true)
    return r
  }).catch(passOn)

  on('prompt.edit', async ($, e, next) => {
    const box = await next(e)
    await save($, { kind: 'box', text: box?.text }, false)
    return box
  }).catch(passOn)

  on('prompt.change', async ($, e, next) => {
    const r = await next(e)
    await save($, { kind: 'box', text: e.text }, false)
    return r
  }).catch(passOn)

  on('prompt.submit', async ($, e, next) => {
    const r = await next(e)
    await save($, { kind: 'submit' }, false)
    return r
  }).catch(passOn)
}
