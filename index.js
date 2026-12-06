/**
 * better-subagent — host half.
 *
 * Replaces the subagent delegation tools per agent with tier-based variants.
 * The model chooses one of `cheap | flash | pro | max`; the user binds each
 * tier to one concrete provider/model in the settings page. No provider/model
 * reaches the model, so no session model-selection policy is involved.
 */
import { createRequire } from 'node:module'
import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'

/**
 * A linked plugin directory cannot resolve the harness's shipped packages
 * (`@deepseek-ai/*`) through Node's normal ESM walk. Locate the installation
 * from the Electron process facts and load its schemastery instance instead.
 * @returns a require function anchored at the installation's CLI package.
 */
function installRequire() {
  const candidates = []
  if (typeof process.env.DSH_INSTALL_DIR === 'string') candidates.push(process.env.DSH_INSTALL_DIR)
  const resources = process.resourcesPath
  if (typeof resources === 'string') {
    candidates.push(join(resources, 'app.asar', 'dsh', 'node_modules', '@deepseek-ai', 'dsh'))
  }
  candidates.push(join(dirname(process.execPath), 'resources', 'app.asar', 'dsh', 'node_modules', '@deepseek-ai', 'dsh'))
  for (const dir of candidates) {
    try {
      if (!existsSync(join(dir, 'package.json'))) continue
      const req = createRequire(join(dir, 'package.json'))
      req.resolve('@deepseek-ai/schemastery')
      return req
    } catch {
      // try the next installation candidate
    }
  }
  throw new Error('better-subagent: cannot locate the harness packages; tried: ' + candidates.join(', '))
}

const z = installRequire()('@deepseek-ai/schemastery')

/**
 * Minimal local stand-in for the harness `defineTool`: compile the author-facing
 * parameter map into the raw JSON Schema the tool registry hands to the model.
 * The registry itself validates the tool name, description, and output schema.
 * @param definition - tool fields with a `parameters` author map.
 * @returns the same definition with raw JSON-schema parameters.
 */
function defineTool(definition) {
  const { parameters, ...rest } = definition
  const properties = {}
  const required = []
  for (const [key, field] of Object.entries(parameters ?? {})) {
    const { required: isRequired, ...schemaField } = field
    properties[key] = schemaField
    if (isRequired === true) required.push(key)
  }
  return {
    ...rest,
    parameters: {
      type: 'object',
      additionalProperties: false,
      ...Object.keys(properties).length === 0 ? {} : { properties },
      ...required.length === 0 ? {} : { required },
    },
  }
}

export const name = 'better-subagent'
export const inject = ['tools', 'subagents', 'systemPrompt', 'settings']

/** Tier ids in ascending capability order. */
const TIERS = ['cheap', 'flash', 'pro', 'max']

/** First line returned when the requested tier has no model bound. */
const UNSET_NOTICE = 'User did not set the model,you may should tell the user.'

/** One delegation tool per subagent provider. */
const TOOLS = [
  { toolName: 'subagent', provider: 'spawn' },
  { toolName: 'subagent_fork', provider: 'fork' },
]

/** Agents whose scope already received the tier tools. */
const installedAgents = new WeakSet()

/** Section order shared with the shipped delegation guidance section. */
const SECTION_NAME = 'better-subagent:tiers'

/** System-prompt explanation injected for every agent. */
const SECTION_TEXT = `## Subagent model tiers

The subagent tools take a \`tier\` instead of a provider and model. The user binds each tier to
one model:

- cheap — cheapest, least capable. Mechanical work: formatting, simple rewrites, batch renames,
  rough summaries of material you already have.
- flash — the everyday default: routine code edits, single-file refactors, lookups, and
  summarization.
- pro — stronger and more expensive: multi-file changes, implementations with clear acceptance
  criteria, debugging that needs more context.
- max — strongest and most expensive: hard reasoning, architecture-level design, ambiguous
  trade-offs, work that must be right the first time.

Choose by task complexity, blast radius, cost of being wrong, and the reasoning depth required.
Do not default to \`max\` "to be safe": it wastes the user's money and is not automatically the
better fit. Do not default to \`cheap\` just to save money either: a failed cheap attempt usually
costs more than running the task on the tier its description matches. Pick the tier whose stated
strengths match the work.

A tier the user has not configured returns a notice instead of starting a child; report that to
the user rather than retrying with other tiers. Prefer starting independent delegations together
in one assistant message and continue useful work while they run.`

/**
 * Build the tier settings schema. Every tier field is a flat volatile leaf so the
 * Host can expose it as an editable settings namespace.
 * @returns schemastery schema for the plugin row config.
 */
export const Config = z.object({
  cheapProvider: z.string().min(1).volatile(),
  cheapModel: z.string().min(1).volatile(),
  cheapEffort: z.string().min(1).volatile(),
  flashProvider: z.string().min(1).volatile(),
  flashModel: z.string().min(1).volatile(),
  flashEffort: z.string().min(1).volatile(),
  proProvider: z.string().min(1).volatile(),
  proModel: z.string().min(1).volatile(),
  proEffort: z.string().min(1).volatile(),
  maxProvider: z.string().min(1).volatile(),
  maxModel: z.string().min(1).volatile(),
  maxEffort: z.string().min(1).volatile(),
  maxDepth: z.natural().max(Number.MAX_SAFE_INTEGER),
})

/**
 * Read the live tier bindings. Settings documents are authoritative; a plugin
 * row whose config object is refreshed in place is only the fallback.
 * @param ctx - plugin context.
 * @param config - row config captured by apply.
 * @returns flat settings value.
 */
function readSettings(ctx, config) {
  try {
    const row = ctx.settings.describe().find(candidate => candidate.ns === name)
    if (row !== undefined && row.value !== undefined && row.value !== null) return row.value
  } catch {
    // A profile without the settings service keeps the row config below.
  }
  return config ?? {}
}

/**
 * Resolve one tier id to an exact route.
 * @param settings - flat settings value.
 * @param tier - requested tier id.
 * @returns the route, or undefined when the tier is not fully bound.
 */
function tierRoute(settings, tier) {
  const provider = settings[tier + 'Provider']
  const model = settings[tier + 'Model']
  if (typeof provider !== 'string' || provider.length === 0) return undefined
  if (typeof model !== 'string' || model.length === 0) return undefined
  const effort = settings[tier + 'Effort']
  return {
    provider,
    model,
    ...typeof effort === 'string' && effort.length > 0 ? { reasoningEffort: effort } : {},
  }
}

/** Canonical output value of a delegation call (raw JSON Schema). */
const DELEGATION_OUTPUT = {
  schema: {
    type: 'object',
    additionalProperties: false,
    properties: {
      kind: { type: 'string', enum: ['activation', 'notice'] },
      name: { type: 'string' },
      text: { type: 'string' },
    },
    required: ['kind'],
  },
  render(_args, value) {
    if (value.kind === 'notice') return [{ type: 'text', text: value.text ?? UNSET_NOTICE }]
    return [{ type: 'text', text: 'started subagent ' + String(value.name) }]
  },
}

/**
 * Build one delegation tool bound to a subagent provider.
 * @param ctx - plugin context.
 * @param config - row config.
 * @param provider - `spawn` or `fork`.
 * @param toolName - model-facing tool name.
 * @returns the tool definition.
 */
function delegationTool(ctx, config, provider, toolName) {
  const fork = provider === 'fork'
  return defineTool({
    name: toolName,
    description: (fork
      ? 'Delegate a task to a subagent that inherits this conversation: a child agent seeded with all '
      : 'Delegate a self-contained task to a subagent (a separate agent that works in its own context) '
        + 'to offload focused, independent work — research, a scoped implementation, an analysis — '
        + 'so it does not consume this conversation\'s context. ')
      + 'Choose the child model with `tier` (cheap | flash | pro | max); the user binds each tier '
      + 'to one model. This tool starts an independently managed subagent and immediately returns '
      + 'its name.',
    parameters: {
      description: {
        type: 'string',
        required: true,
        description: 'A short (3-5 word) description of the delegated task, for display. '
          + "Use the language of the user's current request.",
      },
      prompt: {
        type: 'string',
        required: true,
        description: fork
          ? 'The task for the subagent. It already sees this conversation\'s completed turns, so build on them freely and state only what is new.'
          : 'The complete, self-contained task for the subagent. It does not share this conversation\'s context, so include everything it needs.',
      },
      tier: {
        type: 'string',
        required: true,
        enum: TIERS,
        description: 'Child model tier: cheap (least capable, cheapest), flash (everyday default), '
          + 'pro (stronger, costlier), max (strongest, most expensive). Pick by task complexity, '
          + 'not by habit.',
      },
      name: {
        type: 'string',
        description: 'Optional short name for the subagent, unique among the subagents you create: '
          + 'lower-case letters, digits, and hyphens, starting with a letter, at most 32 characters; '
          + '`lead` is reserved. Omitted names default to agent-1, agent-2, and so on.',
      },
      cwd: {
        type: 'string',
        description: 'Initial child working directory. Relative paths use your current directory; '
          + 'omitted inherits it.',
      },
    },
    output: DELEGATION_OUTPUT,
    isConcurrencySafe: () => true,
    async execute(args, exec) {
      const parent = exec.agent
      if (parent === undefined) {
        throw new Error('better-subagent: ' + toolName + ' requires a calling agent')
      }
      const tier = args.tier
      if (!TIERS.includes(tier)) {
        throw new Error('better-subagent: `tier` must be one of ' + TIERS.join(' | '))
      }
      const settings = readSettings(ctx, config)
      const route = tierRoute(settings, tier)
      if (route === undefined) {
        return {
          kind: 'notice',
          text: UNSET_NOTICE + '\ntier: "' + tier + '" is not configured.',
        }
      }
      const llm = ctx.get('llm')
      if (llm !== undefined) {
        await llm.resolveCallConfig({
          provider: route.provider,
          model: route.model,
          ...route.reasoningEffort === undefined ? {} : { reasoningEffort: route.reasoningEffort },
        }, exec.signal)
      }
      const subagents = ctx.get('subagents')
      if (subagents === undefined) throw new Error('better-subagent: the subagent service is unavailable')
      if (subagents.getProvider(provider) === undefined) {
        throw new Error('better-subagent: subagent provider "' + provider + '" is not mounted')
      }
      const maxDepth = subagents.resolveMaxDepth(config.maxDepth)
      const started = await subagents.startActivation({
        provider,
        label: args.description,
        ...args.name === undefined ? {} : { name: args.name },
        ...args.cwd === undefined ? {} : { cwd: args.cwd },
        prompt: [{ type: 'text', text: args.prompt }],
        parent,
        agentOptions: route,
        ...maxDepth === undefined ? {} : { maxDepth },
        signal: exec.signal,
        delivery: 'parent',
      })
      return { kind: 'activation', name: started.name }
    },
  })
}

/**
 * Read-only listing of the four tiers for the calling agent.
 * @param ctx - plugin context.
 * @param config - row config.
 * @returns the tool definition.
 */
function tiersTool(ctx, config) {
  return defineTool({
    name: 'list_model_tiers',
    description: 'Report the four subagent model tiers and the model the user bound to each one '
      + '(or that it is not configured). Use before delegating when the binding decides the plan.',
    parameters: {},
    output: {
      schema: { type: 'string' },
      render: (_args, value) => [{ type: 'text', text: value }],
    },
    isConcurrencySafe: () => true,
    async execute() {
      const settings = readSettings(ctx, config)
      return TIERS.map((tier) => {
        const route = tierRoute(settings, tier)
        if (route === undefined) return tier + ': not configured'
        const effort = route.reasoningEffort === undefined ? '' : ' (reasoning: ' + route.reasoningEffort + ')'
        return tier + ': ' + route.provider + '/' + route.model + effort
      }).join('\n')
    },
  })
}

/**
 * Install the tier tools into one agent scope so they shadow the shipped tools.
 * @param ctx - plugin context.
 * @param config - row config.
 * @param agent - the agent whose scope receives the tools.
 */
function installForAgent(ctx, config, agent) {
  if (installedAgents.has(agent)) return
  installedAgents.add(agent)
  const disposers = []
  try {
    for (const { toolName, provider } of TOOLS) {
      disposers.push(agent.ctx.tools.register(delegationTool(ctx, config, provider, toolName)))
    }
    disposers.push(agent.ctx.tools.register(tiersTool(ctx, config)))
  } catch (error) {
    ctx.logger.error('better-subagent: failed to install tier tools for an agent')
    ctx.logger.error(error)
    for (const dispose of disposers) {
      try { dispose() } catch { /* the scope disposes it with the agent */ }
    }
    return
  }
  try {
    // The shipped discovery tool reports the parent-route fallback, which no
    // longer describes how this plugin delegates; hide it from the model.
    disposers.push(agent.ctx.tools.restrict({ deny: ['list_subagent_models'] }))
  } catch {
    // The shipped tool is absent or not yet registered: nothing to hide.
  }
  try {
    agent.ctx.effect(() => () => {
      for (const dispose of disposers) {
        try { dispose() } catch { /* already disposed */ }
      }
    }, 'better-subagent: scoped tier tools')
  } catch {
    // Scope disposal already owns the registrations.
  }
}

/**
 * Mount the host half: the tier explanation and the per-agent tool takeover.
 * @param ctx - plugin context.
 * @param config - row config.
 */
export function apply(ctx, config) {
  ctx.systemPrompt.section({
    name: SECTION_NAME,
    order: ctx.systemPrompt.getSectionOrder('TOOL_SUBAGENT'),
    text: SECTION_TEXT,
  })
  // Serial listener: registrations land before the agent's first request.
  ctx.on('agent/created', ({ agent }) => {
    installForAgent(ctx, config, agent)
  })
}
