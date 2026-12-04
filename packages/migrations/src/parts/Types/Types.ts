import type * as FsPromises from 'node:fs/promises'

interface ExecOptions {
  readonly cwd?: string
  readonly env?: NodeJS.ProcessEnv
}

type ExecArguments = [file: string, args?: readonly string[], options?: ExecOptions]

export interface ExecResult {
  readonly exitCode: number
  readonly stderr: string
  readonly stdout: string
}

export type ExecFunction = (...args: ExecArguments) => Promise<ExecResult>

export interface BaseMigrationOptions {
  readonly clonedRepoUri: string
  readonly exec: ExecFunction
  readonly fetch: typeof globalThis.fetch
  readonly fs: typeof FsPromises & { exists: (path: string | Readonly<Buffer> | Readonly<URL>) => Promise<boolean> }
  readonly githubToken?: string
  readonly repositoryName: string
  readonly repositoryOwner: string
}

export interface ChangedFile {
  readonly content: string
  readonly path: string
  readonly type?: 'deleted'
}

interface ModernizeBranchProtectionCommand {
  readonly branch: string
  readonly type: 'modernize-branch-protection'
}

interface UpdateBranchProtectionChecksCommand {
  readonly branch: string
  readonly osVersions: {
    readonly macos?: string
    readonly ubuntu?: string
    readonly windows?: string
  }
  readonly type: 'update-branch-protection-checks'
}

export type RepoCommand = ModernizeBranchProtectionCommand | UpdateBranchProtectionChecksCommand

export interface MigrationSuccessResult {
  readonly branchName?: string
  readonly changedFiles: readonly ChangedFile[]
  readonly commitMessage?: string
  readonly data?: unknown
  readonly pullRequestTitle: string
  readonly repoCommands?: readonly RepoCommand[]
  readonly status: 'success'
  readonly statusCode: number
}

export interface MigrationErrorResult {
  readonly changedFiles: readonly ChangedFile[]
  readonly errorCode?: string
  readonly errorMessage?: string
  readonly status: 'error'
  readonly statusCode: number
}

export type MigrationResult = MigrationSuccessResult | MigrationErrorResult

export type MigrationSuccessResultWithoutStatusCode = Omit<MigrationSuccessResult, 'statusCode'>

export type MigrationErrorResultWithoutStatusCode = Omit<MigrationErrorResult, 'statusCode' | 'changedFiles'>

export type MigrationResultWithoutStatusCode = MigrationSuccessResultWithoutStatusCode | MigrationErrorResultWithoutStatusCode

export interface PackageManifest {
  readonly dependencies?: Record<string, string>
  readonly devDependencies?: Record<string, string>
  readonly optionalDependencies?: Record<string, string>
  readonly peerDependencies?: Record<string, string>
  readonly [key: string]: unknown
}
