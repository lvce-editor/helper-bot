import { NodeWorkerRpcParent } from '@lvce-editor/rpc'
import { constants, type Dirent } from 'node:fs'
import * as FsPromises from 'node:fs/promises'
import type { BaseMigrationOptions, ExecFunction, ExecResult, MigrationResult } from '../Types/Types.ts'
import { cloneRepositoryTmp } from '../CloneRepositoryTmp/CloneRepositoryTmp.ts'
import { execWorkerUrl, execWorkerUrlDev } from '../ExecWorkerUrl/ExecWorkerUrl.ts'
import { uriToPath, validateUri } from '../UriUtils/UriUtils.ts'

const workerUrl = process.env.NODE_ENV === 'production' ? execWorkerUrl : execWorkerUrlDev

interface ExecWorkerRpc {
  [Symbol.asyncDispose](): Promise<void>
  invoke<T>(method: string, ...params: readonly unknown[]): Promise<T>
}

const launchExecWorker = async (): Promise<ExecWorkerRpc> => {
  const rpc = await NodeWorkerRpcParent.create({
    commandMap: {},
    path: workerUrl,
    stdio: 'inherit',
  })

  return {
    invoke: <T>(method: string, ...params: readonly unknown[]): Promise<T> => rpc.invoke(method, ...params),
    async [Symbol.asyncDispose](): Promise<void> {
      await rpc.dispose()
    },
  }
}

const execWithWorker: ExecFunction = async (file, args, options) => {
  await using rpc = await launchExecWorker()
  const result = await rpc.invoke<ExecResult>('Exec.exec', file, args, options)
  return result
}

const wrapExeca = (): ExecFunction => {
  return execWithWorker
}

const wrapFs = (): typeof FsPromises => {
  type FileSystemPath = string | Readonly<Buffer> | Readonly<URL>
  const readdir = FsPromises.readdir as unknown as (
    path: string,
    options?: BufferEncoding | { readonly encoding?: BufferEncoding | 'buffer'; readonly recursive?: boolean; readonly withFileTypes?: boolean },
  ) => Promise<(string | Buffer | Dirent<string | Buffer>)[]>
  return {
    ...FsPromises,
    exists: async (path: FileSystemPath): Promise<boolean> => {
      const uri = validateUri(path, 'exists', true)
      const filePath = uriToPath(uri)
      try {
        await FsPromises.access(filePath, constants.F_OK)
        return true
      } catch {
        return false
      }
    },
    mkdir: async (path: FileSystemPath, options?: Parameters<typeof FsPromises.mkdir>[1]): Promise<string | undefined> => {
      const uri = validateUri(path, 'mkdir', true)
      const filePath = uriToPath(uri)
      return await FsPromises.mkdir(filePath, options)
    },
    readdir: async (path: FileSystemPath, options?: Parameters<typeof readdir>[1]): ReturnType<typeof readdir> => {
      const uri = validateUri(path, 'readdir', true)
      const filePath = uriToPath(uri)
      return await readdir(filePath, options)
    },
    readFile: async (path: FileSystemPath, encoding?: BufferEncoding): Promise<string> => {
      const uri = validateUri(path, 'readFile', true)
      const filePath = uriToPath(uri)
      const content = await FsPromises.readFile(filePath, encoding ?? null)
      if (typeof content === 'string') {
        return content
      }
      return content.toString(encoding ?? 'utf8')
    },
    rm: async (path: FileSystemPath, options?: Parameters<typeof FsPromises.rm>[1]): Promise<void> => {
      const uri = validateUri(path, 'rm', true)
      const filePath = uriToPath(uri)
      return await FsPromises.rm(filePath, options)
    },
    writeFile: async (path: FileSystemPath, data: string | Readonly<Buffer> | Readonly<Uint8Array>, options?: BufferEncoding): Promise<void> => {
      const uri = validateUri(path, 'writeFile', true)
      const filePath = uriToPath(uri)
      return await FsPromises.writeFile(filePath, data, options)
    },
  } as typeof FsPromises & { exists: (path: FileSystemPath) => Promise<boolean> }
}

export const wrapCommand = <T extends BaseMigrationOptions>(command: (options: T) => Promise<MigrationResult>) => {
  return async (options: Omit<T, 'fs' | 'clonedRepoUri' | 'fetch' | 'exec'>): Promise<MigrationResult> => {
    const exec = wrapExeca()
    const clonedRepo = await cloneRepositoryTmp(exec, options.repositoryOwner, options.repositoryName, options.githubToken)
    try {
      return await command({
        ...options,
        clonedRepoUri: clonedRepo.uri,
        exec,
        fetch: globalThis.fetch,
        fs: wrapFs(),
      } as unknown as T)
    } finally {
      await clonedRepo[Symbol.asyncDispose]()
    }
  }
}

type MigrationEnvironment = Pick<BaseMigrationOptions, 'exec' | 'fetch' | 'fs'>

export const wrapCommandWithoutClone = <T extends MigrationEnvironment>(command: (options: T) => Promise<MigrationResult>) => {
  return async (options: Omit<T, keyof MigrationEnvironment>): Promise<MigrationResult> => {
    return await command({
      ...options,
      exec: wrapExeca(),
      fetch: globalThis.fetch,
      fs: wrapFs(),
    } as unknown as T)
  }
}

export const wrapResponseCommand = (
  fn: () => Promise<Response>,
): (() => Promise<{ error?: string; headers?: Array<[string, string]>; text?: string; type: string }>) => {
  const wrapped = async (): Promise<{ error?: string; headers?: Array<[string, string]>; text?: string; type: string }> => {
    try {
      const res = await fn()
      return {
        // eslint-disable-next-line unicorn/prefer-iterator-to-array -- Headers.entries() lacks Iterator#toArray() in TypeScript's DOM types.
        headers: [...res.headers.entries()],
        text: await res.text(),
        type: 'success',
      }
    } catch (error) {
      let errorMessage: string
      if (error instanceof Error) {
        errorMessage = error.message
      } else if (error && typeof error === 'object') {
        try {
          errorMessage = JSON.stringify(error)
        } catch {
          errorMessage = 'Unknown error'
        }
      } else if (typeof error === 'string') {
        errorMessage = error
      } else if (typeof error === 'number' || typeof error === 'boolean') {
        errorMessage = String(error)
      } else {
        errorMessage = 'Unknown error'
      }
      return {
        error: errorMessage,
        type: 'error',
      }
    }
  }
  return wrapped
}

export interface FunctionOptions {
  [key: string]: unknown
  readonly githubToken?: string
  readonly repositoryName: string
  readonly repositoryOwner: string
}

export const wrapFunction = <T extends FunctionOptions, R>(
  fn: (options: T) => Promise<R>,
): ((options: T) => Promise<{ data?: R; error?: string; type: string }>) => {
  const wrapped = async (options: T): Promise<{ data?: R; error?: string; type: string }> => {
    try {
      const result = await fn(options)
      return {
        data: result,
        type: 'success',
      }
    } catch (error) {
      let errorMessage: string
      if (error instanceof Error) {
        errorMessage = error.message
      } else if (error && typeof error === 'object') {
        try {
          errorMessage = JSON.stringify(error)
        } catch {
          errorMessage = 'Unknown error'
        }
      } else if (typeof error === 'string') {
        errorMessage = error
      } else if (typeof error === 'number' || typeof error === 'boolean') {
        errorMessage = String(error)
      } else {
        errorMessage = 'Unknown error'
      }
      return {
        error: errorMessage,
        type: 'error',
      }
    }
  }
  return wrapped
}
