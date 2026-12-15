import { expect, test } from 'claude-code/testing'

const SNAPSHOT = {
  at: 3_900_000,
  startedAt: 0,
  model: 'Opus 5.5',
  cwd: 'C:\\Users\\someone\\github',
  tokens: 123_400,
  limits: [],
  git: null,
}

const BAND = {
  plugin: 'usage-line',
  component: 'AbovePrompt',
  props: { hasSurvey: false },
} as const

test('the band draws on the desktop app and nowhere else', async ($, on) => {
  on('state.get', () => ({ value: { value: SNAPSHOT, version: 1 } }))

  const desktop = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect((await desktop.find({ type: 'Text', text: /Model:/ }))?.text).toBe('Model: Opus 5.5 | Ctx: 123.4k | Session: 1hr 5m | cwd: ~\\github')
  await desktop.unmount()

  for (const surface of ['terminal', 'vscode', 'mobile'] as const) {
    const ui = await $.ui.mount({ ...BAND, surface })
    expect(await ui.find({ type: 'Text', text: /Model:/ })).toBeUndefined()
    await ui.unmount()
  }
})
