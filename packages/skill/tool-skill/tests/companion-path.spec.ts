import { describe, expect, it } from 'vitest'
import { mkdir, mkdtemp, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { normalizeCompanionPath, readSkillCompanion } from '../src/companion-path.ts'

const signal = new AbortController().signal

async function skillRoot(name: string): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), `dsh-${name}-`))
  await mkdir(join(root, 'references'), { recursive: true })
  await writeFile(join(root, 'references/notes.md'), 'INSIDE\n')
  return root
}

describe('normalizeCompanionPath', () => {
  it('rejects empty, absolute, drive-letter, and traversing paths', () => {
    expect(() => normalizeCompanionPath('')).toThrow('empty')
    expect(() => normalizeCompanionPath('   ')).toThrow('empty')
    expect(() => normalizeCompanionPath('/tmp/x.md')).toThrow('relative file')
    expect(() => normalizeCompanionPath('C:/Windows/x.md')).toThrow('relative file')
    expect(() => normalizeCompanionPath('C:\\Windows\\x.md')).toThrow('relative file')
    expect(() => normalizeCompanionPath('.')).toThrow('relative file')
    expect(() => normalizeCompanionPath('..')).toThrow('relative file')
    expect(() => normalizeCompanionPath('foo/../../x.md')).toThrow('relative file')
  })

  it('collapses a same-directory traversal into a contained relative path', () => {
    expect(normalizeCompanionPath('./references/notes.md')).toBe('references/notes.md')
    expect(normalizeCompanionPath('references/../notes.md')).toBe('notes.md')
  })
})

describe('readSkillCompanion', () => {
  it('rejects a lexically escaped path that bypassed normalize', async () => {
    const root = await skillRoot('companion-lexical')
    await expect(readSkillCompanion(root, '../outside.md', 256_000, signal))
      .rejects.toThrow('escapes the skill directory')
  })

  it('rethrows a non-ENOENT lstat failure', async () => {
    const root = await skillRoot('companion-nametoolong')
    await expect(readSkillCompanion(root, 'x'.repeat(4000), 256_000, signal))
      .rejects.toMatchObject({ code: 'ENAMETOOLONG' })
  })

  it('rejects a dangling symlink and a symlink to a directory', async () => {
    const root = await skillRoot('companion-symlink-kinds')
    try {
      await symlink(join(root, 'references/missing.md'), join(root, 'references/dangling.md'))
      await symlink(join(root, 'references'), join(root, 'references/dir-link.md'))
    } catch (error) {
      if (!isUnavailableLink(error)) throw error
      return
    }
    await expect(readSkillCompanion(root, 'references/dangling.md', 256_000, signal))
      .rejects.toThrow('was not found')
    await expect(readSkillCompanion(root, 'references/dir-link.md', 256_000, signal))
      .rejects.toThrow('is not a file')
  })

  it('rethrows a non-ENOENT realpath failure', async () => {
    const root = await skillRoot('companion-loop')
    try {
      await symlink('loop.md', join(root, 'loop.md'))
    } catch (error) {
      if (!isUnavailableLink(error)) throw error
      return
    }
    await expect(readSkillCompanion(root, 'loop.md', 256_000, signal)).rejects.toMatchObject({ code: 'ELOOP' })
  })
})

function isUnavailableLink(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error
    && (error.code === 'EPERM' || error.code === 'EACCES' || error.code === 'ENOTSUP')
}
