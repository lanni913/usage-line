# usage-line

A Claude Code mod that draws a [ccstatusline](https://github.com/sirmalloc/ccstatusline)-style status band above the prompt. It is built for the Claude desktop app's Code tab, which does not run the `statusLine` command from `settings.json`.

```
Model: Opus 5.5 | Ctx: 123.4k | Session: 1hr 5m | cwd: ~\github
⎇ main | 🌲 main | (+12,-3) | my-repo
5h: 31.0% | Reset: 2hr 14m | Weekly: 12.0% | Weekly Reset: 3d 4hr
```

- **Line 1:** model, context tokens, session clock, working directory (home shown as `~`)
- **Line 2:** git branch, worktree, staged + unstaged line changes, repository root folder (`no git` outside a repo)
- **Line 3:** 5-hour and weekly usage with time to reset (shown only when the account reports rate limits, i.e. on a subscription)

Labels, number formats and symbols follow ccstatusline's own widgets. Colors are ccstatusline's widget colors, brightened for a dark theme. It refreshes every 10 seconds and at the end of each turn.

The band draws only in the desktop app (render surface `desktop`). Terminal `claude` sessions, VS Code and mobile get nothing from it, so a terminal that runs ccstatusline as its `statusLine` does not show the line twice.

## Install

In the Claude desktop app: click **+** next to the prompt box, then **Plugins** → **Add marketplace** with `lanni913/usage-line`, then **Add plugin**.

At the prompt of a terminal session:

```
/plugin install usage-line --marketplace lanni913/usage-line
```

Answer `y` to add the marketplace, then pick a scope (user scope loads it in every session).

From a shell:

```
claude plugin install usage-line --marketplace lanni913/usage-line
```

## License

MIT
