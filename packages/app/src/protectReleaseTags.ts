// Idempotent tag-ruleset reconciler for release repositories.
//
// Usage:
//   node packages/app/src/protectReleaseTags.ts [--repo OWNER/NAME]... [--apply] [--out DIR]
//
// Without --apply nothing is written. All GitHub access goes through the gh CLI, using
// the active account, which must be levivilet. Repository, ruleset and release-workflow
// reads happen for every eligible repository before any write is planned.

import { spawn } from 'node:child_process'
import { mkdir, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import {
  getDesiredRulesets,
  isSameRuleset,
  planReleaseTagRulesets,
  selectReleaseRepositories,
  toRequestBody,
  type OwnerKind,
  type PlannedChange,
  type RepositoryInventoryItem,
  type TagRuleset,
} from './parts/ReleaseTagRulesets/ReleaseTagRulesets.ts'

const REQUIRED_LOGIN = 'levivilet'
const CONCURRENCY = 4
const OWNERS: readonly { readonly login: string; readonly kind: OwnerKind }[] = [
  { login: 'lvce-editor', kind: 'organization' },
  { login: 'levivilet', kind: 'user' },
]

interface GhError extends Error {
  readonly status: number | undefined
}

const runGh = (args: readonly string[], input?: string): Promise<string> => {
  return new Promise((resolve, reject) => {
    const child = spawn('gh', [...args], { stdio: ['pipe', 'pipe', 'pipe'] })
    let stdout = ''
    let stderr = ''
    child.stdout.on('data', (chunk) => {
      stdout += String(chunk)
    })
    child.stderr.on('data', (chunk) => {
      stderr += String(chunk)
    })
    child.on('error', reject)
    child.on('close', (code) => {
      if (code === 0) {
        resolve(stdout)
        return
      }
      const match = /HTTP (\d{3})/.exec(stderr)
      const error = new Error(`gh ${args.join(' ')} exited with ${code}: ${stderr.trim()}`) as GhError
      Object.assign(error, { status: match ? Number(match[1]) : undefined })
      reject(error)
    })
    child.stdin.end(input ?? '')
  })
}

const ghJson = async (args: readonly string[], input?: string): Promise<any> => JSON.parse(await runGh(args, input))

const isNotFound = (error: unknown): boolean => error instanceof Error && (error as GhError).status === 404

const mapWithConcurrency = async <T, R>(items: readonly T[], limit: number, fn: (item: T) => Promise<R>): Promise<readonly R[]> => {
  const results = new Array<R>(items.length)
  let next = 0
  const worker = async (): Promise<void> => {
    while (next < items.length) {
      const index = next++
      results[index] = await fn(items[index])
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker))
  return results
}

const listInventory = async (owner: { readonly login: string; readonly kind: OwnerKind }): Promise<readonly string[]> => {
  const path =
    owner.kind === 'organization' ? `orgs/${owner.login}/repos?type=all&per_page=100` : `users/${owner.login}/repos?type=owner&per_page=100`
  const output = await runGh(['api', '--paginate', path, '--jq', '.[].full_name'])
  return output.split('\n').filter((line) => line.length > 0)
}

const hasReleaseWorkflow = async (fullName: string): Promise<boolean> => {
  try {
    const type = await runGh(['api', `repos/${fullName}/contents/.github/workflows/release.yml`, '--jq', '.type'])
    return type.trim() === 'file'
  } catch (error) {
    if (isNotFound(error)) {
      return false
    }
    throw error
  }
}

const getRepositoryMeta = async (fullName: string): Promise<{ readonly archived: boolean }> => {
  const meta = await ghJson(['api', `repos/${fullName}`])
  return { archived: Boolean(meta.archived) }
}

// Only repository-level rulesets are listed. Organization rulesets are read-only here.
const listLiveTagRulesets = async (fullName: string): Promise<readonly TagRuleset[]> => {
  const output = await runGh([
    'api',
    '--paginate',
    `repos/${fullName}/rulesets?includes_parents=false&per_page=100`,
    '--jq',
    '.[] | select(.target == "tag") | .id',
  ])
  const ids = output
    .split('\n')
    .filter((line) => line.length > 0)
    .map((line) => Number(line))
  return Promise.all(ids.map((id) => ghJson(['api', `repos/${fullName}/rulesets/${id}`]) as Promise<TagRuleset>))
}

interface RepositoryResult {
  readonly repository: string
  readonly ownerKind: OwnerKind
  readonly changes: readonly string[]
  readonly error?: string
}

const describeChange = (change: PlannedChange): string => {
  switch (change.kind) {
    case 'create':
      return `create ${JSON.stringify(change.ruleset.name)}`
    case 'update':
      return `update ${JSON.stringify(change.ruleset.name)} (id ${change.id})`
    case 'unchanged':
      return `unchanged ${JSON.stringify(change.ruleset.name)} (id ${change.id})`
  }
}

const writeChange = async (fullName: string, change: PlannedChange): Promise<number> => {
  if (change.kind === 'unchanged') {
    return change.id
  }
  const body = JSON.stringify(toRequestBody(change.ruleset))
  if (change.kind === 'create') {
    const created = await ghJson(['api', '--method', 'POST', `repos/${fullName}/rulesets`, '--input', '-'], body)
    return created.id
  }
  await ghJson(['api', '--method', 'PUT', `repos/${fullName}/rulesets/${change.id}`, '--input', '-'], body)
  return change.id
}

const processRepository = async (fullName: string, ownerKind: OwnerKind, apply: boolean, outDir: string): Promise<RepositoryResult> => {
  const before = await listLiveTagRulesets(fullName)
  const desired = getDesiredRulesets(ownerKind)
  const plan = planReleaseTagRulesets(before, desired)
  const changes = plan.map(describeChange)
  if (apply) {
    for (const change of plan) {
      if (change.kind === 'unchanged') {
        continue
      }
      const id = await writeChange(fullName, change)
      const readback = (await ghJson(['api', `repos/${fullName}/rulesets/${id}`])) as TagRuleset
      if (!isSameRuleset(readback, change.ruleset)) {
        throw new Error(`Readback of ruleset ${id} does not match the desired definition in ${fullName}`)
      }
    }
    const after = await listLiveTagRulesets(fullName)
    const remaining = planReleaseTagRulesets(after, desired).filter((change) => change.kind !== 'unchanged')
    if (remaining.length > 0) {
      throw new Error(`Re-plan after apply still reports ${remaining.length} change(s) in ${fullName}`)
    }
    await saveEvidence(outDir, fullName, { before, plan, after })
  } else {
    await saveEvidence(outDir, fullName, { before, plan })
  }
  return { repository: fullName, ownerKind, changes }
}

const saveEvidence = async (outDir: string, fullName: string, evidence: unknown): Promise<void> => {
  const fileName = `${fullName.replace('/', '__')}.json`
  await writeFile(join(outDir, fileName), `${JSON.stringify(evidence, null, 2)}\n`)
}

const parseArguments = (argv: readonly string[]): { readonly apply: boolean; readonly repos: readonly string[]; readonly outDir: string } => {
  let apply = false
  const repos: string[] = []
  let outDir = join(
    process.env.XDG_STATE_HOME ?? join(homedir(), '.local', 'state'),
    'release-tag-rulesets',
    new Date().toISOString().replaceAll(':', '-'),
  )
  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index]
    if (arg === '--apply') {
      apply = true
    } else if (arg === '--repo') {
      const value = argv[++index]
      if (!value || !/^[\w.-]+\/[\w.-]+$/.test(value)) {
        throw new Error(`--repo requires OWNER/NAME`)
      }
      repos.push(value)
    } else if (arg === '--out') {
      const value = argv[++index]
      if (!value) {
        throw new Error('--out requires a directory')
      }
      outDir = value
    } else {
      throw new Error(`Unknown argument ${arg}`)
    }
  }
  return { apply, repos, outDir }
}

const main = async (): Promise<number> => {
  const { apply, repos, outDir } = parseArguments(process.argv.slice(2))
  const login = (await runGh(['api', 'user', '--jq', '.login'])).trim()
  if (login !== REQUIRED_LOGIN) {
    throw new Error(`Active GitHub account is ${login}; switch to ${REQUIRED_LOGIN} before running this script`)
  }
  await mkdir(outDir, { recursive: true })

  const ownerByRepo = new Map<string, OwnerKind>()
  for (const owner of OWNERS) {
    for (const fullName of await listInventory(owner)) {
      if (repos.length > 0 && !repos.includes(fullName)) {
        continue
      }
      ownerByRepo.set(fullName, owner.kind)
    }
  }
  for (const repo of repos) {
    if (!ownerByRepo.has(repo)) {
      throw new Error(`${repo} is not in an owned inventory`)
    }
  }
  const names = [...ownerByRepo.keys()].sort()
  const inventory: readonly RepositoryInventoryItem[] = await mapWithConcurrency(names, CONCURRENCY, async (fullName) => {
    const meta = await getRepositoryMeta(fullName)
    const release = meta.archived ? false : await hasReleaseWorkflow(fullName)
    return { fullName, archived: meta.archived, hasReleaseWorkflow: release }
  })
  const targets = selectReleaseRepositories(inventory)
  await writeFile(join(outDir, 'inventory.json'), `${JSON.stringify(inventory, null, 2)}\n`)
  process.stdout.write(`${apply ? 'APPLY' : 'DRY RUN'}: ${targets.length} repositories with a release workflow (of ${names.length} owned)\n`)

  const results = await mapWithConcurrency(targets, CONCURRENCY, async (fullName) => {
    try {
      return { ok: true as const, result: await processRepository(fullName, ownerByRepo.get(fullName) ?? 'user', apply, outDir) }
    } catch (error) {
      return { ok: false as const, repository: fullName, message: error instanceof Error ? error.message : String(error) }
    }
  })

  let failures = 0
  let changed = 0
  for (const entry of results) {
    if (!entry.ok) {
      failures++
      process.stdout.write(`ERROR ${entry.repository}: ${entry.message}\n`)
      continue
    }
    const { repository, changes } = entry.result
    const writes = changes.filter((change) => !change.startsWith('unchanged'))
    if (writes.length > 0) {
      changed++
    }
    process.stdout.write(`${repository}: ${changes.join('; ')}\n`)
  }
  await writeFile(join(outDir, 'summary.json'), `${JSON.stringify({ apply, targets: targets.length, changed, failures, results }, null, 2)}\n`)
  process.stdout.write(`Repositories ${apply ? 'written' : 'that would change'}: ${changed}; failures: ${failures}; evidence: ${outDir}\n`)
  return failures === 0 ? 0 : 1
}

const exitCode = await main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`)
  return 2
})
process.exitCode = exitCode
