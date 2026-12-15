import { atom, read, update } from 'claude-code'
import type { Color, EngineInterface, Register, RenderChildren } from 'claude-code'

import type { Git, Snapshot } from '../types'

// Mirrors ~/.config/ccstatusline/settings.json and ccstatusline 2.2.x's widget
// output (labels, number formats, symbols, default colors, " | " separators).
const REFRESH_MS = 10_000

// ccstatusline's ANSI color names, brightened for a dark theme.
const C = {
  green: '#4AE37A',
  white: '#F2F2F2',
  yellow: '#FFD866',
  blue: '#6CB6FF',
  cyan: '#5EE6E6',
  brightBlue: '#9DB8FF',
  brightBlack: '#C8C8C8',
} as const satisfies Record<string, Color>

const snapshot = atom({ plugin: 'usage-line', key: 'snapshot' } as const, null)

/** ccstatusline formatTokens, default format (1 decimal, not trimmed). */
export const formatTokens = (count: number): string => {
  if (count >= 1e6 - 500 / 10) return `${(count / 1e6).toFixed(1)}M`
  if (count >= 1000) return `${(count / 1000).toFixed(1)}k`
  return count.toString()
}

/** ccstatusline formatPercent, default format. */
export const formatPercent = (value: number): string => `${value.toFixed(1)}%`

/** ccstatusline formatDurationFromMs (session clock). */
export const formatDurationFromMs = (durationMs: number): string => {
  const totalMinutes = Math.floor(durationMs / 60_000)
  if (totalMinutes < 1) return '<1m'
  const hours = Math.floor(totalMinutes / 60)
  const minutes = totalMinutes % 60
  if (hours === 0) return `${minutes}m`
  if (minutes === 0) return `${hours}hr`
  return `${hours}hr ${minutes}m`
}

/** ccstatusline formatUsageDuration, non-compact, with days. */
export const formatUsageDuration = (durationMs: number): string => {
  const clamped = Math.max(0, durationMs)
  const totalHours = Math.floor(clamped / 3_600_000)
  const m = Math.floor((clamped % 3_600_000) / 60_000)
  const d = Math.floor(totalHours / 24)
  const h = totalHours % 24
  const parts = [d > 0 && `${d}d`, h > 0 && `${h}hr`, m > 0 && `${m}m`].filter(Boolean)
  return parts.length > 0 ? parts.join(' ') : '0m'
}

/** ccstatusline Model: drops a trailing "(...)". */
export const shortModel = (name: string): string => name.replace(/\s*\(.*\)$/, '')

/** ccstatusline abbreviateHomeDir; the home folder is inferred from the path. */
export const abbreviateHomeDir = (path: string): string => {
  const home = /^([A-Za-z]:\\Users\\[^\\]+|[A-Za-z]:\/Users\/[^/]+|\/Users\/[^/]+|\/home\/[^/]+)/.exec(path)?.[1]
  if (home === undefined) return path
  if (path === home) return '~'
  const boundary = path[home.length]
  return boundary === '/' || boundary === '\\' ? `~${path.slice(home.length)}` : path
}

const base = (path: string): string => path.replace(/[\\/]+$/, '').split(/[\\/]/).pop() ?? path

const shortStat = (out: string) => ({
  insertions: Number(/(\d+) insertion/.exec(out)?.[1] ?? 0),
  deletions: Number(/(\d+) deletion/.exec(out)?.[1] ?? 0),
})

const git = async ($: EngineInterface, cwd: string): Promise<Git | null> => {
  const run = async (argv: string[]) => {
    const r = await $.process.run(['git', ...argv], { cwd, timeoutMs: 5000 })
    return r.exitCode === 0 ? r.stdout.trim() : null
  }
  if ((await run(['rev-parse', '--is-inside-work-tree'])) !== 'true') return null

  const [branch, sha, dirs, top, unstaged, staged] = await Promise.all([
    run(['branch', '--show-current']),
    run(['rev-parse', '--short', 'HEAD']),
    run(['rev-parse', '--git-dir', '--git-common-dir']),
    run(['rev-parse', '--show-toplevel']),
    run(['diff', '--shortstat']),
    run(['diff', '--cached', '--shortstat']),
  ])

  // ccstatusline getGitWorktree
  const [gitDir = '', commonDir = ''] = (dirs ?? '').split(/\r?\n/).map(d => d.trim().replace(/\\/g, '/'))
  const linkedPrefix = `${commonDir}/worktrees/`
  const worktree =
    gitDir === '' ? null : commonDir !== '' && gitDir.startsWith(linkedPrefix) ? gitDir.slice(linkedPrefix.length) || null : 'main'

  const u = shortStat(unstaged ?? '')
  const s = shortStat(staged ?? '')

  return {
    ref: branch ? branch : sha ? `(${sha})` : null,
    worktree,
    insertions: u.insertions + s.insertions,
    deletions: u.deletions + s.deletions,
    rootDir: top ? base(top) : null,
  }
}

/**
 * The band is for the desktop app's Code tab only: terminal `claude` sessions
 * already run ccstatusline via settings.json `statusLine`, so drawing there too
 * would show the same line twice.
 */
export const BAND_SURFACE = 'desktop'

const onDesktop = async ($: EngineInterface): Promise<boolean> =>
  (await $.session.surfaces()).includes(BAND_SURFACE)

const refresh = async ($: EngineInterface): Promise<void> => {
  // No desktop attached (terminal CLI, -p, SDK): skip the git/usage polling.
  if (!(await onDesktop($))) return
  const [u, model, cwd, now] = await Promise.all([
    $.session.usage(),
    $.session.model(),
    $.session.cwd(),
    $.clock.now(),
  ])
  const next: Snapshot = {
    at: now,
    startedAt: u.startedAt,
    model,
    cwd,
    tokens: u.context.tokens,
    limits: u.rateLimits.map(r => ({ kind: r.kind, percentUsed: r.percentUsed, resetsAt: r.resetsAt })),
    git: await git($, cwd).catch(() => null),
  }
  await update($, snapshot, () => next)
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const result = await next(e)
    $.ui.status(undefined)
    await refresh($)
    $.clock.every(REFRESH_MS, () => {
      void refresh($).catch(() => undefined)
    })
    return result
  })

  on('turn.complete', async ($, e, next) => {
    const result = await next(e)
    await refresh($)
    return result
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.surface !== BAND_SURFACE) return next(e)
    const s = await read($, snapshot)
    if (e.props.hasSurvey || s === null) return next(e)

    const { Box, Text } = $.ui.resolve(e)

    type W = [text: string, color: Color] | null

    /** A line: widgets that rendered, joined by a brightBlack " | ". */
    const line = (key: string, widgets: W[]): RenderChildren => {
      const shown = widgets.filter((w): w is [string, Color] => w !== null)
      if (shown.length === 0) return null
      return (
        <Text key={key}>
          {shown.map(([text, color], i) => (
            <Text key={`${key}${i}`}>
              {i > 0 ? <Text color={C.brightBlack}> | </Text> : null}
              <Text color={color}>{text}</Text>
            </Text>
          ))}
        </Text>
      )
    }

    // Line 1: model (green) | context-length (white) | session-clock | current-working-dir
    const line1 = line('l1', [
      [`Model: ${shortModel(s.model)}`, C.green],
      s.tokens === undefined ? null : [`Ctx: ${formatTokens(s.tokens)}`, C.white],
      [`Session: ${formatDurationFromMs(s.at - s.startedAt)}`, C.yellow],
      [`cwd: ${abbreviateHomeDir(s.cwd)}`, C.blue],
    ])

    // Line 2: git-branch (white) | git-worktree (🌲) | git-changes | git-root-dir
    const g = s.git
    const line2 = line('l2', [
      [`⎇ ${g?.ref ?? 'no git'}`, C.white],
      [`🌲 ${g?.worktree ?? 'no git'}`, C.blue],
      [g === null ? '(no git)' : `(+${g.insertions},-${g.deletions})`, C.yellow],
      [g?.rootDir ?? 'no git', C.cyan],
    ])

    // Line 3: session-usage | reset-timer | weekly-usage | weekly-reset-timer
    const five = s.limits.find(l => l.kind === 'five_hour')
    const week = s.limits.find(l => l.kind === 'seven_day')
    const remaining = (iso: string | undefined) =>
      iso === undefined ? null : formatUsageDuration(Date.parse(iso) - s.at)
    const fiveReset = remaining(five?.resetsAt)
    const weekReset = remaining(week?.resetsAt)
    const pct = (p: number) => formatPercent(Math.max(0, Math.min(100, p)))
    const line3 = line('l3', [
      five === undefined ? null : [`5h: ${pct(five.percentUsed)}`, C.brightBlue],
      fiveReset === null ? null : [`Reset: ${fiveReset}`, C.brightBlue],
      week === undefined ? null : [`Weekly: ${pct(week.percentUsed)}`, C.brightBlue],
      weekReset === null ? null : [`Weekly Reset: ${weekReset}`, C.brightBlue],
    ])

    return (
      <Box flexDirection="column">
        {line1}
        {line2}
        {line3}
      </Box>
    )
  })
}
