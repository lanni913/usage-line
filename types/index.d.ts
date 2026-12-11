export type Limit = { kind: string; percentUsed: number; resetsAt?: string }

export type Git = {
  /** Branch name, or `(<short sha>)` when detached; null when neither resolves. */
  ref: string | null
  /** `main` for the main worktree, else the linked worktree's name. */
  worktree: string | null
  insertions: number
  deletions: number
  rootDir: string | null
}

export type Snapshot = {
  at: number
  startedAt: number
  model: string
  cwd: string
  tokens?: number
  limits: Limit[]
  /** null when the folder is not inside a git work tree. */
  git: Git | null
}

declare module 'claude-code' {
  interface PluginState {
    'usage-line': { snapshot: Snapshot | null }
  }
}
