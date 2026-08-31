/**
 * Contained reads of files under a skill's directory `resourceBase`.
 *
 * @module @deepseek-ai/dsh-tool-skill/companion-path
 */

import { lstat, readFile, realpath } from 'node:fs/promises'
import { isAbsolute, join, normalize, relative, sep } from 'node:path'

/** Default companion-file byte cap; overridable from plugin `Config`. */
export const DEFAULT_COMPANION_MAX_BYTES = 256_000

/**
 * Normalize a model-supplied companion path to a relative skill-root path.
 * @param path - the `skill` tool `path` argument.
 * @returns POSIX-style relative path with no `.` / `..` segments.
 */
export function normalizeCompanionPath(path: string): string {
  const trimmed = path.trim()
  if (trimmed === '') {
    throw new Error('skill companion path is empty')
  }
  if (isAbsolute(trimmed) || /^[A-Za-z]:[\\/]/.test(trimmed)) {
    throw new Error(`skill companion path must be a relative file under the skill directory: "${path}"`)
  }
  const normalized = normalize(trimmed)
  const segments = normalized.split(/[\\/]/).filter(segment => segment !== '')
  if (segments.length === 0 || segments.some(segment => segment === '.' || segment === '..')) {
    throw new Error(`skill companion path must be a relative file under the skill directory: "${path}"`)
  }
  return segments.join('/')
}

/**
 * Read one regular file that stays inside `root` after realpath.
 * @param root - the skill's directory `resourceBase.path`.
 * @param relativePath - already-normalized companion path.
 * @param maxBytes - exclusive upper bound on file size.
 * @param signal - the tool-execution abort signal.
 * @returns UTF-8 file contents.
 */
export async function readSkillCompanion(
  root: string,
  relativePath: string,
  maxBytes: number,
  signal: AbortSignal,
): Promise<string> {
  const rootReal = await realpath(root)
  const candidate = join(rootReal, ...relativePath.split('/'))
  if (!isInsideRoot(rootReal, candidate)) {
    throw new Error(`skill companion "${relativePath}" escapes the skill directory`)
  }
  let info
  try {
    info = await lstat(candidate)
  } catch (error) {
    if (isNotFound(error)) {
      throw new Error(`skill companion "${relativePath}" was not found`)
    }
    throw error
  }
  if (info.isDirectory()) {
    throw new Error(`skill companion "${relativePath}" is not a file`)
  }
  let targetReal
  try {
    targetReal = await realpath(candidate)
  } catch (error) {
    if (isNotFound(error)) {
      throw new Error(`skill companion "${relativePath}" was not found`)
    }
    throw error
  }
  if (!isInsideRoot(rootReal, targetReal)) {
    throw new Error(`skill companion "${relativePath}" escapes the skill directory`)
  }
  const targetInfo = info.isSymbolicLink() ? await lstat(targetReal) : info
  if (!targetInfo.isFile()) {
    throw new Error(`skill companion "${relativePath}" is not a file`)
  }
  if (targetInfo.nlink > 1) {
    throw new Error(`skill companion "${relativePath}" escapes the skill directory`)
  }
  if (targetInfo.size > maxBytes) {
    throw new Error(`skill companion "${relativePath}" exceeds ${maxBytes} bytes`)
  }
  return await readFile(targetReal, { encoding: 'utf8', signal })
}

function isInsideRoot(root: string, target: string): boolean {
  const rel = relative(root, target)
  return rel !== '' && !rel.startsWith(`..${sep}`) && rel !== '..' && !isAbsolute(rel)
}

function isNotFound(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'ENOENT'
}
