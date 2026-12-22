# Upstream seams and the upgrade checklist

This plugin deliberately depends on a small, documented set of Harness seams instead of patching
or vendoring shipped packages. Tested against `@deepseek-ai/dsh 0.2.2-rc.5` (packaged Desktop
build).

## Seams relied on

| # | Seam | Where |
|---|---|---|
| S1 | Tool registration supports per-agent scoped tools that shadow global tools; duplicates fail only within one layer | `@deepseek-ai/dsh-tools/src/index.ts` (register, `ToolLayer`) |
| S2 | `agent/created` payload carries `agent`, and `Agent.ctx` is a writable context; listeners are serial and run before queued work | `@deepseek-ai/dsh-agent/src/runtime-types.ts`, `src/index.ts` |
| S3 | The shipped delegation guidance section emits nothing unless its own definition is the visible tool (`ctx.tools.get(...) === definition`), so shadowing silences it | `@deepseek-ai/dsh-tool-subagent/src/index.ts:365-384` |
| S4 | `ctx.systemPrompt.section({ name, order, text })` registers an ordered prompt section | `@deepseek-ai/dsh-system-prompt/src/index.ts:52-76`, `:485-492` |
| S5 | `ctx.subagents.startActivation({ provider, label, name?, cwd?, prompt, parent, agentOptions?, maxDepth?, signal, delivery })` starts a delegated child and returns its name | `@deepseek-ai/dsh-tool-subagent/src/index.ts:317-334` |
| S6 | `ctx.subagents.getProvider(name)` / `resolveMaxDepth(config)` gate and bound delegation | `@deepseek-ai/dsh-subagent` runtime |
| S7 | Settings namespaces are plugin row ids; only `volatile()` schema leaves are user-editable; `ctx.settings.describe()` returns the live composed value | `@deepseek-ai/dsh-settings/src/index.ts`, `src/schema.ts` |
| S8 | Client settings cards use `ctx.configForms.get(ns)` + `whileServed` and register into the `plugins.item` slot | `@deepseek-ai/dsh-client-ui-settings-subagent/src/client/index.ts` |
| S9 | `ctx.remote.session.modelCatalog()` returns grouped providers/models for the UI catalogue | shipped subagent settings card |
| S10 | A linked plugin directory does **not** resolve the harness's shipped `@deepseek-ai/*` packages through Node's ESM walk. `index.js` locates the installation instead: `DSH_INSTALL_DIR`, else `process.resourcesPath/app.asar/dsh/node_modules/@deepseek-ai/dsh`, else `dirname(process.execPath)/resources/...`, then `createRequire` from that anchor | observed while installing a linked bundle |

## Upgrade regression checklist

Run these after any DSH upgrade before trusting the plugin:

1. New session: `subagent` schema shows `tier` and no `provider`/`model`; the shipped guidance
   text about `provider`/`model` is absent from the system prompt.
2. `subagent(tier=<configured>)` starts a child on the bound route (check the child session's
   `model/selection`).
3. `subagent(tier=<unset>)` returns the notice and creates no child.
4. `subagent_fork(tier=<configured>)` inherits the conversation and uses the bound route.
5. Changing a tier in the settings card changes the next delegation without restart.
6. No tool the plugin registers returns a provider or model id, and the shipped
   `list_subagent_models` is absent from the agent's tool list.
7. After `agent/disposed`, the scoped registrations are gone (no leak).
8. Disabling the bundle restores the shipped `subagent` behavior.

## Known uncertainties

- Whether the scoped shadow reliably suppresses the shipped guidance section in every preset: if
  a preset's delegation tool lives in a group whose scope differs, re-verify item 1.
- `tools.restrict({ deny: ['list_subagent_models'] })` requires the shipped discovery tool to be
  globally registered at agent creation; when it is not, the restriction is skipped silently.
- Linked installs are the reason S10 exists: installing from a copy instead of a link changes the
  resolution rules, so keep the locator in `index.js` and re-check it after a DSH upgrade that
  moves the harness out of `app.asar`.
- The settings card uses the `plugins.item` list slot, which the shipped contract documents for
  official settings pages. It renders correctly in the current version, but a future contract
  change could move plugin configuration to the keyed `plugins.bundle.config` slot; migrating is a
  small client-only change.

