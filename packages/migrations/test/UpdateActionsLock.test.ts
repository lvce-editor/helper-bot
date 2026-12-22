import { expect, jest, test } from '@jest/globals'
import type { ExecFunction, ExecResult } from '../src/parts/Types/Types.ts'
import { createMockExec } from '../src/parts/CreateMockExec/CreateMockExec.ts'
import { createMockFs } from '../src/parts/CreateMockFs/CreateMockFs.ts'
import { updateActionsLock, type UpdateActionsLockOptions } from '../src/parts/UpdateActionsLock/UpdateActionsLock.ts'
import { pathToUri, resolveUri } from '../src/parts/UriUtils/UriUtils.ts'

const clonedRepoUri = pathToUri('/test/repo') + '/'
const lockUri = resolveUri('.github/workflows/actions.lock', clonedRepoUri)
const workflowUri = resolveUri('.github/workflows/ci.yml', clonedRepoUri)
const success: ExecResult = { exitCode: 0, stderr: '', stdout: '' }

type MockFs = ReturnType<typeof createMockFs>

interface TestOptions {
  readonly execFunction: jest.Mock<ExecFunction>
  readonly options: UpdateActionsLockOptions
}

const createOptions = (files: Record<string, string>, status: string, runActionsLock: (fs: MockFs) => Promise<ExecResult>): TestOptions => {
  const fs = createMockFs({ files })
  const execFunction = jest.fn<ExecFunction>(async (file, args) => {
    if (file === 'gh' && args?.[0] === 'actions-lock') {
      return runActionsLock(fs)
    }
    if (file === 'git' && args?.[0] === 'status') {
      return { ...success, stdout: status }
    }
    throw new Error(`Unexpected exec call: ${file} ${args?.join(' ')}`)
  })
  return {
    execFunction,
    options: {
      clonedRepoUri,
      exec: createMockExec(execFunction),
      fetch: globalThis.fetch,
      fs,
      repositoryName: 'repo',
      repositoryOwner: 'test',
    },
  }
}

const writeLock = async (fs: MockFs): Promise<ExecResult> => {
  await fs.writeFile(lockUri, 'new lock\n')
  return success
}

test('creates a missing lockfile with the official cli', async () => {
  const { execFunction, options } = createOptions({ [workflowUri]: 'name: CI\n' }, '?? .github/workflows/actions.lock\n', writeLock)
  expect(await updateActionsLock(options)).toStrictEqual({
    branchName: expect.stringMatching(/^feature\/update-actions-lock-\d+$/),
    changedFiles: [{ content: 'new lock\n', path: '.github/workflows/actions.lock' }],
    commitMessage: 'feature: update GitHub Actions lockfile',
    pullRequestTitle: 'feature: update GitHub Actions lockfile',
    status: 'success',
    statusCode: 201,
  })
  expect(execFunction).toHaveBeenCalledWith('gh', ['actions-lock', '--no-narrow', '--no-interactive'], { cwd: clonedRepoUri })
})

test('moves refs to their current commit when relock is set', async () => {
  const { execFunction, options } = createOptions(
    { [lockUri]: 'old lock\n', [workflowUri]: 'name: CI\n' },
    ' M .github/workflows/actions.lock\n',
    writeLock,
  )
  const result = await updateActionsLock({ ...options, relock: true })
  expect(result.changedFiles).toHaveLength(1)
  expect(execFunction).toHaveBeenCalledWith('gh', ['actions-lock', '--no-narrow', '--no-interactive', '--relock'], { cwd: clonedRepoUri })
})

test('returns no changes when the lockfile is up to date', async () => {
  const { options } = createOptions({ [lockUri]: 'lock\n', [workflowUri]: 'name: CI\n' }, '', async () => success)
  const result = await updateActionsLock(options)
  expect(result.status).toBe('success')
  expect(result.changedFiles).toStrictEqual([])
})

test('skips repositories without workflows', async () => {
  const { execFunction, options } = createOptions({ [resolveUri('package.json', clonedRepoUri)]: '{}\n' }, '', writeLock)
  const result = await updateActionsLock(options)
  expect(result.changedFiles).toStrictEqual([])
  expect(execFunction).not.toHaveBeenCalled()
})

test('returns an error when the cli fails', async () => {
  const { options } = createOptions({ [workflowUri]: 'name: CI\n' }, '', async () => {
    throw new Error('Command failed with exit code 1')
  })
  expect(await updateActionsLock(options)).toStrictEqual({
    changedFiles: [],
    errorCode: 'UPDATE_ACTIONS_LOCK_FAILED',
    errorMessage: expect.stringContaining('Failed to regenerate .github/workflows/actions.lock'),
    status: 'error',
    statusCode: 424,
  })
})
