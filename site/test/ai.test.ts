import { beforeEach, expect, it, vi } from 'vitest'
import type { ChatRequest } from '@chirag127/oriz-ai'

const transport = vi.hoisted(() => ({ chat: vi.fn() }))
vi.mock('@chirag127/oriz-ai', () => ({ createAiClient: () => ({ chat: transport.chat }) }))
beforeEach(() => { transport.chat.mockReset() })

function cancelOnSignal(request: ChatRequest) {
  const { promise, reject } = Promise.withResolvers<string>()
  request.signal!.addEventListener('abort', () => reject(request.signal!.reason), { once: true })
  return { text: promise }
}

import { rewriteBullet, tailorBullet, draftSummary } from '../src/lib/ai'

it('returns cleaned resume text with the personal-data floor and original signal', async () => {
  transport.chat.mockReturnValue({ text: Promise.resolve('```text\n- Improved delivery by 20%.\n```') })
  const controller = new AbortController()
  await expect(rewriteBullet('Improved delivery', controller.signal)).resolves.toBe('Improved delivery by 20%.')
  const request = transport.chat.mock.calls[0][0] as ChatRequest
  expect(request.privacy).toBe('no-log')
  expect(request.signal).toBe(controller.signal)
  expect(request.messages[0].content).toContain('keep ATS-friendly plain wording')
  expect(request.messages[1].content).toContain('Improved delivery')
})

it('keeps tailoring and summary input bounds', async () => {
  transport.chat.mockImplementation(() => ({ text: Promise.resolve('Edited text') }))
  await tailorBullet('Built tooling', 'j'.repeat(2001))
  expect(transport.chat.mock.calls[0][0].messages[1].content).toContain('j'.repeat(2000))
  expect(transport.chat.mock.calls[0][0].messages[1].content).not.toContain('j'.repeat(2001))
  await draftSummary('Engineer', ['one', 'two', 'three', 'four', 'five', 'six', 'private-seventh'])
  expect(transport.chat.mock.calls[1][0].messages[1].content).not.toContain('private-seventh')
  expect(transport.chat.mock.calls[1][0].privacy).toBe('no-log')
})

it('propagates provider failure for the editor fallback', async () => {
  transport.chat.mockReturnValue({ text: Promise.reject(new Error('offline')) })
  await expect(rewriteBullet('Built tooling')).rejects.toThrow('offline')
})

it('forwards cancellation without returning a fabricated rewrite', async () => {
  transport.chat.mockImplementation(cancelOnSignal)
  const controller = new AbortController()
  const result = rewriteBullet('Built tooling', controller.signal)
  const aborted = expect(result).rejects.toMatchObject({ name: 'AbortError' })
  controller.abort()
  await aborted
})
