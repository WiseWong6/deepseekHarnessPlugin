import assert from 'node:assert/strict'
import test from 'node:test'
import {
  buildDashboard,
  DIRECTORY_WORKSPACE_PREFIX,
  directoryWorkspaceId,
  directoryWorkspaceTitles,
  normalizeDirectoryPath,
  resolveWorkspaceOwnership,
  scanSession,
} from '../lib/aggregate.js'

const T0 = new Date(2026, 11, 16, 9, 15, 0, 0).getTime()

function header(id, extra = {}) {
  return { id, createdAt: T0, ...extra }
}

function usageHours() {
  return scanSession([
    { type: 'turn/start', seq: 1, time: T0, data: { turn: 1 } },
    { type: 'step/start', seq: 2, time: T0 + 100, data: { turn: 1, step: 1 } },
    {
      type: 'assistant/message', seq: 3, time: T0 + 400,
      data: {
        turn: 1, step: 1,
        message: { source: { provider: 'p', model: 'm' } },
        usage: { inputTokens: 10, outputTokens: 5 },
      },
    },
    { type: 'turn/end', seq: 4, time: T0 + 500, data: { turn: 1, reason: { kind: 'completed' } } },
  ])
}

test('directory paths normalize without requiring the directory to exist', () => {
  assert.equal(normalizeDirectoryPath('  /work/project/ '), '/work/project')
  assert.equal(normalizeDirectoryPath('C:\\Users\\wise\\project\\'), 'C:/Users/wise/project')
  assert.equal(normalizeDirectoryPath('/'), '/')
  assert.equal(normalizeDirectoryPath('C:\\'), 'C:/')
  assert.equal(normalizeDirectoryPath(''), null)
  assert.equal(normalizeDirectoryPath(undefined), null)
})

test('directory group titles stay unique across duplicate basenames and registry titles', () => {
  const titles = directoryWorkspaceTitles([
    '/a/dstest',
    '/b/dstest',
    '/a/foo',
    '/x/a/foo',
    '/notes',
  ], ['notes'])
  assert.equal(titles.get('/a/dstest'), 'a/dstest')
  assert.equal(titles.get('/b/dstest'), 'b/dstest')
  assert.equal(titles.get('/a/foo'), '/a/foo')
  assert.equal(titles.get('/x/a/foo'), 'x/a/foo')
  assert.equal(titles.get('/notes'), '/notes')
  assert.equal(new Set(titles.values()).size, 5)
})

test('unowned sessions join a cwd directory group, nested dirs stay separate', () => {
  const workspaces = [
    { id: 'w1', title: 'Project', path: '/work/project', sessionIds: ['s-direct'] },
    { id: 'w2', title: 'loose', path: '/work/other', sessionIds: [] },
  ]
  const records = [
    { header: header('s-direct', { cwd: '/work/elsewhere' }) },
    { header: header('s-cwd', { cwd: '/work/other' }) },
    { header: header('s-parent', { cwd: '/tmp/loose' }) },
    { header: header('s-child', { parentSession: 's-parent' }) },
    { header: header('s-child-owned', { parentSession: 's-cwd' }) },
    { header: header('s-sub', { cwd: '/work/project/sub' }) },
    { header: header('s-none', { cwd: '' }) },
  ]

  const { ownerOf, directoryWorkspaces } = resolveWorkspaceOwnership(workspaces, records)

  // DSH's recorded accounting still wins, and its parent chain is preserved.
  assert.equal(ownerOf.get('s-direct'), 'w1')
  assert.equal(ownerOf.get('s-cwd'), 'w2')
  assert.equal(ownerOf.get('s-child-owned'), 'w2')

  // Sessions DSH does not account for fall back to their recorded directory.
  assert.equal(ownerOf.get('s-parent'), directoryWorkspaceId('/tmp/loose'))
  assert.equal(ownerOf.get('s-child'), directoryWorkspaceId('/tmp/loose'))
  // A subdirectory is not silently merged into the registered parent workspace.
  assert.equal(ownerOf.get('s-sub'), directoryWorkspaceId('/work/project/sub'))
  // A registry title collision lengthens the inferred title instead of duplicating it.
  assert.equal(directoryWorkspaceId('/tmp/loose'), DIRECTORY_WORKSPACE_PREFIX + '/tmp/loose')
  assert.deepEqual(directoryWorkspaces, [
    { id: 'dir:/work/project/sub', title: 'sub', kind: 'directory', path: '/work/project/sub' },
    { id: 'dir:/tmp/loose', title: 'tmp/loose', kind: 'directory', path: '/tmp/loose' },
  ])

  // No recorded cwd in the whole parent chain stays unattributed.
  assert.equal(ownerOf.get('s-none'), null)
})

test('dashboard groups headless/CLI sessions by directory and lets the filter select them', () => {
  const workspaces = [
    { id: 'w1', title: 'Project', path: '/work/project', sessionIds: ['s1'] },
  ]
  const records = [
    { header: header('s1', { cwd: '/work/project' }) },
    { header: header('s2', { cwd: '/tmp/loose' }) },
    { header: header('s3') },
  ]
  const { ownerOf, directoryWorkspaces } = resolveWorkspaceOwnership(workspaces, records)
  const allWorkspaces = [
    ...workspaces.map((workspace) => ({ id: workspace.id, title: workspace.title, kind: 'workspace' })),
    ...directoryWorkspaces,
  ]
  const hours = usageHours()
  const entries = records.map((record) => ({
    header: record.header,
    hours,
    workspaceId: ownerOf.get(record.header.id) ?? null,
  }))

  const all = buildDashboard({
    now: new Date(2026, 11, 16, 20).getTime(),
    days: 1,
    workspaces: allWorkspaces,
    sessionEntries: entries,
    scannedSessions: entries.length,
  })
  assert.equal(all.totals.sessions, 3)
  assert.deepEqual(all.projects.map((project) => [project.id, project.name]), [
    ['w1', 'Project'],
    ['dir:/tmp/loose', 'loose'],
    ['unassigned', '未归属工作区'],
  ])
  assert.deepEqual(all.workspaces.map((workspace) => workspace.id), ['w1', 'dir:/tmp/loose'])

  const onlyDirectory = buildDashboard({
    now: new Date(2026, 11, 16, 20).getTime(),
    days: 1,
    workspaceId: directoryWorkspaceId('/tmp/loose'),
    workspaces: allWorkspaces,
    sessionEntries: entries,
    scannedSessions: entries.length,
  })
  assert.equal(onlyDirectory.totals.sessions, 1)
  assert.equal(onlyDirectory.totals.tokens.total, 15)
  assert.deepEqual(onlyDirectory.projects.map((project) => [project.id, project.name]), [
    ['dir:/tmp/loose', 'loose'],
  ])
})
