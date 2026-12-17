import { Router } from 'express'
import { resolve, dirname, basename, extname } from 'path'
import { existsSync, mkdirSync } from 'fs'
import { readdir } from 'fs/promises'
import { fileURLToPath } from 'url'
import matter from 'gray-matter'
import { ensureFrontmatter, readDocument, writeDocument } from '../lib/documents.js'

const __dirname = dirname(fileURLToPath(import.meta.url))
const DEFAULT_UPLOAD_DIR = resolve(__dirname, '../../uploads')

/** Normalize Windows backslashes so frontend path helpers work consistently. */
function toPosixPath(p) {
  return p.replace(/\\/g, '/')
}

/** Pick a collision-free target file path inside targetDir. */
function resolveUniqueUploadPath(targetDir, rawFilename) {
  const safeBase = basename(rawFilename).replace(/[<>:"/\\|?*\x00-\x1f]/g, '-').trim() || 'uploaded'
  const ext = extname(safeBase).toLowerCase()
  const stem = (ext ? safeBase.slice(0, -ext.length) : safeBase) || 'uploaded'
  const finalExt = ext === '.md' || ext === '.markdown' ? '.md' : '.md'

  let candidate = resolve(targetDir, `${stem}${finalExt}`)
  let counter = 1
  while (existsSync(candidate)) {
    candidate = resolve(targetDir, `${stem}-${counter}${finalExt}`)
    counter += 1
  }
  return { filePath: candidate, title: stem }
}

/**
 * @param {{ markOwnWrite: Function, updateWatcher: Function }} liveSync
 */
export function createDocumentRoutes(liveSync) {
  const router = Router()
  const { markOwnWrite, updateWatcher } = liveSync

  // GET /api/document?file=/abs/path/to/file.md
  router.get('/document', async (req, res) => {
    const filePath = req.query.file
    if (!filePath) return res.status(400).json({ error: 'file query param is required' })

    try {
      const { frontmatter, body, hadAllFields } = await readDocument(filePath)

      if (!hadAllFields) {
        markOwnWrite(filePath)
        await writeDocument(filePath, frontmatter, body)
      }

      updateWatcher(filePath)
      res.json({ frontmatter, body })
    } catch (err) {
      if (err.code === 'ENOENT') {
        return res.status(404).json({ error: `File not found: ${filePath}` })
      }
      res.status(500).json({ error: err.message })
    }
  })

  // PUT /api/document
  router.put('/document', async (req, res) => {
    const { file, frontmatter, body } = req.body
    if (!file) return res.status(400).json({ error: 'file is required' })
    if (!frontmatter) return res.status(400).json({ error: 'frontmatter is required' })
    if (body == null) return res.status(400).json({ error: 'body is required' })

    try {
      const updated = { ...frontmatter, modified: new Date().toISOString() }
      markOwnWrite(file)
      await writeDocument(file, updated, body)
      res.json({ frontmatter: updated })
    } catch (err) {
      if (err.code === 'ENOENT') {
        return res.status(404).json({ error: `File not found: ${file}` })
      }
      res.status(500).json({ error: err.message })
    }
  })

  // POST /api/document/new
  router.post('/document/new', async (req, res) => {
    const { dir, filename } = req.body
    if (!dir) return res.status(400).json({ error: 'dir is required' })
    if (!filename) return res.status(400).json({ error: 'filename is required' })

    const name = filename.endsWith('.md') ? filename : `${filename}.md`
    const filePath = resolve(dir, name)

    if (existsSync(filePath)) {
      return res.status(409).json({ error: `File already exists: ${filePath}` })
    }

    const now = new Date().toISOString()
    const frontmatter = {
      title: filename.replace(/\.md$/, ''),
      created: now,
      modified: now,
    }

    try {
      mkdirSync(dir, { recursive: true })
      await writeDocument(filePath, frontmatter, '')
      res.status(201).json({ file: toPosixPath(filePath), frontmatter })
    } catch (err) {
      res.status(500).json({ error: err.message })
    }
  })

  // POST /api/document/upload — accept a browser-uploaded .md/.txt file
  router.post('/document/upload', async (req, res) => {
    const { filename, content } = req.body
    if (!filename || typeof filename !== 'string') {
      return res.status(400).json({ error: 'filename is required' })
    }
    if (typeof content !== 'string') {
      return res.status(400).json({ error: 'content must be text' })
    }

    const uploadDir = process.env.WORKSPACE_DIR
      ? resolve(process.env.WORKSPACE_DIR)
      : DEFAULT_UPLOAD_DIR

    const { filePath, title } = resolveUniqueUploadPath(uploadDir, filename)

    try {
      mkdirSync(uploadDir, { recursive: true })
      const parsed = matter(content)
      const frontmatter = ensureFrontmatter({ title, ...parsed.data })
      await writeDocument(filePath, frontmatter, parsed.content)
      res.status(201).json({ file: toPosixPath(filePath), frontmatter })
    } catch (err) {
      res.status(500).json({ error: err.message })
    }
  })

  // GET /api/browse?dir=/abs/path
  router.get('/browse', async (req, res) => {
    let dir = req.query.dir

    if (!dir) {
      if (process.env.DATA_FILE) {
        dir = dirname(resolve(process.env.DATA_FILE))
      } else if (process.env.WORKSPACE_DIR) {
        dir = resolve(process.env.WORKSPACE_DIR)
      } else {
        dir = process.env.HOME || process.env.USERPROFILE || '/'
      }
    }

    try {
      const entries = await readdir(dir, { withFileTypes: true })
      const dirs = entries.filter(e => e.isDirectory() && !e.name.startsWith('.')).map(e => e.name)
      const files = entries.filter(e => e.isFile() && e.name.endsWith('.md')).map(e => e.name)
      res.json({ dir: toPosixPath(dir), dirs, files })
    } catch (err) {
      if (err.code === 'ENOENT') {
        return res.status(404).json({ error: `Directory not found: ${dir}` })
      }
      res.status(500).json({ error: err.message })
    }
  })

  return router
}
