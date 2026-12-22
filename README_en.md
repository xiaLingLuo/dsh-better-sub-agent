# better-subagent

English | [中文](README.md)

### For a simple installation, just send the following prompts directly to your deepseek harness model:

`Check out this repository https://github.com/xiaLingLuo/dsh-better-sub-agent, and then install this plugin onto the local Deepseek Harness. This is a Goal that should keep working until the installation is complete, and then notify me. Also, inform me of the plugin's usage in plain and easy-to-understand language in the notification.`


A DeepSeek Harness plugin that replaces the shipped `subagent` and `subagent_fork` tools with
**tier-based** delegation. Four named tiers are bound to concrete models by the user; the agent
chooses a tier, never a provider or model id.

- Author: xiaLingLuo
- License: MIT-NC-X-1.0
- Tested with: `@deepseek-ai/dsh` 0.2.2-rc.5 (packaged Desktop build). Later releases may move the seams listed in `UPSTREAM.md`.
- No build step: the Host half is plain ESM, the Client half is a hand-written loader module

---

## Overview

The shipped delegation tools accept an optional `provider` and `model`, so an agent can name any
route the session is authorized to use. In practice that puts a routing decision in the model's
hands: model prices are not part of its context, and "use the strongest one to be safe" is a common
failure mode.

This plugin replaces that choice with four declared tiers. The user binds each tier to one model in
a settings panel; the agent only ever sees the tier names.

Effects:

- The agent cannot escalate its own child routes. It selects among the tiers the user defined.
- Tier names carry an explicit cost/quality contract, which is easier to reason about than raw
  model ids embedded in a prompt.
- No per-delegation provider or model arguments leak into the conversation or the session log.

## Tiers

| Tier | Meaning | Typical work |
|---|---|---|
| `cheap` | Cheapest, least capable | Formatting, simple rewrites, batch renames, rough summaries |
| `flash` | Everyday default | Routine edits, single-file refactors, lookups, summarization |
| `pro` | Stronger, costlier | Multi-file changes, implementations with clear acceptance criteria, deeper debugging |
| `max` | Strongest, most expensive | Hard reasoning, architecture-level design, ambiguous trade-offs, work that must be right the first time |

Each tier stores exactly one `provider/model` pair, optionally with a reasoning effort. Tiers may be
left unset, and one model may be bound to several tiers.

## Requirements

- DeepSeek Harness 0.2.2-rc.5 or later, with the `spawn` and/or `fork` subagent providers mounted.
- A profile that permits installing third-party bundles.

No external service, network call, or credential is used by the plugin itself. Route resolution,
credentials, base URLs, and retry policy remain with the Harness LLM adapters.

## Installation

Install the package directory as a bundle, then enable it:

- **Plugins → Add plugin**, selecting this directory; or
- the `plugin_manager` tool with `install_bundle` and the absolute directory path.

Start a **new session** after enabling. The tier tools are registered per agent when that agent is
created, so an agent created before activation keeps the shipped tools.

Because a linked local package cannot resolve the Harness's own `@deepseek-ai/*` packages through
Node's normal ESM resolution, `index.js` locates the installation itself: `DSH_INSTALL_DIR` first,
then `process.resourcesPath`, then the `resources` directory beside the executable. The harness
schemastery is loaded from that anchor. See `UPSTREAM.md` for the seam this depends on.

### After editing code

| Edited file | How it takes effect |
|---|---|
| `index.js` (Host) | Toggle the plugin row in Plugins, or restart the app |
| `client.js` (Client) | Refresh the page |
| Tier settings | Immediately, from the next delegation |

## Configuration

The same settings card is registered in three places:

1. **Settings → Better subagent** (own page; Chinese UI: 设置 → 更好的子代理)
2. The Plugins page's built-in configuration group
3. The bundle row's configure control

Each row provides a model selector populated from the live model catalogue and an optional
reasoning-effort field (`default` when empty), with Save and Discard. Copy follows the application
language: Chinese and English dictionaries are registered on the client locale service; other
locales fall back to English.

The four bindings are stored in the `better-subagent` settings namespace, persisted to the profile
configuration layer. Initial state: all four tiers unset.

## Usage

### `subagent`

| Parameter | Required | Description |
|---|---|---|
| `description` | yes | 3–5 word label for display |
| `prompt` | yes | Complete, self-contained task for a fresh child |
| `tier` | yes | `cheap`, `flash`, `pro`, or `max` |
| `name` | no | Child name: lower-case letters, digits, hyphens, at most 32 characters; `lead` is reserved |
| `cwd` | no | Initial child working directory |

### `subagent_fork`

Same parameters. The child inherits this conversation's completed turns; `prompt` should state only
what is new.

### Unset tiers

A delegation to a tier without a bound model creates no child and returns:

```
User did not set the model,you may should tell the user.
tier: "pro" is not configured.
```

The agent is instructed to report this to the user instead of retrying another tier.

## How it works

1. **Per-agent takeover.** On `agent/created`, the plugin registers `subagent` and `subagent_fork`
   in that agent's scope. Scoped tools shadow the shipped global tools without patching any preset.
   The shipped delegation guidance becomes empty on its own, because it only emits text while its
   own tool definition is the visible one.
2. **System-prompt guidance.** A prompt section describes the four tiers and asks the agent to pick
   by task complexity, blast radius, cost of being wrong, and required reasoning depth. It warns
   against both failure modes: defaulting to `max` "to be safe" and defaulting to `cheap` to save
   money.
3. **Live settings.** Delegation reads the current binding at call time, so a settings change
   applies to the next delegation, including sessions that are already running.
4. **No credential handling.** The plugin hands `{ provider, model, reasoningEffort? }` to the
   subagent runtime, which resolves the route through the normal LLM adapter.
5. **No route disclosure.** The plugin registers no tool that returns a provider or model id. Tool
   results name only a tier or a child agent, and the shipped route-discovery tool is hidden per
   agent.

## Behaviour and limitations

- Agents created before activation keep the shipped tools; a new session is required.
- Per-delegation `agent_preset` selection is not supported.
- Reasoning effort is a free-form field with suggestions (`off`, `low`, `medium`, `high`, `max`).
  An effort the selected model does not advertise is rejected during route preflight with a
  readable error.
- Changing a fork child's route can prevent the provider from reusing the inherited conversation
  prefix; the shipped tools document the same caveat.
- No tool output reveals a provider or model id: the unset notice names only the tier, a started
  delegation returns only the child name, and the plugin registers no listing tool. The shipped
  `list_subagent_models` tool is denied per agent on a best-effort basis; if it is not registered
  yet when the agent is created, it can remain visible and report the parent-route fallback.
- Upstream provider errors are surfaced unchanged. A retired model, missing quota, or rejected
  request appears in the completion notice as the provider reported it; check the binding in the
  settings card before assuming a plugin defect.

## Compatibility and upgrades

DSH upgrades can move the seams this plugin depends on: tool scoping, `agent/created`,
`systemPrompt`, `subagents.startActivation`, settings volatility, and client slots. `UPSTREAM.md`
lists each seam and a regression checklist to run after an upgrade.

## Project layout

| Path | Role |
|---|---|
| `index.js` | Host half: configuration schema, prompt section, per-agent takeover, delegation |
| `client.js` | Client half: localized settings card |
| `cordis.patch.yml` | Bundle layer: the single Host row |
| `locale/en.json`, `locale/zh.json` | Plugin title, description, and detail link per language |
| `docs/DETAIL.md`, `docs/DETAIL.zh.md` | Plugin detail page per language |
| `tools/host-smoke.cjs` | Offline harness for the Host half |
| `UPSTREAM.md` | Harness seams and the upgrade checklist |
| `LICENSE` | MIT-NC-X-1.0 |

## Development check

The Host half can be exercised without installing the bundle:

```sh
# <dsh node_modules> is the installation's node_modules directory, for example
# <install>/resources/app.asar/dsh/node_modules on the packaged Desktop build
ELECTRON_RUN_AS_NODE=1 "<harness executable>" tools/host-smoke.cjs "<dsh node_modules>"
```

The harness compiles `index.js` against the installation's schemastery and tool registry, drives
`agent/created` with stubs, and asserts the unset notice, activation arguments, and fork provider.
It does not cover live tool shadowing, the client card, or real model calls.

## Verification scope

Verified during development against DSH 0.2.2-rc.5:

- Per-agent registration, unset notice, activation arguments, and fork provider, via the offline
  harness and live sessions.
- Routing: a delegation per configured tier reaches the bound provider and model, as recorded in the
  child session's request header.
- Settings values persist to the profile configuration and are read back by the Host.

Not covered: an exhaustive matrix of provider/model combinations, and the visual appearance of the
card across themes and viewport widths.

## Rollback

Disable or remove the bundle in **Plugins**. The plugin writes no session events of its own beyond
normal tool calls, so the shipped `subagent` and `subagent_fork` behaviour returns immediately.
Tier values remain in the profile configuration and are reused if the plugin is enabled again.

## License

MIT-NC-X-1.0. See [LICENSE](LICENSE).

