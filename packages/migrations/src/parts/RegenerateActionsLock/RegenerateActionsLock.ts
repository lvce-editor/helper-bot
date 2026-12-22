import type { BaseMigrationOptions } from '../Types/Types.ts'
import { stringifyError } from '../StringifyError/StringifyError.ts'
import { resolveUri } from '../UriUtils/UriUtils.ts'

export const actionsLockPath = '.github/workflows/actions.lock'

export interface RegenerateActionsLockOptions {
  readonly clonedRepoUri: string
  readonly exec: BaseMigrationOptions['exec']
  readonly relock?: boolean
}

export const hasActionsLock = async (options: Readonly<Pick<BaseMigrationOptions, 'clonedRepoUri' | 'fs'>>): Promise<boolean> => {
  return options.fs.exists(resolveUri(actionsLockPath, options.clonedRepoUri))
}

// The lockfile must only be written by the official cli, which resolves and verifies every commit.
// Without --no-narrow the cli rewrites refs like actions/checkout@v7 to a full version, which the
// github-actions/action-versions eslint rule doesn't allow.
export const regenerateActionsLock = async (options: Readonly<RegenerateActionsLockOptions>): Promise<void> => {
  const args = ['actions-lock', '--no-narrow', '--no-interactive', ...(options.relock ? ['--relock'] : [])]
  try {
    const { exitCode, stderr } = await options.exec('gh', args, {
      cwd: options.clonedRepoUri,
    })
    if (exitCode !== 0) {
      throw new Error(`gh ${args.join(' ')} exited with code ${exitCode}: ${stderr}`)
    }
  } catch (error) {
    throw new Error(`Failed to regenerate ${actionsLockPath}: ${stringifyError(error)}`, { cause: error })
  }
}
