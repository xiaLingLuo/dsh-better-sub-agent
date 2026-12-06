/**
 * better-subagent — client half.
 *
 * Settings surface with one model (and optional reasoning effort) per tier.
 * Copy follows the app language: Chinese and English dictionaries are
 * registered on the client locale service.
 */
window.__ModuleLoader__.load({
  id: 'better-subagent',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    /** Host settings namespace = plugin row id. */
    const NS = 'better-subagent'
    /** Client locale namespace owned by this plugin. */
    const LOCALE_NS = 'settings.better-subagent'

    /** Client dictionaries. Missing locales fall back through the locale chain. */
    const EN = {
      title: 'Better subagent',
      summary: 'Tier-based subagent delegation: bind one model (and optional reasoning effort) per tier.',
      intro: 'Bind one model to each subagent tier. The model chooses a tier per task; a tier left unset makes delegation return a notice that asks the user to configure it. Reasoning effort is optional: empty uses the model\'s own default.',
      model: 'Model',
      effort: 'Reasoning effort',
      effortDefault: 'default',
      notSet: '— Not set —',
      loadingModels: 'Loading models…',
      catalogError: 'Could not load the model catalogue.',
      retry: 'Retry',
      loading: 'Loading settings…',
      unavailable: 'The Host does not serve the better-subagent settings namespace.',
      save: 'Save',
      saving: 'Saving…',
      discard: 'Discard',
      saved: 'Saved. Applies to the next delegation, including running sessions.',
      conflict: 'Not saved: settings changed elsewhere. Reopen this page and try again.',
      saveFailed: 'Save failed: {message}',
      footnote: 'Each tier allows one model at a time. The same model may be bound to several tiers.',
      tierCheap: 'Cheap',
      tierFlash: 'Flash',
      tierPro: 'Pro',
      tierMax: 'Max',
      hintCheap: 'Least capable and cheapest: formatting, simple rewrites, batch renames, rough summaries.',
      hintFlash: 'Everyday default: routine edits, single-file refactors, lookups, summarization.',
      hintPro: 'Stronger and costlier: multi-file changes, clear-acceptance implementations, deeper debugging.',
      hintMax: 'Strongest and most expensive: hard reasoning, architecture-level design, ambiguous trade-offs.',
    }

    const ZH = {
      title: '更好的子代理',
      summary: '按档位委派子代理：为每个档位绑定一个模型（可选推理强度）。',
      intro: '为四个子代理档位各绑定一个模型。模型会按任务选择档位；未配置的档位会让委派返回提示，要求用户先完成设置。推理强度可选，留空则使用模型自身的默认档。',
      model: '模型',
      effort: '推理强度',
      effortDefault: '默认',
      notSet: '— 未设置 —',
      loadingModels: '正在加载模型…',
      catalogError: '模型目录加载失败。',
      retry: '重试',
      loading: '正在加载设置…',
      unavailable: 'Host 未提供 better-subagent 设置命名空间。',
      save: '保存',
      saving: '保存中…',
      discard: '放弃修改',
      saved: '已保存。对下一次委派生效（包括正在运行的会话）。',
      conflict: '未保存：设置已在别处修改。请重新打开本页再试。',
      saveFailed: '保存失败：{message}',
      footnote: '每个档位同时只能绑定一个模型；同一个模型可以绑定到多个档位。',
      tierCheap: '便宜',
      tierFlash: '快速',
      tierPro: '进阶',
      tierMax: '旗舰',
      hintCheap: '能力最弱、成本最低：格式化、简单改写、批量重命名、粗略摘要。',
      hintFlash: '日常默认档：常规改动、单文件重构、检索与归纳。',
      hintPro: '更强也更贵：多文件改动、有明确验收标准的实现、需要更多上下文的调试。',
      hintMax: '最强也最贵：高难度推理、架构级设计、需求模糊时的方案权衡。',
    }

    /** Tier rows in ascending capability order. */
    const TIERS = [
      { id: 'cheap', titleKey: 'tierCheap', hintKey: 'hintCheap' },
      { id: 'flash', titleKey: 'tierFlash', hintKey: 'hintFlash' },
      { id: 'pro', titleKey: 'tierPro', hintKey: 'hintPro' },
      { id: 'max', titleKey: 'tierMax', hintKey: 'hintMax' },
    ]

    const EFFORT_SUGGESTIONS = ['off', 'low', 'medium', 'high', 'max']

    const labelStyle = {
      display: 'block',
      fontSize: '0.8125rem',
      fontWeight: 600,
      marginBottom: 4,
      opacity: 0.85,
    }
    const hintStyle = {
      display: 'block',
      fontSize: '0.75rem',
      opacity: 0.7,
      marginBottom: 6,
      lineHeight: 1.45,
    }
    const controlStyle = {
      width: '100%',
      boxSizing: 'border-box',
      padding: '6px 8px',
      borderRadius: 6,
      border: '1px solid rgba(127, 127, 127, 0.4)',
      background: 'transparent',
      color: 'inherit',
      font: 'inherit',
      fontSize: '0.8125rem',
    }
    const rowStyle = {
      border: '1px solid rgba(127, 127, 127, 0.25)',
      borderRadius: 8,
      padding: '10px 12px',
      marginBottom: 10,
    }
    const gridStyle = {
      display: 'grid',
      gridTemplateColumns: 'minmax(0, 1.6fr) minmax(0, 1fr)',
      gap: 8,
      alignItems: 'end',
    }
    const buttonStyle = {
      padding: '6px 14px',
      borderRadius: 6,
      border: '1px solid rgba(127, 127, 127, 0.45)',
      background: 'transparent',
      color: 'inherit',
      font: 'inherit',
      fontSize: '0.8125rem',
      cursor: 'pointer',
    }

    /** Empty draft: one record per tier. */
    function emptyDraft() {
      const draft = {}
      for (const tier of TIERS) draft[tier.id] = { provider: '', model: '', effort: '' }
      return draft
    }

    /** Read the four tiers out of a resolved settings value. */
    function fromValue(value) {
      const draft = emptyDraft()
      const source = value === undefined || value === null ? {} : value
      for (const tier of TIERS) {
        draft[tier.id] = {
          provider: typeof source[tier.id + 'Provider'] === 'string' ? source[tier.id + 'Provider'] : '',
          model: typeof source[tier.id + 'Model'] === 'string' ? source[tier.id + 'Model'] : '',
          effort: typeof source[tier.id + 'Effort'] === 'string' ? source[tier.id + 'Effort'] : '',
        }
      }
      return draft
    }

    /** Subscribe to one form snapshot. */
    function useFormSnapshot(form) {
      const [snapshot, setSnapshot] = React.useState(() => form.getSnapshot())
      React.useEffect(() => form.subscribe(() => setSnapshot(form.getSnapshot())), [form])
      return snapshot
    }

    /** Re-render when the app language changes; texts read the active locale at call time. */
    function useLocaleRevision(ctx) {
      return React.useSyncExternalStore(
        (listener) => ctx.locale.subscribe(listener),
        () => ctx.locale.getSnapshot().revision,
        () => 0,
      )
    }

    /**
     * Load the live model catalogue. The attempt counter is the only retry
     * trigger; catalog state itself is never a dependency, so starting the
     * request cannot cancel it through that state change.
     */
    function useCatalog(ctx) {
      const [state, setState] = React.useState({ status: 'idle', groups: [] })
      const [attempt, setAttempt] = React.useState(0)
      React.useEffect(() => {
        let cancelled = false
        setState({ status: 'loading', groups: [] })
        Promise.resolve(ctx.remote.session.modelCatalog())
          .then((response) => {
            if (cancelled) return
            if (response !== undefined && response.ok === true && response.value !== undefined) {
              setState({ status: 'ready', groups: response.value.groups ?? [] })
            } else {
              setState({ status: 'error', groups: [] })
            }
          })
          .catch(() => {
            if (!cancelled) setState({ status: 'error', groups: [] })
          })
        return () => { cancelled = true }
      }, [ctx, attempt])
      return [state, () => setAttempt((value) => value + 1)]
    }

    /** One tier row: model select + effort input. */
    function TierRow(props) {
      const { tier, catalog, value, saving, t, onChange } = props
      const options = []
      for (const group of catalog.groups) {
        for (const model of group.models) {
          options.push({
            key: group.id + '\u0000' + model.id,
            provider: group.id,
            model: model.id,
            label: group.name + ' · ' + model.name,
          })
        }
      }
      const currentKey = value.provider === '' || value.model === '' ? '' : value.provider + '\u0000' + value.model
      const effortListId = 'better-subagent-efforts-' + tier.id
      const placeholder = catalog.status === 'loading' ? t('loadingModels') : t('notSet')
      return h('div', { style: rowStyle },
        h('span', { style: labelStyle }, t(tier.titleKey)),
        h('span', { style: hintStyle }, t(tier.hintKey)),
        h('div', { style: gridStyle },
          h('div', null,
            h('label', { style: hintStyle, htmlFor: 'better-subagent-model-' + tier.id }, t('model')),
            h('select', {
              id: 'better-subagent-model-' + tier.id,
              style: controlStyle,
              disabled: saving,
              value: currentKey,
              onChange: (event) => {
                const chosenKey = event.target.value
                if (chosenKey === '') {
                  onChange(tier.id, { provider: '', model: '', effort: value.effort })
                  return
                }
                const chosen = options.find((option) => option.key === chosenKey)
                if (chosen === undefined) return
                onChange(tier.id, { provider: chosen.provider, model: chosen.model, effort: value.effort })
              },
            },
            h('option', { value: '' }, placeholder),
            options.map((option) => h('option', { key: option.key, value: option.key }, option.label)))),
          h('div', null,
            h('label', { style: hintStyle, htmlFor: 'better-subagent-effort-' + tier.id }, t('effort')),
            h('input', {
              id: 'better-subagent-effort-' + tier.id,
              style: controlStyle,
              disabled: saving,
              list: effortListId,
              value: value.effort,
              placeholder: t('effortDefault'),
              onChange: (event) => onChange(tier.id, {
                provider: value.provider, model: value.model, effort: event.target.value,
              }),
            }),
            h('datalist', { id: effortListId },
              EFFORT_SUGGESTIONS.map((effort) => h('option', { key: effort, value: effort }))))))
    }

    /** The settings card itself. */
    function Card(props) {
      const form = props.configForm
      const ctx = props.pluginContext
      const t = props.tr
      useLocaleRevision(ctx)
      const snapshot = useFormSnapshot(form)
      const [catalog, retryCatalog] = useCatalog(ctx)
      const [draft, setDraft] = React.useState(emptyDraft)
      const [dirty, setDirty] = React.useState(false)
      const [saving, setSaving] = React.useState(false)
      const [message, setMessage] = React.useState('')
      const syncedRevision = React.useRef(undefined)

      React.useEffect(() => {
        if (snapshot.status !== 'ready' || dirty) return
        if (syncedRevision.current === snapshot.revision) return
        syncedRevision.current = snapshot.revision
        setDraft(fromValue(snapshot.value))
      }, [snapshot, dirty])

      if (props.view === 'summary') return h('span', null, t('summary'))
      if (snapshot.status === 'loading') return h('p', null, t('loading'))
      if (snapshot.status === 'unavailable') return h('p', null, t('unavailable'))

      const changed = (tierId, next) => {
        setDraft((previous) => ({ ...previous, [tierId]: next }))
        setDirty(true)
        setMessage('')
      }

      const save = async () => {
        if (saving) return
        setSaving(true)
        setMessage('')
        const ops = []
        for (const tier of TIERS) {
          const value = draft[tier.id]
          const configured = value.provider !== '' && value.model !== ''
          if (configured) {
            ops.push({ op: 'set', path: [tier.id + 'Provider'], value: value.provider })
            ops.push({ op: 'set', path: [tier.id + 'Model'], value: value.model })
            if (value.effort !== '') ops.push({ op: 'set', path: [tier.id + 'Effort'], value: value.effort })
            else ops.push({ op: 'unset', path: [tier.id + 'Effort'] })
          } else {
            ops.push({ op: 'unset', path: [tier.id + 'Provider'] })
            ops.push({ op: 'unset', path: [tier.id + 'Model'] })
            ops.push({ op: 'unset', path: [tier.id + 'Effort'] })
          }
        }
        try {
          const accepted = await form.mutate(ops, snapshot.revision)
          if (accepted) {
            setDirty(false)
            setMessage(t('saved'))
          } else {
            setMessage(t('conflict'))
          }
        } catch (error) {
          setMessage(t('saveFailed', { message: String(error && error.message ? error.message : error) }))
        } finally {
          setSaving(false)
        }
      }

      const reset = () => {
        syncedRevision.current = undefined
        setDraft(fromValue(snapshot.value))
        setDirty(false)
        setMessage('')
      }

      return h('div', null,
        h('p', { style: { fontSize: '0.8125rem', opacity: 0.75, lineHeight: 1.5, marginTop: 0 } }, t('intro')),
        TIERS.map((tier) => h(TierRow, {
          key: tier.id,
          tier,
          catalog,
          value: draft[tier.id],
          saving,
          t,
          onChange: changed,
        })),
        catalog.status === 'error'
          ? h('p', { style: { fontSize: '0.75rem', display: 'flex', gap: 8, alignItems: 'center', opacity: 0.8 } },
            t('catalogError'),
            h('button', { type: 'button', style: buttonStyle, onClick: retryCatalog }, t('retry')))
          : null,
        h('div', { style: { display: 'flex', gap: 8, alignItems: 'center' } },
          h('button', { type: 'button', style: buttonStyle, disabled: saving || !snapshot.writable, onClick: save },
            saving ? t('saving') : t('save')),
          h('button', { type: 'button', style: buttonStyle, disabled: saving || !dirty, onClick: reset }, t('discard')),
          message === '' ? null : h('span', { style: { fontSize: '0.75rem', opacity: 0.75 } }, message)),
        h('p', { style: { fontSize: '0.75rem', opacity: 0.6, lineHeight: 1.45, marginBottom: 0 } }, t('footnote')))
    }

    return {
      inject: ['slots', 'locale', 'configForms', 'remote', 'remote.session'],
      apply(ctx) {
        const t = ctx.locale.bind(LOCALE_NS)
        ctx.effect(() => ctx.locale.register(LOCALE_NS, { en: EN, zh: ZH }), 'better-subagent: dictionaries')
        const form = ctx.configForms.get(NS)
        const face = () => ({ configForm: form, pluginContext: ctx, tr: t })
        const label = () => t('title')
        // One card, three seats: a Settings page of its own (the most
        // discoverable), the Plugins page's built-in-configuration group, and
        // the bundle row's configure control.
        const seats = [
          () => ctx.slots.inject('settings.section', () => ctx.slots.register({
            name: 'settings.section', id: NS, order: 50, label, inject: face,
          }, Card)),
          () => ctx.slots.inject('plugins.item', () => ctx.slots.register({
            name: 'plugins.item', id: NS, order: 20, label, inject: face,
          }, Card)),
          () => ctx.slots.inject('plugins.row.config', () => ctx.slots.register({
            name: 'plugins.row.config', key: 'better-subagent#better-subagent', inject: face,
          }, Card)),
        ]
        ctx.effect(() => ctx.configForms.whileServed([NS], () => {
          const disposers = seats.map((seat) => seat())
          return () => { for (const dispose of disposers) dispose() }
        }), 'better-subagent: settings surfaces')
      },
    }
  },
})


