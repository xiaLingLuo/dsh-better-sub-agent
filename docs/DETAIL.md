# Better subagent

Bind one model to each agent tier, then let the agent decide which tier a task deserves.

## What it does

DeepSeek Harness ships `subagent` / `subagent_fork`, whose model can be chosen with an optional
`provider` and `model`. This plugin replaces those tools, per agent, with tier-based variants:

- `cheap` — cheapest, least capable: formatting, simple rewrites, batch renames, rough summaries.
- `flash` — everyday default: routine edits, single-file refactors, lookups, summarization.
- `pro` — stronger and more expensive: multi-file changes, clear-acceptance implementations,
  debugging that needs more context.
- `max` — strongest and most expensive: hard reasoning, architecture-level design, ambiguous
  trade-offs, work that must be right the first time.

The model passes `tier` and never sees a provider or model id. The user binds each tier to one
model in the settings card, optionally with a reasoning effort.

## How the agent is guided

A system-prompt section explains the four tiers and asks the agent to choose by task complexity,
blast radius, cost of being wrong, and required reasoning depth. It explicitly warns against two
habits: defaulting to `max` "to be safe", and defaulting to `cheap` just to save money.

## Unset tiers

A tier without a bound model returns a notice instead of starting a child:

```
User did not set the model,you may should tell the user.
tier: "pro" is not configured.
```

The agent is told to report this to the user rather than retrying another tier.

## Scope and limits

- Settings apply to the next delegation, including running sessions.
- Agents created before the plugin became active keep the shipped tools until a new session.
- Per-delegation `agent_preset` selection is not supported.
- Removing the plugin restores the shipped behavior.
