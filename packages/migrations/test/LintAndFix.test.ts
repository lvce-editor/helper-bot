import { test, expect, jest } from '@jest/globals'
import type { PackageManifest } from '../src/parts/Types/Types.ts'
import type { ExecFunction, MigrationResult } from '../src/parts/Types/Types.ts'
import { createMockExec } from '../src/parts/CreateMockExec/CreateMockExec.ts'
import { createMockFs } from '../src/parts/CreateMockFs/CreateMockFs.ts'
import { lintAndFix } from '../src/parts/LintAndFix/LintAndFix.ts'
import { pathToUri, resolveUri } from '../src/parts/UriUtils/UriUtils.ts'

const getRequestUrl = (input: string | URL | Request): string => {
  if (typeof input === 'string') {
    return input
  }
  if (input instanceof URL) {
    return input.href
  }
  return input.url
}

const createLatestVersionsFetch = (): typeof globalThis.fetch => {
  return jest.fn(async (url: string | URL | Request) => {
    const versions: Record<string, string> = {
      'https://registry.npmjs.org/@lvce-editor/eslint-config/latest': '4.3.0',
      'https://registry.npmjs.org/eslint/latest': '9.39.2',
    }
    const requestUrl = getRequestUrl(url)
    const version = versions[requestUrl]
    if (!version) {
      throw new Error(`Unexpected fetch URL: ${requestUrl}`)
    }
    return {
      json: async () => ({ version }),
      ok: true,
    } as Response
  })
}

test('installs eslint and runs eslint --fix', async () => {
  const oldPackageJson: PackageManifest = {
    name: 'test-package',
    version: '1.0.0',
  }

  const mockPackageLockJson = JSON.stringify(
    {
      dependencies: {
        '@lvce-editor/eslint-config': {
          version: '1.0.0',
        },
        eslint: {
          version: '9.0.0',
        },
      },
      lockfileVersion: 3,
      name: 'test-package',
      version: '1.0.0',
    },
    null,
    2,
  )

  const originalFileContent = `const x = "test"\n`
  const fixedFileContent = `const x = 'test'\n`

  const clonedRepoUri = pathToUri('/test/repo') + '/'
  const mockFs = createMockFs({
    files: {
      [resolveUri('package.json', clonedRepoUri)]: JSON.stringify(oldPackageJson, null, 2) + '\n',
      [resolveUri('src/test.ts', clonedRepoUri)]: originalFileContent,
    },
  })

  const mockExecFn = jest.fn<ExecFunction>(async (file, args, options) => {
    const cwd = options?.cwd
    if (cwd === clonedRepoUri && file === 'npm' && args?.[0] === 'install' && args[1] === '--save-dev') {
      const updatedPackageJson = {
        ...oldPackageJson,
        devDependencies: {
          ...oldPackageJson.devDependencies,
          '@lvce-editor/eslint-config': '^4.0.0',
          eslint: '^9.39.2',
        },
      }
      await mockFs.writeFile(resolveUri('package.json', cwd), JSON.stringify(updatedPackageJson, null, 2) + '\n')
      await mockFs.writeFile(resolveUri('package-lock.json', cwd), mockPackageLockJson)
      return { exitCode: 0, stderr: '', stdout: '' }
    }
    if (cwd === clonedRepoUri && file === 'npm' && args?.[0] === 'ci') {
      return { exitCode: 0, stderr: '', stdout: '' }
    }
    if (cwd === clonedRepoUri && file === 'npx' && args?.[0] === 'eslint') {
      // Simulate ESLint --fix changing the file
      await mockFs.writeFile(resolveUri('src/test.ts', clonedRepoUri), fixedFileContent)
      return { exitCode: 0, stderr: '', stdout: '' }
    }
    if (cwd === clonedRepoUri && file === 'git' && args?.[0] === 'status' && args[1] === '--porcelain') {
      // Return Git status output showing modified file
      return { exitCode: 0, stderr: '', stdout: ' M src/test.ts\n' }
    }
    throw new Error(`Unexpected exec call: ${file} ${args?.join(' ')} with cwd ${cwd}`)
  })
  const mockExec = createMockExec(mockExecFn)

  const result = await lintAndFix({
    clonedRepoUri,
    exec: mockExec,
    fetch: globalThis.fetch,
    fs: mockFs,
    repositoryName: 'repo',
    repositoryOwner: 'test',
  })

  expect(result).toStrictEqual({
    branchName: expect.stringMatching(/^feature\/lint-and-fix-\d+$/),
    changedFiles: [
      {
        content: fixedFileContent,
        path: 'src/test.ts',
      },
    ],
    commitMessage: 'chore: lint and fix code',
    pullRequestTitle: 'chore: lint and fix code',
    status: 'success',
    statusCode: 201,
  })
  expect(mockExecFn).toHaveBeenCalledTimes(5)
})

test('handles missing package.json', async () => {
  const clonedRepoUri = pathToUri('/test/repo') + '/'
  const mockFs = createMockFs()
  const mockExecFn = jest.fn(async () => {
    throw new Error('Should not be called')
  })
  const mockExec = createMockExec(mockExecFn)

  const result = await lintAndFix({
    clonedRepoUri,
    exec: mockExec,
    fetch: globalThis.fetch,
    fs: mockFs,
    repositoryName: 'repo',
    repositoryOwner: 'test',
  })

  expect(result).toStrictEqual({
    branchName: '',
    changedFiles: [],
    commitMessage: '',
    pullRequestTitle: '',
    status: 'success',
    statusCode: 200,
  })
  expect(mockExecFn).not.toHaveBeenCalled()
})

test('handles case when no files need fixing', async () => {
  const oldPackageJson: PackageManifest = {
    name: 'test-package',
    version: '1.0.0',
  }

  const mockPackageLockJson = JSON.stringify(
    {
      dependencies: {
        '@lvce-editor/eslint-config': {
          version: '1.0.0',
        },
        eslint: {
          version: '9.0.0',
        },
      },
      lockfileVersion: 3,
      name: 'test-package',
      version: '1.0.0',
    },
    null,
    2,
  )

  const fileContent = `const x = 'test'\n`

  const clonedRepoUri = pathToUri('/test/repo') + '/'
  const mockFs = createMockFs({
    files: {
      [resolveUri('package.json', clonedRepoUri)]: JSON.stringify(oldPackageJson, null, 2) + '\n',
      [resolveUri('src/test.ts', clonedRepoUri)]: fileContent,
    },
  })

  const mockExecFn = jest.fn<ExecFunction>(async (file, args, options) => {
    const cwd = options?.cwd
    if (cwd === clonedRepoUri && file === 'npm' && args?.[0] === 'install' && args[1] === '--save-dev') {
      const updatedPackageJson = {
        ...oldPackageJson,
        devDependencies: {
          ...oldPackageJson.devDependencies,
          '@lvce-editor/eslint-config': '^4.0.0',
          eslint: '^9.39.2',
        },
      }
      await mockFs.writeFile(resolveUri('package.json', cwd), JSON.stringify(updatedPackageJson, null, 2) + '\n')
      await mockFs.writeFile(resolveUri('package-lock.json', cwd), mockPackageLockJson)
      return { exitCode: 0, stderr: '', stdout: '' }
    }
    if (cwd === clonedRepoUri && file === 'npm' && args?.[0] === 'ci') {
      return { exitCode: 0, stderr: '', stdout: '' }
    }
    if (cwd === clonedRepoUri && file === 'npx' && args?.[0] === 'eslint') {
      // ESLint doesn't change the file
      return { exitCode: 0, stderr: '', stdout: '' }
    }
    if (cwd === clonedRepoUri && file === 'git' && args?.[0] === 'status' && args[1] === '--porcelain') {
      // No files changed
      return { exitCode: 0, stderr: '', stdout: '' }
    }
    throw new Error(`Unexpected exec call: ${file} ${args?.join(' ')} with cwd ${cwd}`)
  })
  const mockExec = createMockExec(mockExecFn)

  const result = await lintAndFix({
    clonedRepoUri,
    exec: mockExec,
    fetch: globalThis.fetch,
    fs: mockFs,
    repositoryName: 'repo',
    repositoryOwner: 'test',
  })

  expect(result).toStrictEqual({
    branchName: expect.stringMatching(/^feature\/lint-and-fix-\d+$/),
    changedFiles: [],
    commitMessage: 'chore: lint and fix code',
    pullRequestTitle: 'chore: lint and fix code',
    status: 'success',
    statusCode: 201,
  })
  expect(mockExecFn).toHaveBeenCalledTimes(5)
})

test('skips eslint installation when @lvce-editor/eslint-config is already at latest version', async () => {
  const oldPackageJson: PackageManifest = {
    devDependencies: {
      '@lvce-editor/eslint-config': '^4.3.0',
      eslint: '^9.39.2',
    },
    name: 'test-package',
    version: '1.0.0',
  }

  const mockPackageLockJson = JSON.stringify(
    {
      dependencies: {
        '@lvce-editor/eslint-config': {
          version: '4.3.0',
        },
        eslint: {
          version: '9.39.2',
        },
      },
      lockfileVersion: 3,
      name: 'test-package',
      version: '1.0.0',
    },
    null,
    2,
  )

  const originalFileContent = `const x = "test"\n`

  const clonedRepoUri = pathToUri('/test/repo') + '/'
  const mockFs = createMockFs({
    files: {
      [resolveUri('package-lock.json', clonedRepoUri)]: mockPackageLockJson,
      [resolveUri('package.json', clonedRepoUri)]: JSON.stringify(oldPackageJson, null, 2) + '\n',
      [resolveUri('src/test.ts', clonedRepoUri)]: originalFileContent,
    },
  })

  const mockFetch = createLatestVersionsFetch()

  const mockExecFn = jest.fn<ExecFunction>(async (file, args, options) => {
    const cwd = options?.cwd
    if (cwd === clonedRepoUri && file === 'npm' && args?.[0] === 'install' && args[1] === '--save-dev') {
      throw new Error('npm install should not be called when @lvce-editor/eslint-config is already at latest version')
    }
    if (cwd === clonedRepoUri && file === 'npm' && args?.[0] === 'ci') {
      throw new Error('npm ci should not be called when skipping migration')
    }
    throw new Error(`Unexpected exec call: ${file} ${args?.join(' ')} with cwd ${cwd}`)
  })
  const mockExec = createMockExec(mockExecFn)

  const result = await lintAndFix({
    clonedRepoUri,
    exec: mockExec,
    fetch: mockFetch,
    fs: mockFs,
    repositoryName: 'repo',
    repositoryOwner: 'test',
  })

  expect(result).toStrictEqual({
    branchName: '',
    changedFiles: [],
    commitMessage: '',
    pullRequestTitle: '',
    status: 'success',
    statusCode: 200,
  })
  // Should not call npm install when versions are already up to date
  expect(mockExecFn).not.toHaveBeenCalled()
  expect(mockFetch).toHaveBeenCalledWith('https://registry.npmjs.org/@lvce-editor/eslint-config/latest')
})

test('skips eslint installation when @lvce-editor/eslint-config is already at latest version and package-lock.json does not exist', async () => {
  const oldPackageJson: PackageManifest = {
    devDependencies: {
      '@lvce-editor/eslint-config': '^4.3.0',
      eslint: '^9.39.2',
    },
    name: 'test-package',
    version: '1.0.0',
  }

  const originalFileContent = `const x = "test"\n`

  const clonedRepoUri = pathToUri('/test/repo') + '/'
  const mockFs = createMockFs({
    files: {
      [resolveUri('package.json', clonedRepoUri)]: JSON.stringify(oldPackageJson, null, 2) + '\n',
      [resolveUri('src/test.ts', clonedRepoUri)]: originalFileContent,
    },
  })

  const mockFetch = createLatestVersionsFetch()

  const mockExecFn = jest.fn<ExecFunction>(async (file, args, options) => {
    const cwd = options?.cwd
    if (cwd === clonedRepoUri && file === 'npm' && args?.[0] === 'install' && args[1] === '--save-dev') {
      throw new Error('npm install should not be called when @lvce-editor/eslint-config is already at latest version')
    }
    if (cwd === clonedRepoUri && file === 'npm' && args?.[0] === 'ci') {
      throw new Error('npm ci should not be called when skipping migration')
    }
    throw new Error(`Unexpected exec call: ${file} ${args?.join(' ')} with cwd ${cwd}`)
  })
  const mockExec = createMockExec(mockExecFn)

  const result = await lintAndFix({
    clonedRepoUri,
    exec: mockExec,
    fetch: mockFetch,
    fs: mockFs,
    repositoryName: 'repo',
    repositoryOwner: 'test',
  })

  expect(result).toStrictEqual({
    branchName: '',
    changedFiles: [],
    commitMessage: '',
    pullRequestTitle: '',
    status: 'success',
    statusCode: 200,
  })
  // Should not call npm install when versions are already up to date
  expect(mockExecFn).not.toHaveBeenCalled()
  expect(mockFetch).toHaveBeenCalledWith('https://registry.npmjs.org/@lvce-editor/eslint-config/latest')
})

test('skips eslint installation when @lvce-editor/eslint-config is already at latest version but no files need fixing', async () => {
  const oldPackageJson: PackageManifest = {
    devDependencies: {
      '@lvce-editor/eslint-config': '^4.3.0',
      eslint: '^9.39.2',
    },
    name: 'test-package',
    version: '1.0.0',
  }

  const mockPackageLockJson = JSON.stringify(
    {
      dependencies: {
        '@lvce-editor/eslint-config': {
          version: '4.3.0',
        },
        eslint: {
          version: '9.39.2',
        },
      },
      lockfileVersion: 3,
      name: 'test-package',
      version: '1.0.0',
    },
    null,
    2,
  )

  const fileContent = `const x = 'test'\n`

  const clonedRepoUri = pathToUri('/test/repo') + '/'
  const mockFs = createMockFs({
    files: {
      [resolveUri('package-lock.json', clonedRepoUri)]: mockPackageLockJson,
      [resolveUri('package.json', clonedRepoUri)]: JSON.stringify(oldPackageJson, null, 2) + '\n',
      [resolveUri('src/test.ts', clonedRepoUri)]: fileContent,
    },
  })

  const mockFetch = createLatestVersionsFetch()

  const mockExecFn = jest.fn<ExecFunction>(async (file, args, options) => {
    const cwd = options?.cwd
    if (cwd === clonedRepoUri && file === 'npm' && args?.[0] === 'install' && args[1] === '--save-dev') {
      throw new Error('npm install should not be called when @lvce-editor/eslint-config is already at latest version')
    }
    if (cwd === clonedRepoUri && file === 'npm' && args?.[0] === 'ci') {
      throw new Error('npm ci should not be called when skipping migration')
    }
    throw new Error(`Unexpected exec call: ${file} ${args?.join(' ')} with cwd ${cwd}`)
  })
  const mockExec = createMockExec(mockExecFn)

  const result = await lintAndFix({
    clonedRepoUri,
    exec: mockExec,
    fetch: mockFetch,
    fs: mockFs,
    repositoryName: 'repo',
    repositoryOwner: 'test',
  })

  expect(result).toStrictEqual({
    branchName: '',
    changedFiles: [],
    commitMessage: '',
    pullRequestTitle: '',
    status: 'success',
    statusCode: 200,
  })
  // Should not call npm install when versions are already up to date
  expect(mockExecFn).not.toHaveBeenCalled()
  expect(mockFetch).toHaveBeenCalledWith('https://registry.npmjs.org/@lvce-editor/eslint-config/latest')
})

test('runs eslint fix when force option is set even if eslint config is already at latest version', async () => {
  const oldPackageJson: PackageManifest = {
    devDependencies: {
      '@lvce-editor/eslint-config': '^4.3.0',
      eslint: '^9.39.2',
    },
    name: 'test-package',
    version: '1.0.0',
  }

  const mockPackageLockJson = JSON.stringify(
    {
      dependencies: {
        '@lvce-editor/eslint-config': {
          version: '4.3.0',
        },
        eslint: {
          version: '9.39.2',
        },
      },
      lockfileVersion: 3,
      name: 'test-package',
      version: '1.0.0',
    },
    null,
    2,
  )

  const originalFileContent = `const x = "test"\n`
  const fixedFileContent = `const x = 'test'\n`

  const clonedRepoUri = pathToUri('/test/repo') + '/'
  const mockFs = createMockFs({
    files: {
      [resolveUri('package-lock.json', clonedRepoUri)]: mockPackageLockJson,
      [resolveUri('package.json', clonedRepoUri)]: JSON.stringify(oldPackageJson, null, 2) + '\n',
      [resolveUri('src/test.ts', clonedRepoUri)]: originalFileContent,
    },
  })

  const mockFetch = createLatestVersionsFetch()

  const mockExecFn = jest.fn<ExecFunction>(async (file, args, options) => {
    const cwd = options?.cwd
    if (cwd === clonedRepoUri && file === 'npm' && args?.[0] === 'ci' && args[1] === '--ignore-scripts') {
      return { exitCode: 0, stderr: '', stdout: '' }
    }
    if (cwd === clonedRepoUri && file === 'npm' && args?.[0] === 'run' && args[1] === 'postinstall') {
      return { exitCode: 0, stderr: '', stdout: '' }
    }
    if (cwd === clonedRepoUri && file === 'npx' && args?.[0] === 'eslint') {
      // Simulate ESLint --fix changing the file
      await mockFs.writeFile(resolveUri('src/test.ts', clonedRepoUri), fixedFileContent)
      return { exitCode: 0, stderr: '', stdout: '' }
    }
    if (cwd === clonedRepoUri && file === 'git' && args?.[0] === 'status' && args[1] === '--porcelain') {
      // Return Git status output showing modified file
      return { exitCode: 0, stderr: '', stdout: ' M src/test.ts\n' }
    }
    throw new Error(`Unexpected exec call: ${file} ${args?.join(' ')} with cwd ${cwd}`)
  })
  const mockExec = createMockExec(mockExecFn)

  const result = await lintAndFix({
    clonedRepoUri,
    exec: mockExec,
    fetch: mockFetch,
    force: true,
    fs: mockFs,
    repositoryName: 'repo',
    repositoryOwner: 'test',
  })

  expect(result).toStrictEqual({
    branchName: expect.stringMatching(/^feature\/lint-and-fix-\d+$/),
    changedFiles: [
      {
        content: fixedFileContent,
        path: 'src/test.ts',
      },
    ],
    commitMessage: 'chore: lint and fix code',
    pullRequestTitle: 'chore: lint and fix code',
    status: 'success',
    statusCode: 201,
  })
  // Should run npm CI and ESLint fix even though config is already at latest version
  expect(mockExecFn).toHaveBeenCalledWith('npm', ['ci', '--ignore-scripts'], expect.objectContaining({ cwd: clonedRepoUri }))
  expect(mockExecFn).toHaveBeenCalledWith('npx', ['eslint', '.', '--fix'], expect.objectContaining({ cwd: clonedRepoUri }))
  expect(mockFetch).toHaveBeenCalledWith('https://registry.npmjs.org/@lvce-editor/eslint-config/latest')
})

test('upgrades @lvce-editor/eslint-config to latest version when outdated', async () => {
  const oldPackageJson: PackageManifest = {
    devDependencies: {
      '@lvce-editor/eslint-config': '^4.0.0',
      eslint: '^9.39.2',
    },
    name: 'test-package',
    version: '1.0.0',
  }

  const mockPackageLockJson = JSON.stringify(
    {
      dependencies: {
        '@lvce-editor/eslint-config': {
          version: '4.0.0',
        },
        eslint: {
          version: '9.39.2',
        },
      },
      lockfileVersion: 3,
      name: 'test-package',
      version: '1.0.0',
    },
    null,
    2,
  )

  const originalFileContent = `const x = "test"\n`
  const fixedFileContent = `const x = 'test'\n`

  const clonedRepoUri = pathToUri('/test/repo') + '/'
  const mockFs = createMockFs({
    files: {
      [resolveUri('package-lock.json', clonedRepoUri)]: mockPackageLockJson,
      [resolveUri('package.json', clonedRepoUri)]: JSON.stringify(oldPackageJson, null, 2) + '\n',
      [resolveUri('src/test.ts', clonedRepoUri)]: originalFileContent,
    },
  })

  const mockFetch = createLatestVersionsFetch()

  const mockExecFn = jest.fn<ExecFunction>(async (file, args, options) => {
    const cwd = options?.cwd
    if (cwd === clonedRepoUri && file === 'npm' && args?.[0] === 'ci') {
      return { exitCode: 0, stderr: '', stdout: '' }
    }
    if (
      cwd === clonedRepoUri &&
      file === 'npm' &&
      args?.[0] === 'install' &&
      args[1] === '--save-dev' &&
      args[2] === '@lvce-editor/eslint-config@4.3.0'
    ) {
      // Simulate upgrading @lvce-editor/eslint-config
      const updatedPackageJson = {
        ...oldPackageJson,
        devDependencies: {
          ...oldPackageJson.devDependencies,
          '@lvce-editor/eslint-config': '^4.3.0',
        },
      }
      await mockFs.writeFile(resolveUri('package.json', cwd), JSON.stringify(updatedPackageJson, null, 2) + '\n')
      return { exitCode: 0, stderr: '', stdout: '' }
    }
    if (cwd === clonedRepoUri && file === 'npx' && args?.[0] === 'eslint') {
      // Simulate ESLint --fix changing the file
      await mockFs.writeFile(resolveUri('src/test.ts', clonedRepoUri), fixedFileContent)
      return { exitCode: 0, stderr: '', stdout: '' }
    }
    if (cwd === clonedRepoUri && file === 'git' && args?.[0] === 'status' && args[1] === '--porcelain') {
      // Return Git status output showing modified files
      return { exitCode: 0, stderr: '', stdout: ' M package.json\n M src/test.ts\n' }
    }
    throw new Error(`Unexpected exec call: ${file} ${args?.join(' ')} with cwd ${cwd}`)
  })
  const mockExec = createMockExec(mockExecFn)

  const result = await lintAndFix({
    clonedRepoUri,
    exec: mockExec,
    fetch: mockFetch,
    fs: mockFs,
    repositoryName: 'repo',
    repositoryOwner: 'test',
  })

  expect(result).toStrictEqual({
    branchName: expect.stringMatching(/^feature\/lint-and-fix-\d+$/),
    changedFiles: expect.arrayContaining([
      {
        content: fixedFileContent,
        path: 'src/test.ts',
      },
    ]),
    commitMessage: 'chore: lint and fix code',
    pullRequestTitle: 'chore: lint and fix code',
    status: 'success',
    statusCode: 201,
  })
  // Should upgrade @lvce-editor/eslint-config to latest version
  expect(mockExecFn).toHaveBeenCalledWith(
    'npm',
    ['install', '--save-dev', '@lvce-editor/eslint-config@4.3.0'],
    expect.objectContaining({ cwd: clonedRepoUri }),
  )
  expect(mockFetch).toHaveBeenCalledWith('https://registry.npmjs.org/@lvce-editor/eslint-config/latest')
})

test('upgrades eslint when eslint config is already current', async () => {
  const clonedRepoUri = pathToUri('/test/repo') + '/'
  const oldPackageJson: PackageManifest = {
    devDependencies: {
      '@lvce-editor/eslint-config': '^4.3.0',
      eslint: '^9.38.0',
    },
    name: 'test-package',
  }
  const fs = createMockFs({
    files: {
      [resolveUri('package-lock.json', clonedRepoUri)]: '{}\n',
      [resolveUri('package.json', clonedRepoUri)]: JSON.stringify(oldPackageJson, null, 2) + '\n',
    },
  })
  const execFn = jest.fn<ExecFunction>(async (file, args, _options) => {
    if (file === 'npm' && args?.[0] === 'ci') {
      return { exitCode: 0, stderr: '', stdout: '' }
    }
    if (file === 'npm' && args?.[0] === 'install') {
      await fs.writeFile(
        resolveUri('package.json', clonedRepoUri),
        JSON.stringify({ ...oldPackageJson, devDependencies: { ...oldPackageJson.devDependencies, eslint: '^9.39.2' } }, null, 2) + '\n',
      )
      return { exitCode: 0, stderr: '', stdout: '' }
    }
    if (file === 'npx') {
      return { exitCode: 0, stderr: '', stdout: '' }
    }
    if (file === 'git') {
      return { exitCode: 0, stderr: '', stdout: ' M package.json\n' }
    }
    throw new Error(`Unexpected exec call: ${file} ${args?.join(' ')}`)
  })

  const result = await lintAndFix({
    clonedRepoUri,
    exec: createMockExec(execFn),
    fetch: createLatestVersionsFetch(),
    fs,
    repositoryName: 'repo',
    repositoryOwner: 'test',
  })

  expect(execFn).toHaveBeenCalledWith('npm', ['install', '--save-dev', 'eslint@9.39.2'], { cwd: clonedRepoUri })
  expect(result).toMatchObject({ status: 'success', statusCode: 201 })
})

test('installs @lvce-editor/eslint-config at latest version when not installed', async () => {
  const oldPackageJson: PackageManifest = {
    devDependencies: {
      eslint: '^9.39.2',
    },
    name: 'test-package',
    version: '1.0.0',
  }

  const mockPackageLockJson = JSON.stringify(
    {
      dependencies: {
        eslint: {
          version: '9.39.2',
        },
      },
      lockfileVersion: 3,
      name: 'test-package',
      version: '1.0.0',
    },
    null,
    2,
  )

  const originalFileContent = `const x = "test"\n`
  const fixedFileContent = `const x = 'test'\n`

  const clonedRepoUri = pathToUri('/test/repo') + '/'
  const mockFs = createMockFs({
    files: {
      [resolveUri('package-lock.json', clonedRepoUri)]: mockPackageLockJson,
      [resolveUri('package.json', clonedRepoUri)]: JSON.stringify(oldPackageJson, null, 2) + '\n',
      [resolveUri('src/test.ts', clonedRepoUri)]: originalFileContent,
    },
  })

  const mockFetch = createLatestVersionsFetch()

  const mockExecFn = jest.fn<ExecFunction>(async (file, args, options) => {
    const cwd = options?.cwd
    if (cwd === clonedRepoUri && file === 'npm' && args?.[0] === 'ci') {
      return { exitCode: 0, stderr: '', stdout: '' }
    }
    if (
      cwd === clonedRepoUri &&
      file === 'npm' &&
      args?.[0] === 'install' &&
      args[1] === '--save-dev' &&
      args[2] === '@lvce-editor/eslint-config@4.3.0'
    ) {
      // Simulate installing @lvce-editor/eslint-config
      const updatedPackageJson = {
        ...oldPackageJson,
        devDependencies: {
          ...oldPackageJson.devDependencies,
          '@lvce-editor/eslint-config': '^4.3.0',
        },
      }
      await mockFs.writeFile(resolveUri('package.json', cwd), JSON.stringify(updatedPackageJson, null, 2) + '\n')
      return { exitCode: 0, stderr: '', stdout: '' }
    }
    if (cwd === clonedRepoUri && file === 'npx' && args?.[0] === 'eslint') {
      // Simulate ESLint --fix changing the file
      await mockFs.writeFile(resolveUri('src/test.ts', clonedRepoUri), fixedFileContent)
      return { exitCode: 0, stderr: '', stdout: '' }
    }
    if (cwd === clonedRepoUri && file === 'git' && args?.[0] === 'status' && args[1] === '--porcelain') {
      // Return Git status output showing modified files
      return { exitCode: 0, stderr: '', stdout: ' M package.json\n M src/test.ts\n' }
    }
    throw new Error(`Unexpected exec call: ${file} ${args?.join(' ')} with cwd ${cwd}`)
  })
  const mockExec = createMockExec(mockExecFn)

  const result = await lintAndFix({
    clonedRepoUri,
    exec: mockExec,
    fetch: mockFetch,
    fs: mockFs,
    repositoryName: 'repo',
    repositoryOwner: 'test',
  })

  expect(result).toStrictEqual({
    branchName: expect.stringMatching(/^feature\/lint-and-fix-\d+$/),
    changedFiles: expect.arrayContaining([
      {
        content: fixedFileContent,
        path: 'src/test.ts',
      },
    ]),
    commitMessage: 'chore: lint and fix code',
    pullRequestTitle: 'chore: lint and fix code',
    status: 'success',
    statusCode: 201,
  })
  // Should install @lvce-editor/eslint-config at latest version
  expect(mockExecFn).toHaveBeenCalledWith(
    'npm',
    ['install', '--save-dev', '@lvce-editor/eslint-config@4.3.0'],
    expect.objectContaining({ cwd: clonedRepoUri }),
  )
  expect(mockFetch).toHaveBeenCalledWith('https://registry.npmjs.org/@lvce-editor/eslint-config/latest')
})

const workflowPath = '.github/workflows/ci.yml'
const actionsLockPath = '.github/workflows/actions.lock'

interface LintAndFixWithWorkflowOptions {
  readonly actionsLockError?: string
  readonly hasLock: boolean
}

const runLintAndFixWithWorkflow = async ({
  actionsLockError,
  hasLock,
}: LintAndFixWithWorkflowOptions): Promise<{ readonly commands: readonly string[]; readonly result: MigrationResult }> => {
  const clonedRepoUri = pathToUri('/test/repo') + '/'
  const workflowUri = resolveUri(workflowPath, clonedRepoUri)
  const lockUri = resolveUri(actionsLockPath, clonedRepoUri)
  const packageJson = { devDependencies: { '@lvce-editor/eslint-config': '^4.3.0', eslint: '^9.39.2' }, name: 'test-package' }
  const mockFs = createMockFs({
    files: {
      [resolveUri('package.json', clonedRepoUri)]: JSON.stringify(packageJson),
      [workflowUri]: '- uses: actions/checkout@v6\n',
      ...(hasLock && { [lockUri]: 'actions/checkout@v6\n' }),
    },
  })
  const commands: string[] = []
  const modified = new Set<string>()
  const mockExec = createMockExec(async (file, args = []) => {
    const command = [file, ...args].join(' ')
    commands.push(command)
    if (command === 'npx eslint . --fix') {
      await mockFs.writeFile(workflowUri, '- uses: actions/checkout@v7\n')
      modified.add(workflowPath)
    }
    if (file === 'gh') {
      if (actionsLockError) {
        throw new Error(actionsLockError)
      }
      await mockFs.writeFile(lockUri, 'actions/checkout@v7\n')
      modified.add(actionsLockPath)
    }
    return { exitCode: 0, stderr: '', stdout: file === 'git' ? Array.from(modified, (path) => ` M ${path}\n`).join('') : '' }
  })
  const result = await lintAndFix({
    clonedRepoUri,
    exec: mockExec,
    fetch: createLatestVersionsFetch(),
    force: true,
    fs: mockFs,
    repositoryName: 'repo',
    repositoryOwner: 'test',
  })
  return { commands, result }
}

test('updates the actions lockfile together with changed action versions', async () => {
  const { commands, result } = await runLintAndFixWithWorkflow({ hasLock: true })
  expect(result.changedFiles).toStrictEqual([
    { content: '- uses: actions/checkout@v7\n', path: workflowPath },
    { content: 'actions/checkout@v7\n', path: actionsLockPath },
  ])
  expect(commands).toContain('gh actions-lock --no-narrow --no-interactive')
})

test('does not add an actions lockfile to repositories without one', async () => {
  const { commands, result } = await runLintAndFixWithWorkflow({ hasLock: false })
  expect(result.changedFiles).toStrictEqual([{ content: '- uses: actions/checkout@v7\n', path: workflowPath }])
  expect(commands.some((command) => command.startsWith('gh '))).toBe(false)
})

test('returns an error instead of an outdated actions lockfile', async () => {
  const { result } = await runLintAndFixWithWorkflow({ actionsLockError: 'network error', hasLock: true })
  expect(result.status).toBe('error')
  expect(result.changedFiles).toStrictEqual([])
})
