import { afterEach, beforeEach, expect, jest, test } from '@jest/globals'
import nock from 'nock'
import { createPullRequest } from '../src/parts/CreatePullRequest/CreatePullRequest.ts'

beforeEach(() => {
  nock.disableNetConnect()
  jest.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
  nock.cleanAll()
  nock.enableNetConnect()
  jest.restoreAllMocks()
})

test('creates pull request successfully', async (): Promise<void> => {
  const scope = nock('https://api.github.com')
    .post('/repos/test-owner/test-repo/pulls', {
      base: 'main',
      head: 'feature-branch',
      title: 'Test PR',
    })
    .reply(201, {
      node_id: 'PR_node_id_123',
      number: 123,
    })
    .post('/graphql', (body: { readonly query: string; readonly variables?: unknown }) => {
      return typeof body.query === 'string' && body.query.includes('enablePullRequestAutoMerge')
    })
    .reply(200, {
      data: {
        enablePullRequestAutoMerge: {
          clientMutationId: null,
        },
      },
    })

  const result = await createPullRequest({
    baseBranch: 'main',
    githubToken: 'test-token',
    headBranch: 'feature-branch',
    owner: 'test-owner',
    repo: 'test-repo',
    title: 'Test PR',
  })

  expect(result).toStrictEqual({
    pullRequestNumber: 123,
  })
  expect(scope.isDone()).toBe(true)
})

test('throws error when PR creation fails', async (): Promise<void> => {
  const scope = nock('https://api.github.com')
    .post('/repos/test-owner/test-repo/pulls', {
      base: 'main',
      head: 'feature-branch',
      title: 'Test PR',
    })
    .reply(422, {
      errors: [
        {
          message: 'No commits between main and feature-branch',
        },
      ],
      message: 'Validation Failed',
    })

  await expect(
    createPullRequest({
      baseBranch: 'main',
      githubToken: 'test-token',
      headBranch: 'feature-branch',
      owner: 'test-owner',
      repo: 'test-repo',
      title: 'Test PR',
    }),
  ).rejects.toThrow('failed to open pull request from feature-branch to main in test-owner/test-repo')

  expect(scope.isDone()).toBe(true)
})

test('throws error when graphql fails', async (): Promise<void> => {
  const scope = nock('https://api.github.com')
    .post('/repos/test-owner/test-repo/pulls', {
      base: 'main',
      head: 'feature-branch',
      title: 'Test PR',
    })
    .reply(201, {
      node_id: 'PR_node_id_456',
      number: 456,
    })
    .post('/graphql', (body: { readonly query: string; readonly variables?: unknown }) => {
      return typeof body.query === 'string' && body.query.includes('enablePullRequestAutoMerge')
    })
    .reply(200, {
      errors: [
        {
          message: 'Pull request is not mergeable',
        },
      ],
    })

  await expect(
    createPullRequest({
      baseBranch: 'main',
      githubToken: 'test-token',
      headBranch: 'feature-branch',
      owner: 'test-owner',
      repo: 'test-repo',
      title: 'Test PR',
    }),
  ).rejects.toThrow('failed to open pull request from feature-branch to main in test-owner/test-repo')

  expect(scope.isDone()).toBe(true)
})
