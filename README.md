<p align="center">
  <img src="assets/crab-crew.svg" alt="A parade of pixel crabs: one waiting with a question, one coding at a laptop, one building in a hard hat, then small subagent crabs reading, testing, reviewing and three done">
</p>

# crab-crew

[![GitHub stars](https://img.shields.io/github/stars/alfabaykal/crab-crew)](https://github.com/alfabaykal/crab-crew/stargazers)

Start a few Claude Code sessions from one, and you lose track of which is working and which has been waiting on you for ten minutes. crab-crew puts them all on one line above the prompt, as pixel crabs.

- **See what each one is doing.** A detective's hat means reading code, a lab coat running tests, a hard hat a build. A nightcap means it is waiting, for example for its own background work.
- **Go straight to the one that needs you.** It leads the parade and gives a shake every few seconds. Press "1 waiting for you" and its session opens.
- **Hear when the whole crew is done.** You get one notification when the last of two or more child sessions that worked together finishes.

<p align="center">
  <img src="assets/demo.gif" width="720" alt="The line above the prompt in three states: five crabs at work, one with a question mark next to a button that says 1 waiting for you, and all of them done under green ticks">
</p>

## Install

```
/plugin install crab-crew --marketplace alfabaykal/crab-crew
```

In the desktop app, where `/plugin` does not run: click + next to the prompt box, then Plugins, Add marketplace with `alfabaykal/crab-crew`, then Add plugin.

The line appears once there is someone to show. To see it right away, ask Claude:

```
Use two subagents in parallel: one to summarize the README, one to list the tests.
```

## The parade and the cards

A child session is a full-size crab, a subagent a small one. Finished ones fold by kind: the sessions into one full-size crab under a green tick with a count, until you archive them in the app, and the subagents into one small crab. The crabs stand still when the system asks for reduced motion.

Click the summary next to the parade to open the side pane. Each card has the full task, what that one said last, its model and effort, how much context it has used, its branch and worktree, and for a subagent its tokens and steps. The one waiting on you comes first, and the finished ones are folded into one line at the end. The link under a card opens that session in the app's main pane. For a subagent it shows the transcript in a terminal, and the background tasks pane in the desktop app. A screen reader reads the card's facts in place of the picture.

<p align="center">
  <img src="assets/cards.svg" width="460" alt="Two cards from the side pane: a session waiting for an answer about an API rate limit, and one running tests, each with its model, context, branch and worktree">
</p>

In a terminal the parade is a row of glyphs and the cards are plain text.

## What it reads

- **Subagents.** The session's own events: when a subagent starts, each of its model steps, and how its turn ends.
- **Child sessions.** In the Claude desktop app only. The app's session tools list the sessions this one started, with model, effort and branch. Each session asks them as it starts and as its turns end. One with children also asks as its turns start and when you open the pane. It never asks on a timer, because a call to them runs every tool hook you have installed. Between those calls each child's transcript on disk says what it is doing now, what it said last and what it left running in the background.

Nothing is sent anywhere, there is no telemetry, and no model call is made for the band.

## Settings

`language`: `auto` (default), `en` or `ru`. `auto` follows Claude Code's own language setting, then the system language.

`notify`: `true` (default) or `false`. The notification goes through the channel Claude Code uses for its own, or shows as a toast where there is none.

The cards follow Claude Code's theme as set when the session starts, light or dark, and the system's otherwise.

## Credits

The crab is drawn on the pixel grid of Clawd, the Claude Code mascot, and moves to the timing of the CLI's own animations. It is a fan tribute and not affiliated with Anthropic.

## License

MIT
