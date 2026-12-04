import type { ExecFunction } from '../Types/Types.ts'
import { validateUri } from '../UriUtils/UriUtils.ts'

const defaultMockExec: ExecFunction = async (_file, _args, options) => {
  if (options?.cwd) {
    validateUri(options.cwd, 'exec cwd')
  }
  return { exitCode: 0, stderr: '', stdout: '' }
}

export const createMockExec = (mockFn?: ExecFunction): ExecFunction => {
  if (mockFn) {
    return (file, args, options) => {
      if (options?.cwd) {
        validateUri(options.cwd, 'exec cwd')
      }
      return mockFn(file, args, options)
    }
  }
  return defaultMockExec
}
