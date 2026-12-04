import type { Dirent } from 'node:fs'
import type { BaseMigrationOptions, MigrationResult } from '../Types/Types.ts'
import { emptyMigrationResult, getHttpStatusCode } from '../GetHttpStatusCode/GetHttpStatusCode.ts'
import { normalizePath, resolveUri } from '../UriUtils/UriUtils.ts'

const WORKFLOWS_DIR = '.github/workflows'

const updateOsVersionsInYaml = (
  yamlContent: string,
  osVersions: {
    ubuntu?: string
    windows?: string
    macos?: string
  },
): string => {
  let updated = yamlContent
  if (osVersions.ubuntu) {
    updated = updated.replaceAll(/ubuntu-\d{2}\.\d{2}/g, () => `ubuntu-${osVersions.ubuntu}`)
  }
  if (osVersions.windows) {
    updated = updated.replaceAll(/windows-\d{4}/g, () => `windows-${osVersions.windows}`)
  }
  if (osVersions.macos) {
    updated = updated.replaceAll(/macos-\d+/g, () => `macos-${osVersions.macos}`)
  }
  return updated
}

export interface UpdateGithubActionsOptions extends BaseMigrationOptions {
  macos?: string
  ubuntu?: string
  windows?: string
}

const isWorkflowFile = (entry: Readonly<{ isFile: () => boolean; name: string }>): boolean => {
  return entry.isFile() && (entry.name.endsWith('.yml') || entry.name.endsWith('.yaml'))
}

const getChangedWorkflowFile = async (
  options: Readonly<UpdateGithubActionsOptions>,
  workflowsPath: string,
  entry: Readonly<{ name: string; isFile: () => boolean }>,
  osVersions: { ubuntu?: string; windows?: string; macos?: string },
): Promise<undefined | { content: string; path: string }> => {
  if (!isWorkflowFile(entry)) {
    return undefined
  }

  const fileName = entry.name
  const filePath = resolveUri(fileName, workflowsPath)
  const relativePath = normalizePath(resolveUri(fileName, WORKFLOWS_DIR))

  try {
    const content = await options.fs.readFile(filePath, 'utf8')
    const updated = updateOsVersionsInYaml(content, osVersions)
    if (updated === content) {
      return undefined
    }
    return {
      content: updated.endsWith('\n') ? updated : `${updated}\n`,
      path: relativePath,
    }
  } catch (error) {
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'ENOENT') {
      return undefined
    }
    throw error
  }
}

export const updateGithubActions = async (options: Readonly<UpdateGithubActionsOptions>): Promise<MigrationResult> => {
  try {
    const workflowsPath = resolveUri(WORKFLOWS_DIR, options.clonedRepoUri)

    // Check if workflows directory exists
    let entries: Dirent[]
    try {
      entries = await options.fs.readdir(workflowsPath, {
        withFileTypes: true,
      })
    } catch (error) {
      if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'ENOENT') {
        // No workflows directory, nothing to do
        return emptyMigrationResult
      }
      throw error
    }

    const osVersions = {
      ...(options.macos !== undefined && { macos: options.macos }),
      ...(options.ubuntu !== undefined && { ubuntu: options.ubuntu }),
      ...(options.windows !== undefined && { windows: options.windows }),
    }

    const changedFiles: Array<{ path: string; content: string }> = []

    for (const entry of entries) {
      const changedFile = await getChangedWorkflowFile(options, workflowsPath, entry, osVersions)
      if (changedFile) {
        changedFiles.push(changedFile)
      }
    }

    return {
      branchName: 'feature/update-ci-os-versions',
      changedFiles,
      commitMessage: 'ci: update CI OS versions',
      pullRequestTitle: 'ci: update CI OS versions',
      status: 'success',
      statusCode: changedFiles.length > 0 ? 201 : 200,
    }
  } catch (error) {
    const errorResult = {
      errorMessage: error instanceof Error ? error.message : String(error),
      status: 'error' as const,
    }
    return {
      changedFiles: [],
      errorMessage: errorResult.errorMessage,
      status: 'error',
      statusCode: getHttpStatusCode(errorResult),
    }
  }
}
