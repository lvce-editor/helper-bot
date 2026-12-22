import type { BaseMigrationOptions, MigrationResult } from '../Types/Types.ts'
import { ERROR_CODES } from '../ErrorCodes/ErrorCodes.ts'
import { getChangedFiles } from '../GetChangedFiles/GetChangedFiles.ts'
import { createMigrationResult, emptyMigrationResult } from '../GetHttpStatusCode/GetHttpStatusCode.ts'
import { actionsLockPath, regenerateActionsLock } from '../RegenerateActionsLock/RegenerateActionsLock.ts'
import { stringifyError } from '../StringifyError/StringifyError.ts'
import { resolveUri } from '../UriUtils/UriUtils.ts'

export interface UpdateActionsLockOptions extends BaseMigrationOptions {
  // Also move refs such as v7 to the commit they currently point to
  readonly relock?: boolean
}

const workflowsPath = '.github/workflows/'

const hasWorkflows = async (options: Readonly<UpdateActionsLockOptions>): Promise<boolean> => {
  const workflowsUri = resolveUri(workflowsPath, options.clonedRepoUri)
  if (!(await options.fs.exists(workflowsUri))) {
    return false
  }
  const names = await options.fs.readdir(workflowsUri)
  return names.some((name) => name.endsWith('.yml') || name.endsWith('.yaml'))
}

export const updateActionsLock = async (options: Readonly<UpdateActionsLockOptions>): Promise<MigrationResult> => {
  try {
    if (!(await hasWorkflows(options))) {
      return emptyMigrationResult
    }
    await regenerateActionsLock({
      clonedRepoUri: options.clonedRepoUri,
      exec: options.exec,
      relock: options.relock === true,
    })
    const allChangedFiles = await getChangedFiles({
      clonedRepoUri: options.clonedRepoUri,
      exec: options.exec,
      fs: options.fs,
    })
    const changedFiles = allChangedFiles.filter((file) => file.path === actionsLockPath)
    if (changedFiles.length === 0) {
      return emptyMigrationResult
    }
    const pullRequestTitle = 'feature: update GitHub Actions lockfile'
    return createMigrationResult({
      branchName: `feature/update-actions-lock-${Date.now()}`,
      changedFiles,
      commitMessage: pullRequestTitle,
      pullRequestTitle,
      status: 'success',
    })
  } catch (error) {
    return createMigrationResult({
      errorCode: ERROR_CODES.UPDATE_ACTIONS_LOCK_FAILED,
      errorMessage: stringifyError(error),
      status: 'error',
    })
  }
}
