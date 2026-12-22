import { expect, test } from '@jest/globals'
import {
  CREATION_RULESET_NAME,
  HELPER_BOT_APP_ID,
  PROTECTION_RULESET_NAME,
  getDesiredRulesets,
  planReleaseTagRulesets,
  selectReleaseRepositories,
  type TagRuleset,
} from '../src/parts/ReleaseTagRulesets/ReleaseTagRulesets.ts'

const [creation, protection] = getDesiredRulesets('organization')

// Shape of a live GitHub response: ids, timestamps and default rule parameters are present.
const live = (desired: TagRuleset, id: number, overrides: Partial<TagRuleset> = {}): TagRuleset & Record<string, unknown> => ({
  ...desired,
  id,
  source_type: 'Repository',
  node_id: `node-${id}`,
  rules: desired.rules.map((rule) => (rule.type === 'update' ? { ...rule, parameters: { update_allows_fetch_and_merge: false } } : rule)),
  ...overrides,
})

test('organization repositories bypass creation only for org owners and the helper bot', () => {
  expect(creation.name).toBe(CREATION_RULESET_NAME)
  expect(creation.rules).toEqual([{ type: 'creation' }])
  expect(creation.bypass_actors).toEqual([
    { actor_id: null, actor_type: 'OrganizationAdmin', bypass_mode: 'always' },
    { actor_id: HELPER_BOT_APP_ID, actor_type: 'Integration', bypass_mode: 'always' },
  ])
})

test('user repositories bypass creation for the repository admin role and the helper bot', () => {
  const [userCreation] = getDesiredRulesets('user')
  expect(userCreation.bypass_actors).toEqual([
    { actor_id: 5, actor_type: 'RepositoryRole', bypass_mode: 'always' },
    { actor_id: HELPER_BOT_APP_ID, actor_type: 'Integration', bypass_mode: 'always' },
  ])
})

test('update and deletion protection has no bypass actors, so nobody can move or delete a tag', () => {
  expect(protection.name).toBe(PROTECTION_RULESET_NAME)
  expect(protection.bypass_actors).toEqual([])
  expect(protection.rules.map((rule) => rule.type).sort()).toEqual(['deletion', 'non_fast_forward', 'update'])
  expect(protection.conditions.ref_name.include).toEqual(['refs/tags/v*'])
})

test('no live rulesets means both desired rulesets are created', () => {
  const plan = planReleaseTagRulesets([], [creation, protection])
  expect(plan.map((change) => change.kind)).toEqual(['create', 'create'])
})

test('matching live rulesets are unchanged even with GitHub default and extra fields', () => {
  const plan = planReleaseTagRulesets([live(creation, 1), live(protection, 2)], [creation, protection])
  expect(plan).toEqual([
    { kind: 'unchanged', id: 1, ruleset: creation },
    { kind: 'unchanged', id: 2, ruleset: protection },
  ])
})

test('the existing example ruleset with a repository admin bypass is updated to the intended definition', () => {
  const drifted = live(protection, 2, {
    bypass_actors: [{ actor_id: 5, actor_type: 'RepositoryRole', bypass_mode: 'always' }],
    rules: [{ type: 'deletion' }, { type: 'non_fast_forward' }],
  })
  const plan = planReleaseTagRulesets([drifted], [protection])
  expect(plan).toEqual([{ kind: 'update', id: 2, ruleset: protection }])
})

test('a disabled ruleset with the intended name is updated back to active', () => {
  const disabled = live(creation, 7, { enforcement: 'disabled' })
  const plan = planReleaseTagRulesets([disabled], [creation])
  expect(plan).toEqual([{ kind: 'update', id: 7, ruleset: creation }])
})

test('ruleset names match case-insensitively', () => {
  const upper = live(protection, 3, { name: 'PROTECT RELEASE TAGS' })
  const plan = planReleaseTagRulesets([upper], [protection])
  expect(plan).toEqual([{ kind: 'update', id: 3, ruleset: protection }])
})

test('duplicate live rulesets with one desired name are rejected rather than guessed', () => {
  const first = live(protection, 4)
  const second = live(protection, 5)
  expect(() => planReleaseTagRulesets([first, second], [protection])).toThrow(
    'Duplicate tag rulesets named "Protect release tags" (ids 4, 5); resolve them manually',
  )
})

test('an unrelated tag ruleset does not count as the desired one', () => {
  const other = live(protection, 9, { name: 'Auto-imported tag delete protections' })
  const plan = planReleaseTagRulesets([other], [protection])
  expect(plan.map((change) => change.kind)).toEqual(['create'])
})

test('archived repositories and repositories without a release workflow are excluded', () => {
  const selected = selectReleaseRepositories([
    { fullName: 'lvce-editor/active-release', archived: false, hasReleaseWorkflow: true },
    { fullName: 'lvce-editor/archived-release', archived: true, hasReleaseWorkflow: true },
    { fullName: 'lvce-editor/no-release', archived: false, hasReleaseWorkflow: false },
  ])
  expect(selected).toEqual(['lvce-editor/active-release'])
})
