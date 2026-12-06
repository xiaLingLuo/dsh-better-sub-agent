// Offline harness for the Host half: compiles index.js against the installation's
// schemastery and drives apply() plus the tier tools against stubs.
const fs = require('node:fs')
const path = require('node:path')
const Module = require('node:module')

const asarModules = process.argv[2]
const indexPath = process.argv[3] ?? path.join(__dirname, '..', 'index.js')
const paths = [asarModules]
const smPath = require.resolve('@deepseek-ai/schemastery', { paths })
// index.js locates the harness packages from Electron facts; point it at this
// installation's CLI package anchor instead.
process.env.DSH_INSTALL_DIR = process.env.DSH_INSTALL_DIR
  ?? path.join(asarModules, '@deepseek-ai', 'dsh')

let src = fs.readFileSync(indexPath, 'utf8')
src = src.replace(/^import .*$/gmu, '')
src = `const { createRequire } = require('node:module')\n`
  + `const { existsSync } = require('node:fs')\n`
  + `const { dirname, join } = require('node:path')\n`
  + src
src = src.replace(/^export /gmu, '')
src += '\nmodule.exports = { apply, Config, name, inject }\n'

const holder = new Module('better-subagent.smoke.cjs', module)
holder.filename = path.join(process.cwd(), 'better-subagent.smoke.cjs')
holder.paths = Module._nodeModulePaths(process.cwd())
holder._compile(src, holder.filename)
const plugin = holder.exports

const sections = []
const listeners = []
const registered = []
const starts = []
let tierValues = {}

const fakeSettings = {
  describe: () => [{ ns: 'better-subagent', value: tierValues }],
}
const fakeSubagents = {
  getProvider: (provider) => ({ name: provider, capabilities: { depthLimit: true, agentOptions: true } }),
  resolveMaxDepth: () => 1,
  startActivation: async (spec) => {
    starts.push(spec)
    return { name: spec.name ?? 'agent-1' }
  },
}
const ctx = {
  logger: { info() {}, error() {}, warn() {} },
  systemPrompt: {
    section(definition) { sections.push(definition); return () => {} },
    getSectionOrder: () => 100,
  },
  on(event, handler) { listeners.push({ event, handler }); return () => {} },
  settings: fakeSettings,
  get(service) {
    if (service === 'subagents') return fakeSubagents
    if (service === 'llm') return { resolveCallConfig: async () => ({}) }
    return undefined
  },
}

plugin.apply(ctx, {})
console.log('section registered: ' + sections.length + ' name=' + sections[0].name)

const agent = {
  session: { id: 'session-1' },
  ctx: {
    tools: {
      register(definition) { registered.push(definition); return () => {} },
      restrict(filter) { console.log('restrict: ' + JSON.stringify(filter)); return () => {} },
    },
    effect(callback) { callback(); return () => {} },
  },
}
const created = listeners.find((entry) => entry.event === 'agent/created')
created.handler({ agent })
created.handler({ agent })
console.log('tools registered: ' + registered.map((tool) => tool.name).join(', '))
if (registered.length !== 3) throw new Error('expected 3 registrations, got ' + registered.length)

const byName = new Map(registered.map((tool) => [tool.name, tool]))

async function assertSchemas() {
  const toolsUrl = require.resolve('@deepseek-ai/dsh-tools', { paths: [asarModules] })
  const { assertSupportedJsonSchema } = require(toolsUrl)
  for (const tool of registered) {
    assertSupportedJsonSchema(tool.parameters)
    assertSupportedJsonSchema(tool.output.schema)
  }
  const spawnSchema = byName.get('subagent').parameters
  if (spawnSchema.type !== 'object' || !Array.isArray(spawnSchema.required)) {
    throw new Error('parameters were not compiled to raw JSON schema: ' + JSON.stringify(spawnSchema))
  }
  for (const field of ['description', 'prompt', 'tier']) {
    if (!spawnSchema.required.includes(field)) throw new Error('missing required field: ' + field)
  }
  if (spawnSchema.required.includes('name') || spawnSchema.required.includes('cwd')) {
    throw new Error('optional parameters must not be required')
  }
  if (!Array.isArray(spawnSchema.properties.tier.enum) || spawnSchema.properties.tier.enum.length !== 4) {
    throw new Error('tier enum missing')
  }
  console.log('schema assertions ok: required=' + JSON.stringify(spawnSchema.required))
}
const exec = { agent, signal: new AbortController().signal }

async function run() {
  await assertSchemas()
  tierValues = {}
  const unset = await byName.get('subagent').execute(
    { description: 'test', prompt: 'do it', tier: 'pro' }, exec,
  )
  console.log('unset result: ' + JSON.stringify(unset))

  tierValues = {
    cheapProvider: 'example-provider', cheapModel: 'small-model', cheapEffort: 'low',
    proProvider: 'example-provider', proModel: 'large-model',
  }
  const started = await byName.get('subagent').execute(
    { description: 'test', prompt: 'do it', tier: 'cheap', name: 'helper' }, exec,
  )
  console.log('configured result: ' + JSON.stringify(started))
  console.log('activation spec: ' + JSON.stringify({
    provider: starts[0].provider,
    label: starts[0].label,
    name: starts[0].name,
    agentOptions: starts[0].agentOptions,
    maxDepth: starts[0].maxDepth,
    delivery: starts[0].delivery,
    prompt: starts[0].prompt,
  }))
  const forkStart = await byName.get('subagent_fork').execute(
    { description: 'test', prompt: 'do it', tier: 'pro' }, exec,
  )
  console.log('fork result: ' + JSON.stringify(forkStart) + ' provider=' + starts[1].provider)
  const listing = await byName.get('list_model_tiers').execute({}, exec)
  console.log('tiers listing:\n' + listing)
  console.log('SMOKE OK')
}

run().catch((error) => {
  console.error('SMOKE FAILED: ' + (error && error.stack ? error.stack : error))
  process.exitCode = 1
})







