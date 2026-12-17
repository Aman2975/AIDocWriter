import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { EditorHandle } from './editor-types'

interface WritingMenuProps {
  editorRef: React.RefObject<EditorHandle>
}

interface TransformTarget {
  text: string
  from: number
  to: number
  scope: 'selection' | 'paragraph'
}

interface TransformRequest {
  action: string
  label: string
  tone?: string
  targetLanguage?: string
  customInstruction?: string
}

interface PendingReview {
  target: TransformTarget
  request: TransformRequest
  result: string
}

const CORE_ACTIONS: Array<{ id: string; label: string }> = [
  { id: 'grammar',           label: 'Fix Grammar & Spelling' },
  { id: 'rewrite',           label: 'Rewrite & Improve' },
  { id: 'paraphrase',        label: 'Paraphrase' },
  { id: 'expand',            label: 'Expand Text' },
  { id: 'summarize',         label: 'Summarize / Condense' },
  { id: 'readability',       label: 'Improve Readability' },
  { id: 'remove_repetition', label: 'Remove Repetition' },
  { id: 'polish_notes',      label: 'Polish Rough Notes' },
  { id: 'format',            label: 'Auto-Format Markdown' },
  { id: 'emoji_add',         label: 'Add Natural Emojis' },
  { id: 'emoji_remove',      label: 'Remove Emojis' },
]

const TONES = ['formal', 'casual', 'academic', 'technical', 'persuasive'] as const
const LANGUAGES = ['Spanish', 'French', 'German', 'Hindi', 'Japanese', 'Portuguese', 'Chinese']

/**
 * Toolbar dropdown & review bar for selection/paragraph AI writing actions.
 */
export default function WritingMenu({ editorRef }: WritingMenuProps) {
  const [open, setOpen] = useState(false)
  const [anchorRect, setAnchorRect] = useState<DOMRect | null>(null)
  const [target, setTarget] = useState<TransformTarget | null>(null)
  const [language, setLanguage] = useState('Spanish')
  const [customPrompt, setCustomPrompt] = useState('')
  const [loadingLabel, setLoadingLabel] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [review, setReview] = useState<PendingReview | null>(null)
  const [copied, setCopied] = useState(false)

  const buttonRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    function handleDown(e: MouseEvent) {
      const node = e.target as Node
      if (
        buttonRef.current && !buttonRef.current.contains(node) &&
        menuRef.current && !menuRef.current.contains(node)
      ) {
        setOpen(false)
      }
    }
    function handleEscape(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false)
    }
    function handleScrollOrResize() { setOpen(false) }

    document.addEventListener('mousedown', handleDown)
    document.addEventListener('keydown', handleEscape)
    window.addEventListener('scroll', handleScrollOrResize, true)
    window.addEventListener('resize', handleScrollOrResize)
    return () => {
      document.removeEventListener('mousedown', handleDown)
      document.removeEventListener('keydown', handleEscape)
      window.removeEventListener('scroll', handleScrollOrResize, true)
      window.removeEventListener('resize', handleScrollOrResize)
    }
  }, [open])

  function handleToggle(e: React.MouseEvent) {
    e.preventDefault()
    if (!open) {
      const captured = editorRef.current?.getTargetRange() ?? null
      setTarget(captured)
      setError(null)
      if (buttonRef.current) setAnchorRect(buttonRef.current.getBoundingClientRect())
    }
    setOpen(o => !o)
  }

  async function runTransform(req: TransformRequest, explicitTarget?: TransformTarget) {
    const activeTarget = explicitTarget ?? target ?? editorRef.current?.getTargetRange() ?? null
    if (!activeTarget || !activeTarget.text.trim()) {
      setError('Select text or place your cursor inside a non-empty paragraph first.')
      return
    }

    setOpen(false)
    setError(null)
    setLoadingLabel(req.label)

    try {
      const res = await fetch('/api/ai/transform', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: req.action,
          text: activeTarget.text,
          tone: req.tone,
          targetLanguage: req.targetLanguage,
          customInstruction: req.customInstruction,
          documentContext: editorRef.current?.getFullText() ?? '',
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        throw new Error(data.error ?? `AI request failed (${res.status})`)
      }

      setReview({
        target: activeTarget,
        request: req,
        result: data.result,
      })
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'AI request failed')
    } finally {
      setLoadingLabel(null)
    }
  }

  function handleApply() {
    if (!review) return
    editorRef.current?.replaceRange(review.target.from, review.target.to, review.result)
    setReview(null)
    setCustomPrompt('')
  }

  function handleCopy() {
    if (!review) return
    navigator.clipboard.writeText(review.result).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    }).catch(() => {})
  }

  const menuWidth = 340
  const menuLeft = anchorRect
    ? Math.max(8, Math.min(anchorRect.left, window.innerWidth - menuWidth - 8))
    : 8

  return (
    <>
      <button
        ref={buttonRef}
        onMouseDown={handleToggle}
        aria-label="AI writing tools"
        aria-expanded={open}
        aria-haspopup="menu"
        title="AI writing tools"
        className={[
          'h-7 px-2.5 rounded-sm text-label font-medium flex items-center gap-1.5 select-none shrink-0 transition-colors duration-micro',
          open || loadingLabel
            ? 'bg-accent-light text-accent'
            : 'text-accent hover:bg-accent-light/70',
        ].join(' ')}
      >
        <span aria-hidden="true">✦</span>
        <span>{loadingLabel ? 'Working…' : 'AI Write'}</span>
      </button>

      {/* Dropdown menu */}
      {open && anchorRect && createPortal(
        <div
          ref={menuRef}
          role="menu"
          style={{
            position: 'fixed',
            top: anchorRect.bottom + 6,
            left: menuLeft,
            width: menuWidth,
            maxHeight: '75vh',
            zIndex: 9999,
          }}
          className="bg-white border border-border rounded-md shadow-elevated overflow-y-auto p-3 flex flex-col gap-3"
        >
          {/* Scope indicator */}
          <div className="flex items-center justify-between text-caption text-text-tertiary border-b border-border pb-2">
            <span>
              {target?.text.trim()
                ? target.scope === 'selection'
                  ? `Selected text (${target.text.length} chars)`
                  : 'Current paragraph'
                : 'No text at cursor — select text or place cursor on a paragraph'}
            </span>
          </div>

          {/* Core actions */}
          <div>
            <p className="text-caption font-medium text-text-tertiary uppercase tracking-wide mb-1.5">
              Writing Tools
            </p>
            <div className="grid grid-cols-2 gap-1">
              {CORE_ACTIONS.map(item => (
                <button
                  key={item.id}
                  role="menuitem"
                  onMouseDown={(e) => {
                    e.preventDefault()
                    void runTransform({ action: item.id, label: item.label })
                  }}
                  className="text-left text-label text-text-secondary px-2 py-1.5 rounded-sm hover:bg-surface-subtle hover:text-text-primary transition-colors duration-micro truncate"
                  title={item.label}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          {/* Tone presets */}
          <div>
            <p className="text-caption font-medium text-text-tertiary uppercase tracking-wide mb-1.5">
              Change Tone
            </p>
            <div className="flex flex-wrap gap-1">
              {TONES.map(tone => (
                <button
                  key={tone}
                  onMouseDown={(e) => {
                    e.preventDefault()
                    void runTransform({
                      action: 'tone',
                      tone,
                      label: `Tone: ${tone[0].toUpperCase()}${tone.slice(1)}`,
                    })
                  }}
                  className="text-caption capitalize px-2 py-1 rounded-sm border border-border text-text-secondary hover:border-accent hover:text-accent hover:bg-accent-light/40 transition-colors duration-micro"
                >
                  {tone}
                </button>
              ))}
            </div>
          </div>

          {/* Translate */}
          <div>
            <p className="text-caption font-medium text-text-tertiary uppercase tracking-wide mb-1.5">
              Translate
            </p>
            <div className="flex gap-1.5">
              <select
                value={language}
                onChange={e => setLanguage(e.target.value)}
                className="flex-1 text-label text-text-primary border border-border rounded-sm px-2 py-1 bg-white focus:outline-none focus:border-accent"
              >
                {LANGUAGES.map(lang => (
                  <option key={lang} value={lang}>{lang}</option>
                ))}
              </select>
              <button
                onMouseDown={(e) => {
                  e.preventDefault()
                  void runTransform({
                    action: 'translate',
                    targetLanguage: language,
                    label: `Translate → ${language}`,
                  })
                }}
                className="text-label font-medium bg-surface-subtle text-text-primary px-2.5 py-1 rounded-sm hover:bg-accent-light hover:text-accent transition-colors duration-micro"
              >
                Go
              </button>
            </div>
          </div>

          {/* Custom instruction */}
          <div>
            <p className="text-caption font-medium text-text-tertiary uppercase tracking-wide mb-1.5">
              Custom Instruction
            </p>
            <div className="flex gap-1.5">
              <input
                value={customPrompt}
                onChange={e => setCustomPrompt(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter' && customPrompt.trim()) {
                    e.preventDefault()
                    void runTransform({
                      action: 'custom',
                      customInstruction: customPrompt.trim(),
                      label: 'Custom Edit',
                    })
                  }
                }}
                placeholder="e.g. Make it punchier for executives…"
                className="flex-1 text-label text-text-primary border border-border rounded-sm px-2 py-1 focus:outline-none focus:border-accent"
              />
              <button
                disabled={!customPrompt.trim()}
                onMouseDown={(e) => {
                  e.preventDefault()
                  if (!customPrompt.trim()) return
                  void runTransform({
                    action: 'custom',
                    customInstruction: customPrompt.trim(),
                    label: 'Custom Edit',
                  })
                }}
                className="text-label font-medium bg-accent text-white px-2.5 py-1 rounded-sm hover:bg-accent-hover disabled:opacity-40 transition-colors duration-micro"
              >
                Run
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Error banner */}
      {error && createPortal(
        <div
          style={{ position: 'fixed', bottom: 36, left: '50%', transform: 'translateX(-50%)', zIndex: 9999 }}
          className="bg-white border border-status-blocked/40 shadow-elevated rounded-md px-4 py-2.5 flex items-center gap-3 max-w-md"
        >
          <span className="text-label text-status-blocked">{error}</span>
          <button
            onClick={() => setError(null)}
            className="text-caption text-text-tertiary hover:text-text-primary shrink-0"
          >
            ✕
          </button>
        </div>,
        document.body
      )}

      {/* Preview & Apply review card */}
      {review && createPortal(
        <div
          style={{ position: 'fixed', bottom: 36, left: '50%', transform: 'translateX(-50%)', zIndex: 9999 }}
          className="w-[92vw] max-w-xl bg-white border border-border shadow-elevated rounded-lg p-4 flex flex-col gap-3"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-accent text-label font-semibold">✦ {review.request.label}</span>
              <span className="text-caption text-text-tertiary bg-surface-subtle px-1.5 py-0.5 rounded-sm">
                {review.target.scope === 'selection' ? 'Selection' : 'Paragraph'}
              </span>
            </div>
            <button
              onClick={() => setReview(null)}
              aria-label="Close preview"
              className="text-text-tertiary hover:text-text-primary text-label"
            >
              ✕
            </button>
          </div>

          <div className="max-h-52 overflow-y-auto rounded-sm border border-border bg-surface-page p-3 text-body text-text-primary whitespace-pre-wrap">
            {review.result}
          </div>

          <div className="flex items-center justify-end gap-2">
            <button
              onClick={() => setReview(null)}
              className="text-label text-text-secondary px-3 py-1.5 rounded-sm border border-border hover:bg-surface-subtle transition-colors duration-micro"
            >
              Discard
            </button>
            <button
              onClick={handleCopy}
              className="text-label text-text-secondary px-3 py-1.5 rounded-sm border border-border hover:bg-surface-subtle transition-colors duration-micro"
            >
              {copied ? 'Copied' : 'Copy'}
            </button>
            <button
              onClick={() => void runTransform(review.request, review.target)}
              disabled={!!loadingLabel}
              className="text-label text-text-secondary px-3 py-1.5 rounded-sm border border-border hover:bg-surface-subtle disabled:opacity-40 transition-colors duration-micro"
            >
              Regenerate
            </button>
            <button
              onClick={handleApply}
              className="text-label font-medium bg-accent text-white px-3.5 py-1.5 rounded-sm hover:bg-accent-hover transition-colors duration-micro"
            >
              Apply to document
            </button>
          </div>
        </div>,
        document.body
      )}
    </>
  )
}
