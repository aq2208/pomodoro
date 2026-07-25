# Pomodoro PWA — Spec

## 1. Overview

A calm, minimal Pomodoro timer as an installable web app (PWA). Unlike most Pomodoro
apps, it natively cycles between work and rest durations — no manual re-timing
between sessions. Optional local tracking of tasks, session history, streaks, and
goals. No account, no backend, no server-side data ever.

## 2. Platform & Stack

- **React + Vite + TypeScript**, built as an installable PWA (manifest + service
  worker via `vite-plugin-pwa`) for offline use and "Add to Home Screen".
- **100% local-first, no backend, no login.** All persistence is client-side via
  IndexedDB (settings, tasks, session history all stored locally in the browser).
- Client-side routing between three views: **Timer** (home), **Stats**, **Settings**.

## 3. Timer & Cycle

- Three phases: **Work**, **Short Break**, **Long Break**.
  - Defaults: 25 / 5 / 15 minutes. All three durations are user-configurable.
- **Long break cadence:** a long break replaces the short break every N completed
  work sessions (default N = 4, configurable). Current position in the cycle is
  shown as a row of dots (e.g. ● ● ○ ○).
- **Auto-start behavior:**
  - When a **work** session ends, the break **auto-starts** immediately.
  - When a **break** ends, the timer **stops and waits** — the user must press
    Start to begin the next work session.
  - (This split is intentional: hands-free during rest, deliberate re-entry to
    focus.)
- **Controls available while a phase is running:**
  - Pause / Resume
  - Skip to next phase
  - Reset current phase (restart current phase from its full duration)
  - Adjust time ± (nudge the running countdown by ±1 minute)
- **Timer accuracy:** countdown is computed from a wall-clock **target end
  timestamp**, not by decrementing a tick counter — so it stays correct even if
  the browser throttles background tabs. On reaching zero, the app fires the
  phase-complete alert and advances the cycle.

## 4. Session Integrity & the Reopen Rule

- **A work session counts only if it runs to completion** (timer reaches zero
  without being skipped/reset early). Partial sessions log nothing. This keeps
  stats honest and ungameable.
- **No in-progress timer state is persisted.** If the tab is refreshed, closed,
  or the app is otherwise reloaded while a phase is running, that in-progress
  phase is **discarded** and the app returns to a clean idle state on reload.
  Already-completed sessions in history are unaffected.
- Completed sessions are written to history **immediately** upon completion (not
  batched), so a crash right after completion doesn't lose that entry.

## 5. Data Model & Storage Tiers

Two independent persistence tiers, because not everyone wants tracking:

### Tier A — Settings (always persisted, regardless of tracking)

Always saved to IndexedDB and restored on every visit:

- Work / short-break / long-break durations, long-break cadence (N)
- Auto-start preferences
- Theme (light/dark)
- Ambient sound choice + volume
- Screen Wake Lock preference
- The "Enable session tracking" toggle itself

### Tier B — Tracking data (only persisted while tracking is enabled)

- **Task list** (see §7)
- **Session history log** (see §8) — feeds Stats, heatmap, streaks, goals

**"Enable session tracking" toggle — default OFF.**

- **OFF (default):** the app behaves as a pure timer. No task picker is shown
  when starting a session. The Stats view shows a disabled/empty state with a
  one-tap prompt to enable tracking. Nothing is written to Tier B.
- **ON:** task picker appears when starting a session; every completed session
  is logged; Stats populates from that point forward (no retroactive data,
  since none was recorded while off).
- **Turning tracking OFF again:** existing Tier B data (tasks, history) is
  **kept in storage, untouched** — logging simply pauses. Stats reverts to the
  disabled state (hidden, not deleted). Re-enabling resumes logging and Stats
  immediately shows the previously-recorded history again.

## 6. Alerts

On every phase transition:

- **Chime sound** plays.
- **Tab title flashes** (e.g. alternating with "Break time!" / "Back to work!").
- An on-screen banner confirms the transition.

No browser push notifications and no vibration in this version (deliberately
out of scope — see §11). Note: if the tab is fully backgrounded, the browser
may suspend audio/timers until the tab regains focus; the wall-clock-based
timer (§3) ensures the countdown is still correct when the user returns, but
the chime may be delayed until then.

## 7. Tasks (Tier B — tracking only)

- **Persistent task list**, created and managed by the user (add, rename,
  archive). Archived tasks are hidden from the picker but retained in history
  for stats attribution.
- When starting a work session (tracking ON), the user optionally picks a task
  from the list, or leaves it unassigned.
- Stats aggregate total sessions and total focus time **per task**.

## 8. Stats / Scoreboard (Tier B — tracking only)

- **Heatmap calendar** (GitHub-style contribution grid): a day is "lit" if at
  least one work session was completed that day.
- **Streak counter:** current and longest streak of consecutive lit days.
- **Focus time & session counts:** totals and trend charts by day / week /
  month.
- **Per-task breakdown:** time and session count grouped by task.
- **Daily goal:** user sets a target number of **sessions per day** (default
  e.g. 8); a progress ring/indicator on the Timer view shows today's progress
  toward it.

## 9. Ambient Audio

- Bundled, seamlessly-looping ambient sounds: rain, coffee shop, forest,
  white/brown noise, ocean, fireplace (initial set; more can be added later).
- **One sound plays at a time** — selecting a new one replaces the current
  one. Single volume slider.
- **Plays only during Work phases**; automatically pauses when a break starts
  and resumes when the next work session starts.
- **YouTube background audio is explicitly out of scope for this version**
  (see §11) due to ToS/autoplay/background-playback constraints.

## 10. Visual Design & Platform Behaviors

- **Aesthetic:** minimal and calm — one large timer as the focal point, muted
  palette, generous whitespace, no visual clutter. Light and dark themes.
- **Screen Wake Lock:** while a work session is running, the screen is kept
  awake (Wake Lock API), released during breaks/idle. Configurable in
  Settings, **default ON**.
- **Manual export/import:** a Settings action to export all local data
  (settings + tasks + session history) as a JSON file, and to re-import it.
  This is the only backup mechanism, since all data is local-only.

## 11. Explicitly Out of Scope (this version)

- No accounts, login, or cross-device sync.
- No backend/server component of any kind.
- No browser push notifications, no vibration alerts.
- No YouTube or other external streaming integration.
- No mobile native app (may revisit after the PWA is validated).
- No mixing multiple ambient sounds simultaneously.
- No retroactive backfill of history when tracking is turned on after being off.

## 12. Architecture Sketch

- `TimerEngine` — pure state machine (idle → work → break → work → …),
  timestamp-driven, emits phase-complete events. No persistence, no UI;
  independently testable.
- `store` — IndexedDB wrapper split into the two tiers (§5): settings
  (always-on) and tracking data (tasks + session history, gated by the
  tracking toggle). Owns export/import serialization.
- `stats` — pure functions deriving heatmap, streaks, daily-goal progress, and
  per-task aggregates from the session history log.
- `AudioController` — manages the single active ambient sound, work/break
  pausing, and volume.
- `AlertController` — chime + tab-title flash + banner on phase transitions.
- `WakeLockController` — thin wrapper around the Wake Lock API, tied to
  phase state and the settings toggle.
- React components are consumers of the above; state-machine and persistence
  logic stay out of components so they can be unit-tested in isolation.
