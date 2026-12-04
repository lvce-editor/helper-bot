import type { BaseMigrationOptions, MigrationResult } from '../Types/Types.ts'
import { ERROR_CODES } from '../ErrorCodes/ErrorCodes.ts'
import { emptyMigrationResult, getHttpStatusCode } from '../GetHttpStatusCode/GetHttpStatusCode.ts'
import { stringifyError } from '../StringifyError/StringifyError.ts'
import { resolveUri } from '../UriUtils/UriUtils.ts'

const removeGitpodSectionContent = (content: Readonly<string>): string => {
  // Pattern to match Gitpod sections in README
  // This matches sections that start with ## Gitpod or similar headers
  // and includes content until the next header or end of file
  // Include the newline before the header to properly remove the section
  const gitpodPattern = /\n#{1,6}\s*[Gg]itpod[\s\S]*?(?=\n#{1,6}\s|$)/g

  return content.replaceAll(gitpodPattern, '')
}

export type RemoveGitpodSectionOptions = BaseMigrationOptions

export const removeGitpodSection = async (options: Readonly<RemoveGitpodSectionOptions>): Promise<MigrationResult> => {
  try {
    const readmePath = 'README.md'
    const fullPath = resolveUri(readmePath, options.clonedRepoUri)

    let originalContent: string
    try {
      originalContent = await options.fs.readFile(fullPath, 'utf8')
    } catch (error) {
      if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'ENOENT') {
        // File doesn't exist, return empty result
        return emptyMigrationResult
      }
      throw error
    }

    const updatedContent = removeGitpodSectionContent(originalContent)
    const hasChanges = originalContent !== updatedContent

    if (!hasChanges) {
      return emptyMigrationResult
    }

    const changedFiles: Array<{ path: string; content: string }> = [
      {
        content: updatedContent,
        path: readmePath,
      },
    ]

    const pullRequestTitle = 'feature: remove Gitpod section from README'

    return {
      branchName: 'feature/remove-gitpod-section',
      changedFiles,
      commitMessage: pullRequestTitle,
      pullRequestTitle,
      status: 'success',
      statusCode: 201,
    }
  } catch (error) {
    const errorResult = {
      errorCode: ERROR_CODES.REMOVE_GITPOD_SECTION_FAILED,
      errorMessage: stringifyError(error),
      status: 'error' as const,
    }
    return {
      changedFiles: [],
      errorCode: errorResult.errorCode,
      errorMessage: errorResult.errorMessage,
      status: 'error',
      statusCode: getHttpStatusCode(errorResult),
    }
  }
}
