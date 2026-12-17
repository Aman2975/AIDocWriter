/**
 * Read a user-selected File from the browser and upload it to `/api/document/upload`.
 * Returns the server file path so the caller can open it directly in the editor.
 */
export async function uploadBrowserFile(file: File): Promise<string> {
  const lower = file.name.toLowerCase()
  if (!lower.endsWith('.md') && !lower.endsWith('.markdown') && !lower.endsWith('.txt')) {
    throw new Error('Please choose a .md, .markdown, or .txt file')
  }

  const content = await file.text()
  const res = await fetch('/api/document/upload', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ filename: file.name, content }),
  })

  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    throw new Error(data.error ?? `Upload failed (${res.status})`)
  }

  return data.file as string
}
