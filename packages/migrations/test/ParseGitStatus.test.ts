import { test, expect } from '@jest/globals'
import { parseGitStatus } from '../src/parts/GetChangedFiles/ParseGitStatus.ts'

test.each([
  { description: 'parses modified file', filePath: 'src/file.ts', output: ' M src/file.ts', status: ' M' },
  { description: 'parses staged modified file', filePath: 'src/file.ts', output: 'M  src/file.ts', status: 'M ' },
  { description: 'parses added file', filePath: 'src/new-file.ts', output: 'A  src/new-file.ts', status: 'A ' },
  { description: 'parses untracked file', filePath: 'src/untracked.ts', output: '?? src/untracked.ts', status: '??' },
  { description: 'parses deleted file', filePath: 'src/deleted.ts', output: ' D src/deleted.ts', status: ' D' },
  { description: 'parses staged deleted file', filePath: 'src/deleted.ts', output: 'D  src/deleted.ts', status: 'D ' },
  { description: 'parses renamed file', filePath: 'src/old.ts -> src/new.ts', output: 'R  src/old.ts -> src/new.ts', status: 'R ' },
  { description: 'parses file with spaces in path', filePath: 'src/file with spaces.ts', output: ' M src/file with spaces.ts', status: ' M' },
  { description: 'parses file in root directory', filePath: 'README.md', output: ' M README.md', status: ' M' },
  { description: 'handles output with whitespace-only lines', filePath: 'src/file.ts', output: '   \n\t\n M src/file.ts', status: ' M' },
  { description: 'handles file path with leading spaces after status', filePath: 'src/file.ts', output: ' M  src/file.ts', status: ' M' },
  { description: 'handles file path with trailing spaces', filePath: 'src/file.ts', output: ' M src/file.ts   ', status: ' M' },
  { description: 'handles both modified in index and working tree', filePath: 'src/file.ts', output: 'MM src/file.ts', status: 'MM' },
  { description: 'handles copied file', filePath: 'src/original.ts -> src/copy.ts', output: 'C  src/original.ts -> src/copy.ts', status: 'C ' },
  { description: 'handles file with unicode characters in path', filePath: 'src/文件.ts', output: ' M src/文件.ts', status: ' M' },
] as const)('$description', ({ filePath, output, status }) => {
  expect(parseGitStatus(output)).toStrictEqual([{ filePath, status }])
})

test('parses multiple files', () => {
  const output = ` M src/file1.ts
A  src/file2.ts
?? src/file3.ts`
  const result = parseGitStatus(output)

  expect(result).toStrictEqual([
    {
      filePath: 'src/file1.ts',
      status: ' M',
    },
    {
      filePath: 'src/file2.ts',
      status: 'A ',
    },
    {
      filePath: 'src/file3.ts',
      status: '??',
    },
  ])
})

test('handles empty output', () => {
  const output = ''
  const result = parseGitStatus(output)

  expect(result).toStrictEqual([])
})

test('handles output with only newlines', () => {
  const output = '\n'.repeat(3)
  const result = parseGitStatus(output)

  expect(result).toStrictEqual([])
})

test('skips lines that are too short', () => {
  const output = ` M src/file.ts
AB
??`
  const result = parseGitStatus(output)

  expect(result).toStrictEqual([
    {
      filePath: 'src/file.ts',
      status: ' M',
    },
  ])
})

test('handles mixed status codes', () => {
  const output = ` M src/modified.ts
A  src/added.ts
D  src/deleted.ts
?? src/untracked.ts
R  src/old.ts -> src/new.ts`
  const result = parseGitStatus(output)

  expect(result).toStrictEqual([
    {
      filePath: 'src/modified.ts',
      status: ' M',
    },
    {
      filePath: 'src/added.ts',
      status: 'A ',
    },
    {
      filePath: 'src/deleted.ts',
      status: 'D ',
    },
    {
      filePath: 'src/untracked.ts',
      status: '??',
    },
    {
      filePath: 'src/old.ts -> src/new.ts',
      status: 'R ',
    },
  ])
})
