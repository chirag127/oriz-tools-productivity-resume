import { Badge } from '@chirag127/oriz-ui/badge'
import { Button } from '@chirag127/oriz-ui/button'
import { Card, CardAction, CardContent, CardHeader, CardTitle } from '@chirag127/oriz-ui/card'
import { Input } from '@chirag127/oriz-ui/input'
import { Label } from '@chirag127/oriz-ui/label'
import { useCallback, useEffect, useId, useRef, useState } from 'react'
import {
  emptyResume,
  sampleResume,
  uid,
  TEMPLATES,
  type ResumeData,
  type TemplateId,
} from '../lib/resume'
import { load, save, clear, serialize, parseResume, fileName } from '../lib/storage'
import ResumePreview from './ResumePreview'
import AiPanel from './AiPanel'
import { Textarea } from '@chirag127/oriz-ui/textarea'

const ACCENTS = ['#b3541e', '#14213d', '#1b5e20', '#6a1b9a', '#0d47a1', '#37474f']

type AiState = { key: string; busy: boolean; error: string }

export default function Builder() {
  const [data, setData] = useState<ResumeData>(emptyResume)
  const [saved, setSaved] = useState(false)
  const [hydrated, setHydrated] = useState(false)
  const [storageError, setStorageError] = useState('')
  const [storageBlocked, setStorageBlocked] = useState(false)
  const [jd, setJd] = useState('')
  const [jdError, setJdError] = useState('')
  const [ai, setAi] = useState<AiState>({ key: '', busy: false, error: '' })
  const fileInput = useRef<HTMLInputElement>(null)
  const pendingBullet = useRef<{ id: string; index: number; valid: boolean; active: boolean } | null>(null)

  const invalidateBullet = (id?: string, index?: number) => {
    const pending = pendingBullet.current
    if (pending && (id === undefined || (pending.id === id && (index === undefined || index <= pending.index)))) {
      pending.valid = false
    }
  }

  // A failed read must not be followed by an autosave over the unread draft.
  useEffect(() => {
    try {
      const stored = load()
      if (stored) {
        invalidateBullet()
        setData(stored)
      }
    } catch {
      setStorageBlocked(true)
      setStorageError('Could not read your saved draft. Autosave is paused to protect it. You can keep editing and use Export JSON before reloading or closing this tab.')
    }
    try {
      setJd(sessionStorage.getItem('oriz-resume:jd') ?? '')
    } catch {
      setJdError('Could not restore the job description. Paste it again; it will remain available in this tab.')
    }
    setHydrated(true)
  }, [])

  // debounced autosave
  useEffect(() => {
    if (!hydrated || storageBlocked) return
    setSaved(false)
    const t = setTimeout(() => {
      try {
        save(data)
        setSaved(true)
        setStorageError('')
      } catch {
        setSaved(false)
        setStorageError('Could not save this draft in your browser. Your edits are still in this tab. Use Export JSON before reloading or closing it; check browser storage permissions or available space.')
      }
    }, 500)
    return () => clearTimeout(t)
  }, [data, hydrated, storageBlocked])

  const changeJd = (value: string) => {
    setJd(value)
    try {
      sessionStorage.setItem('oriz-resume:jd', value)
      setJdError('')
    } catch {
      setJdError('The job description is available for this tab but could not be saved for reload. Keep a copy before closing or reloading.')
    }
  }

  const patch = useCallback((fn: (d: ResumeData) => ResumeData) => setData((d) => fn(structuredClone(d))), [])

  // ---- basics ----
  const setBasic = (k: keyof ResumeData['basics'], v: string) =>
    patch((d) => {
      d.basics[k] = v
      return d
    })

  // ---- experience ----
  const addExp = () =>
    patch((d) => {
      d.experience.push({
        id: uid(),
        company: '',
        role: '',
        location: '',
        start: '',
        end: '',
        current: false,
        bullets: [''],
      })
      return d
    })
  const rmExp = (id: string) => {
    invalidateBullet(id)
    patch((d) => {
      d.experience = d.experience.filter((e) => e.id !== id)
      return d
    })
  }
  const moveExp = (id: string, dir: -1 | 1) =>
    patch((d) => {
      const i = d.experience.findIndex((e) => e.id === id)
      const j = i + dir
      if (i < 0 || j < 0 || j >= d.experience.length) return d
      ;[d.experience[i], d.experience[j]] = [d.experience[j], d.experience[i]]
      return d
    })
  const setExp = (id: string, k: string, v: unknown) =>
    patch((d) => {
      const e = d.experience.find((x) => x.id === id)
      if (e) (e as unknown as Record<string, unknown>)[k] = v
      return d
    })
  const setBullet = (id: string, i: number, v: string) => {
    const pending = pendingBullet.current
    if (pending?.id === id && pending.index === i) pending.valid = false
    patch((d) => {
      const e = d.experience.find((x) => x.id === id)
      if (e) e.bullets[i] = v
      return d
    })
  }
  const addBullet = (id: string) =>
    patch((d) => {
      d.experience.find((x) => x.id === id)?.bullets.push('')
      return d
    })
  const rmBullet = (id: string, i: number) => {
    invalidateBullet(id, i)
    patch((d) => {
      const e = d.experience.find((x) => x.id === id)
      if (e) e.bullets.splice(i, 1)
      return d
    })
  }

  // ---- education ----
  const addEdu = () =>
    patch((d) => {
      d.education.push({ id: uid(), school: '', degree: '', field: '', location: '', start: '', end: '', note: '' })
      return d
    })
  const rmEdu = (id: string) => patch((d) => ((d.education = d.education.filter((e) => e.id !== id)), d))
  const setEdu = (id: string, k: string, v: string) =>
    patch((d) => {
      const e = d.education.find((x) => x.id === id)
      if (e) (e as unknown as Record<string, unknown>)[k] = v
      return d
    })

  // ---- projects ----
  const addProj = () =>
    patch((d) => {
      d.projects.push({ id: uid(), name: '', link: '', description: '', bullets: [''] })
      return d
    })
  const rmProj = (id: string) => patch((d) => ((d.projects = d.projects.filter((p) => p.id !== id)), d))
  const setProj = (id: string, k: string, v: string) =>
    patch((d) => {
      const p = d.projects.find((x) => x.id === id)
      if (p) (p as unknown as Record<string, unknown>)[k] = v
      return d
    })
  const setProjBullet = (id: string, i: number, v: string) =>
    patch((d) => {
      const p = d.projects.find((x) => x.id === id)
      if (p) p.bullets[i] = v
      return d
    })
  const addProjBullet = (id: string) => patch((d) => (d.projects.find((x) => x.id === id)?.bullets.push(''), d))

  // ---- skills ----
  const addSkill = () => patch((d) => (d.skills.push({ id: uid(), category: '', items: '' }), d))
  const rmSkill = (id: string) => patch((d) => ((d.skills = d.skills.filter((s) => s.id !== id)), d))
  const setSkill = (id: string, k: string, v: string) =>
    patch((d) => {
      const s = d.skills.find((x) => x.id === id)
      if (s) (s as unknown as Record<string, unknown>)[k] = v
      return d
    })

  // ---- meta ----
  const setTemplate = (t: TemplateId) => patch((d) => ((d.template = t), d))
  const setAccent = (a: string) => patch((d) => ((d.accent = a), d))

  // ---- import / export / print / reset ----
  const exportJson = async () => {
    const { downloadBlob } = await import('@chirag127/oz-file')
    downloadBlob(new Blob([serialize(data)], { type: 'application/json' }), fileName(data, 'json'))
  }
  const importJson = async (file: File) => {
    const { readAsText } = await import('@chirag127/oz-file')
    try {
      const text = await readAsText(file)
      const imported = parseResume(text)
      invalidateBullet()
      setData(imported)
    } catch {
      alert('Could not read that file — expected a resume JSON export.')
    }
  }
  const onFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0]
    if (f) importJson(f)
    e.target.value = ''
  }
  const doPrint = async () => {
    const { printToPdf } = await import('@chirag127/oz-file')
    const node = document.getElementById('print-root')
    printToPdf(node ?? undefined)
  }
  const loadSample = () => {
    if (confirm('Replace current content with a sample resume?')) {
      invalidateBullet()
      setData(sampleResume())
    }
  }
  const reset = () => {
    if (confirm('Clear everything? This wipes your saved draft.')) {
      try {
        clear()
        setStorageBlocked(false)
        setStorageError('')
        setSaved(false)
        invalidateBullet()
        setData(emptyResume())
      } catch {
        setSaved(false)
        setStorageError('Could not clear the saved draft. Your current text is unchanged. Use Export JSON to keep a copy, then check browser storage permissions.')
      }
    }
  }

  // ---- AI: rewrite / tailor a bullet (lazy import) ----
  const runBulletAi = async (
    key: string,
    id: string,
    index: number,
    current: string,
    kind: 'rewrite' | 'tailor',
  ) => {
    if (!current.trim() || (kind === 'tailor' && !jd.trim()) || pendingBullet.current?.active) return
    // A previous result may still be queued in React; invalidate it before replacing its token.
    invalidateBullet()
    const pending = { id, index, valid: true, active: true }
    pendingBullet.current = pending
    setAi({ key, busy: true, error: '' })
    try {
      const mod = await import('../lib/ai')
      const out =
        kind === 'tailor' ? await mod.tailorBullet(current, jd) : await mod.rewriteBullet(current)
      if (out && pending.valid) {
        setData((d) => {
          const target = d.experience.find((e) => e.id === id)
          if (!pending.valid || !target || target.bullets[index] !== current) return d
          const next = structuredClone(d)
          next.experience.find((e) => e.id === id)!.bullets[index] = out
          return next
        })
      }
      setAi({ key: '', busy: false, error: '' })
    } catch {
      setAi(pending.valid
        ? { key, busy: false, error: 'AI unavailable right now — your text is unchanged.' }
        : { key: '', busy: false, error: '' })
    } finally {
      // Keep the token reachable until the next request so edits can invalidate a queued update.
      pending.active = false
    }
  }

  const hasJd = jd.trim().length > 0

  return (
    <div className="builder">
      <div className="toolbar">
        <Button onClick={doPrint}>Download PDF</Button>
        <Button variant="outline" size="sm" onClick={exportJson}>
          Export JSON
        </Button>
        <Button variant="outline" size="sm" onClick={() => fileInput.current?.click()}>
          Import JSON
        </Button>
        <input ref={fileInput} type="file" accept="application/json,.json" onChange={onFile} hidden />
        <Button variant="outline" size="sm" onClick={loadSample}>
          Load sample
        </Button>
        <Button variant="outline" size="sm" onClick={reset}>
          Reset
        </Button>
        <span className="toolbar__spacer" />
        <Badge variant={saved ? 'secondary' : 'outline'} data-saved={saved}>
          {saved ? 'Saved locally' : storageError ? 'Not saved locally' : 'Saving…'}
        </Badge>
      </div>

      {/* FORM PANE */}
      <div className="form-pane">
        {storageError && <p role="alert" className="text-sm text-destructive">{storageError}</p>}
        <p className="text-sm text-muted-foreground">
          Editing, JSON export, PDF printing and keyword matching stay in your browser. Optional AI actions send the selected bullet, and for Tailor the job description, to external AI services. Avoid including sensitive information in AI requests.
        </p>
        <Section title="Details">
          <div className="grid-2">
            <Field label="Full name" value={data.basics.name} onChange={(v) => setBasic('name', v)} />
            <Field label="Headline / title" value={data.basics.title} onChange={(v) => setBasic('title', v)} />
            <Field label="Email" value={data.basics.email} onChange={(v) => setBasic('email', v)} type="email" />
            <Field label="Phone" value={data.basics.phone} onChange={(v) => setBasic('phone', v)} />
            <Field label="Location" value={data.basics.location} onChange={(v) => setBasic('location', v)} />
            <Field label="Website" value={data.basics.website} onChange={(v) => setBasic('website', v)} />
            <Field label="LinkedIn" value={data.basics.linkedin} onChange={(v) => setBasic('linkedin', v)} />
            <Field label="GitHub" value={data.basics.github} onChange={(v) => setBasic('github', v)} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="summary">Summary</Label>
            <Textarea
              id="summary"
              className="min-h-16"
              value={data.basics.summary}
              onChange={(e) => setBasic('summary', e.target.value)}
              rows={4}
              placeholder="2–3 sentences: who you are, your edge, quantified impact."
            />
          </div>
        </Section>

        {/* Experience */}
        <Section title="Experience">
          {data.experience.length === 0 && (
            <p className="text-sm italic text-muted-foreground">No roles yet — add your most recent first.</p>
          )}
          {data.experience.map((e, idx) => (
            <Card size="sm" key={e.id}>
              <CardHeader>
                <CardTitle>{e.role || e.company || `Role ${idx + 1}`}</CardTitle>
                <CardAction className="flex gap-1">
                  <Button variant="outline" size="icon-xs" onClick={() => moveExp(e.id, -1)} aria-label="Move up">
                    ↑
                  </Button>
                  <Button variant="outline" size="icon-xs" onClick={() => moveExp(e.id, 1)} aria-label="Move down">
                    ↓
                  </Button>
                  <Button variant="outline" size="icon-xs" onClick={() => rmExp(e.id)} aria-label="Remove">
                    ✕
                  </Button>
                </CardAction>
              </CardHeader>
              <CardContent>
                <div className="grid-2">
                  <Field label="Role" value={e.role} onChange={(v) => setExp(e.id, 'role', v)} />
                  <Field label="Company" value={e.company} onChange={(v) => setExp(e.id, 'company', v)} />
                  <Field label="Location" value={e.location} onChange={(v) => setExp(e.id, 'location', v)} />
                  <div />
                  <Field label="Start (YYYY-MM)" value={e.start} onChange={(v) => setExp(e.id, 'start', v)} placeholder="2022-03" />
                  <Field
                    label="End (YYYY-MM)"
                    value={e.end}
                    onChange={(v) => setExp(e.id, 'end', v)}
                    placeholder="2024-01"
                    disabled={e.current}
                  />
                </div>
                <Label className="text-xs font-normal">
                  <input
                    type="checkbox"
                    checked={e.current}
                    onChange={(ev) => setExp(e.id, 'current', ev.target.checked)}
                  />
                  I currently work here
                </Label>
                <div className="flex flex-col gap-2">
                  <Label className="text-xs uppercase tracking-wider text-muted-foreground">Bullets</Label>
                  {e.bullets.map((b, i) => {
                    const key = `exp:${e.id}:${i}`
                    return (
                      <div className="bullet-row" key={i}>
                        <Textarea
                          className="min-h-11"
                          value={b}
                          onChange={(ev) => setBullet(e.id, i, ev.target.value)}
                          rows={2}
                          placeholder="Led / shipped / cut … with a number."
                        />
                        <div className="bullet-actions">
                          <Button
                            variant="outline"
                            size="xs"
                            disabled={ai.busy || !b.trim()}
                            onClick={() => runBulletAi(key + ':rw', e.id, i, b, 'rewrite')}
                            title="Rewrite stronger with AI"
                          >
                            {ai.busy && ai.key === key + ':rw' ? <span className="spinner" /> : 'AI ✎'}
                          </Button>
                          <Button
                            variant="outline"
                            size="xs"
                            disabled={ai.busy || !b.trim() || !hasJd}
                            onClick={() => runBulletAi(key + ':t', e.id, i, b, 'tailor')}
                            title={hasJd ? 'Tailor to the pasted job description' : 'Paste a job description below first'}
                          >
                            {ai.busy && ai.key === key + ':t' ? <span className="spinner" /> : 'Tailor'}
                          </Button>
                          <Button
                            variant="outline"
                            size="icon-xs"
                            onClick={() => rmBullet(e.id, i)}
                            aria-label="Remove bullet"
                          >
                            –
                          </Button>
                        </div>
                      </div>
                    )
                  })}
                  <Button variant="outline" size="xs" className="w-fit" onClick={() => addBullet(e.id)}>
                    + bullet
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
          {ai.error && <p className="ai-error">{ai.error}</p>}
          <Button variant="outline" size="sm" className="w-fit" onClick={addExp}>
            + Add role
          </Button>
        </Section>

        {/* Projects */}
        <Section title="Projects">
          {data.projects.length === 0 && (
            <p className="text-sm italic text-muted-foreground">Optional — side projects, OSS, notable work.</p>
          )}
          {data.projects.map((p, idx) => (
            <Card size="sm" key={p.id}>
              <CardHeader>
                <CardTitle>{p.name || `Project ${idx + 1}`}</CardTitle>
                <CardAction>
                  <Button variant="outline" size="icon-xs" onClick={() => rmProj(p.id)} aria-label="Remove">
                    ✕
                  </Button>
                </CardAction>
              </CardHeader>
              <CardContent>
                <div className="grid-2">
                  <Field label="Name" value={p.name} onChange={(v) => setProj(p.id, 'name', v)} />
                  <Field label="Link" value={p.link} onChange={(v) => setProj(p.id, 'link', v)} />
                </div>
                <Field label="Description" value={p.description} onChange={(v) => setProj(p.id, 'description', v)} />
                {p.bullets.map((b, i) => (
                  <div className="bullet-row" key={i}>
                    <Textarea
                      className="min-h-10"
                      value={b}
                      onChange={(ev) => setProjBullet(p.id, i, ev.target.value)}
                      rows={1}
                      placeholder="Highlight"
                    />
                  </div>
                ))}
                <Button variant="outline" size="xs" className="w-fit" onClick={() => addProjBullet(p.id)}>
                  + highlight
                </Button>
              </CardContent>
            </Card>
          ))}
          <Button variant="outline" size="sm" className="w-fit" onClick={addProj}>
            + Add project
          </Button>
        </Section>

        {/* Education */}
        <Section title="Education">
          {data.education.length === 0 && (
            <p className="text-sm italic text-muted-foreground">Add degrees, certs, bootcamps.</p>
          )}
          {data.education.map((ed, idx) => (
            <Card size="sm" key={ed.id}>
              <CardHeader>
                <CardTitle>{ed.school || `Education ${idx + 1}`}</CardTitle>
                <CardAction>
                  <Button variant="outline" size="icon-xs" onClick={() => rmEdu(ed.id)} aria-label="Remove">
                    ✕
                  </Button>
                </CardAction>
              </CardHeader>
              <CardContent>
                <div className="grid-2">
                  <Field label="School" value={ed.school} onChange={(v) => setEdu(ed.id, 'school', v)} />
                  <Field label="Degree" value={ed.degree} onChange={(v) => setEdu(ed.id, 'degree', v)} />
                  <Field label="Field" value={ed.field} onChange={(v) => setEdu(ed.id, 'field', v)} />
                  <Field label="Location" value={ed.location} onChange={(v) => setEdu(ed.id, 'location', v)} />
                  <Field label="Start" value={ed.start} onChange={(v) => setEdu(ed.id, 'start', v)} placeholder="2011" />
                  <Field label="End" value={ed.end} onChange={(v) => setEdu(ed.id, 'end', v)} placeholder="2015" />
                </div>
                <Field label="Note (honours, GPA…)" value={ed.note} onChange={(v) => setEdu(ed.id, 'note', v)} />
              </CardContent>
            </Card>
          ))}
          <Button variant="outline" size="sm" className="w-fit" onClick={addEdu}>
            + Add education
          </Button>
        </Section>

        {/* Skills */}
        <Section title="Skills">
          {data.skills.length === 0 && (
            <p className="text-sm italic text-muted-foreground">Group by category — e.g. Languages, Infra.</p>
          )}
          {data.skills.map((s) => (
            <div className="grid items-end gap-3 sm:grid-cols-[1fr_2fr_auto]" key={s.id}>
              <Field label="Category" value={s.category} onChange={(v) => setSkill(s.id, 'category', v)} />
              <Field label="Items (comma-separated)" value={s.items} onChange={(v) => setSkill(s.id, 'items', v)} />
              <Button variant="outline" size="icon-sm" onClick={() => rmSkill(s.id)} aria-label="Remove">
                ✕
              </Button>
            </div>
          ))}
          <Button variant="outline" size="sm" className="w-fit" onClick={addSkill}>
            + Add skill group
          </Button>
        </Section>

        {/* Template + accent */}
        <Section title="Template">
          <div className="flex flex-wrap gap-3">
            {TEMPLATES.map((t) => (
              <Button
                key={t.id}
                variant={data.template === t.id ? 'secondary' : 'outline'}
                className={`h-auto min-w-[130px] flex-col items-start px-3 py-2 text-left whitespace-normal ${data.template === t.id ? 'border-primary' : ''}`}
                aria-pressed={data.template === t.id}
                onClick={() => setTemplate(t.id)}
              >
                <strong className="text-sm font-semibold">{t.name}</strong>
                <span className="text-xs font-normal text-muted-foreground">{t.blurb}</span>
              </Button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <Label className="text-xs uppercase tracking-wider text-muted-foreground">Accent</Label>
            {ACCENTS.map((a) => (
              <Button
                key={a}
                variant="outline"
                size="icon-xs"
                className={`size-7 rounded-full border-2 p-0 ${data.accent === a ? 'scale-110 border-foreground' : 'border-border'}`}
                style={{ background: a }}
                aria-pressed={data.accent === a}
                aria-label={`Accent ${a}`}
                onClick={() => setAccent(a)}
              />
            ))}
          </div>
        </Section>

        {/* AI / job match */}
        <AiPanel data={data} jd={jd} onJdChange={changeJd} storageError={jdError} />
      </div>

      {/* PREVIEW PANE */}
      <div className="preview-pane">
        <div className="preview-scroll">
          <div id="print-root">
            <ResumePreview data={data} />
          </div>
        </div>
      </div>
    </div>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">{title}</CardTitle>
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  )
}

function Field({
  label,
  value,
  onChange,
  type = 'text',
  placeholder,
  disabled,
}: {
  label: string
  value: string
  onChange: (v: string) => void
  type?: string
  placeholder?: string
  disabled?: boolean
}) {
  const id = label.toLowerCase().replace(/[^a-z0-9]+/g, '-') + '-' + useId()
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        type={type}
        value={value}
        placeholder={placeholder}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  )
}
