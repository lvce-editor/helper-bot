// Release tag protection for repositories whose release.yml publishes from v* tags.
//
// Two rulesets are used on purpose. GitHub bypass actors skip every rule in the ruleset
// they belong to. A single ruleset that let the helper bot create tags would therefore
// also let it move or delete them. Splitting creation from update/deletion keeps the
// bypass list off the rules that protect existing tags.

// GitHub App ID of lvce-editor-helper-bot. Its installation tokens create release tags.
export const HELPER_BOT_APP_ID = 755618

// Repository Admin role. Used for user-owned repositories, where the owner is the only admin.
const REPOSITORY_ADMIN_ROLE_ID = 5

export const CREATION_RULESET_NAME = 'Restrict release tag creation'
export const PROTECTION_RULESET_NAME = 'Protect release tags'

export type OwnerKind = 'organization' | 'user'

interface BypassActor {
  readonly actor_id: number | null
  readonly actor_type: string
  readonly bypass_mode: string
}

interface RulesetRule {
  readonly type: string
  readonly parameters?: Readonly<Record<string, unknown>>
}

export interface TagRuleset {
  readonly id?: number
  readonly name: string
  readonly target: string
  readonly enforcement: string
  readonly conditions: {
    readonly ref_name: {
      readonly include: readonly string[]
      readonly exclude: readonly string[]
    }
  }
  readonly bypass_actors: readonly BypassActor[]
  readonly rules: readonly RulesetRule[]
}

export interface RepositoryInventoryItem {
  readonly fullName: string
  readonly archived: boolean
  readonly hasReleaseWorkflow: boolean
}

export type PlannedChange =
  | { readonly kind: 'create'; readonly ruleset: TagRuleset }
  | { readonly kind: 'update'; readonly id: number; readonly ruleset: TagRuleset }
  | { readonly kind: 'unchanged'; readonly id: number; readonly ruleset: TagRuleset }

const REF_CONDITIONS: TagRuleset['conditions'] = {
  ref_name: {
    include: ['refs/tags/v*'],
    exclude: [],
  },
}

// Creation is restricted for everyone except the bypass list. Update and deletion have no
// bypass at all, so no one, including the owner, can move or delete a published tag.
export const getDesiredRulesets = (ownerKind: OwnerKind): readonly TagRuleset[] => {
  // GitHub only accepts an Integration bypass when the App belongs to the ruleset's owner
  // organization. The helper bot releases org repositories only, so user repositories
  // list just the owner's Admin role.
  const creationBypass: readonly BypassActor[] =
    ownerKind === 'organization'
      ? [
          { actor_id: null, actor_type: 'OrganizationAdmin', bypass_mode: 'always' },
          { actor_id: HELPER_BOT_APP_ID, actor_type: 'Integration', bypass_mode: 'always' },
        ]
      : [{ actor_id: REPOSITORY_ADMIN_ROLE_ID, actor_type: 'RepositoryRole', bypass_mode: 'always' }]
  return [
    {
      name: CREATION_RULESET_NAME,
      target: 'tag',
      enforcement: 'active',
      conditions: REF_CONDITIONS,
      bypass_actors: creationBypass,
      rules: [{ type: 'creation' }],
    },
    {
      name: PROTECTION_RULESET_NAME,
      target: 'tag',
      enforcement: 'active',
      conditions: REF_CONDITIONS,
      bypass_actors: [],
      rules: [{ type: 'update' }, { type: 'deletion' }, { type: 'non_fast_forward' }],
    },
  ]
}

// Repositories without a release workflow, and archived repositories, are left alone.
export const selectReleaseRepositories = (items: readonly RepositoryInventoryItem[]): readonly string[] => {
  return items.filter((item) => !item.archived && item.hasReleaseWorkflow).map((item) => item.fullName)
}

const sortedUnique = (values: readonly string[]): readonly string[] => [...new Set(values)].sort()

// Live GitHub responses carry defaults such as `update_allows_fetch_and_merge: false`.
// Those defaults are equivalent to omitting the parameter, so they are dropped before comparing.
const meaningfulParameters = (parameters: Readonly<Record<string, unknown>> | undefined): Record<string, unknown> => {
  const result: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(parameters ?? {})) {
    if (value !== false && value !== null && value !== undefined) {
      result[key] = value
    }
  }
  return result
}

// Reduces a ruleset to the fields this tool owns, in a stable order. Unrelated fields
// that GitHub returns, such as ids, timestamps and source_type, are not compared.
const normalizeRuleset = (ruleset: TagRuleset): string => {
  const bypass = ruleset.bypass_actors
    .map((actor) => ({
      actor_id: actor.actor_id ?? null,
      actor_type: actor.actor_type,
      bypass_mode: actor.bypass_mode,
    }))
    .map((actor) => JSON.stringify(actor))
  const rules = ruleset.rules.map((rule) => JSON.stringify({ type: rule.type, parameters: meaningfulParameters(rule.parameters) }))
  const normalized = {
    name: ruleset.name,
    target: ruleset.target,
    enforcement: ruleset.enforcement,
    conditions: {
      ref_name: {
        include: sortedUnique(ruleset.conditions?.ref_name?.include ?? []),
        exclude: sortedUnique(ruleset.conditions?.ref_name?.exclude ?? []),
      },
    },
    bypass_actors: [...new Set(bypass)].sort(),
    rules: [...new Set(rules)].sort(),
  }
  return JSON.stringify(normalized)
}

export const isSameRuleset = (left: TagRuleset, right: TagRuleset): boolean => normalizeRuleset(left) === normalizeRuleset(right)

// Plans creates and updates for each desired ruleset, matched by case-insensitive name among
// the repository's own tag rulesets. Two live rulesets with one desired name are ambiguous,
// so the repository is rejected rather than guessing which one to update.
export const planReleaseTagRulesets = (live: readonly TagRuleset[], desired: readonly TagRuleset[]): readonly PlannedChange[] => {
  return desired.map((item): PlannedChange => {
    const matches = live.filter((candidate) => candidate.name.toLowerCase() === item.name.toLowerCase())
    if (matches.length === 0) {
      return { kind: 'create', ruleset: item }
    }
    if (matches.length > 1) {
      const ids = matches.map((match) => String(match.id ?? '?')).join(', ')
      throw new Error(`Duplicate tag rulesets named ${JSON.stringify(item.name)} (ids ${ids}); resolve them manually`)
    }
    const [match] = matches
    if (match.id === undefined) {
      throw new Error(`Tag ruleset ${JSON.stringify(item.name)} has no id`)
    }
    if (isSameRuleset(match, item)) {
      return { kind: 'unchanged', id: match.id, ruleset: item }
    }
    return { kind: 'update', id: match.id, ruleset: item }
  })
}

// Request body for the create and update endpoints. Ids belong to the URL, not the body.
export const toRequestBody = (ruleset: TagRuleset): Omit<TagRuleset, 'id'> => {
  return {
    name: ruleset.name,
    target: ruleset.target,
    enforcement: ruleset.enforcement,
    conditions: ruleset.conditions,
    bypass_actors: ruleset.bypass_actors,
    rules: ruleset.rules,
  }
}
