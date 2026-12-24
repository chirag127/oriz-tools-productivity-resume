import { Badge } from '@chirag127/oriz-shell/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '@chirag127/oriz-shell/ui/card'
import { Label } from '@chirag127/oriz-shell/ui/label'
import { Progress } from '@chirag127/oriz-shell/ui/progress'
import { keywordGap, type ResumeData } from '../lib/resume'
import { Textarea } from './ui/textarea'

export default function AiPanel({ data, jd, onJdChange, storageError }: {
  data: ResumeData
  jd: string
  onJdChange: (value: string) => void
  storageError: string
}) {
  const gap = jd.trim() ? keywordGap(data, jd) : null

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Job-match check</CardTitle>
      </CardHeader>
      <CardContent>
        <p className="text-sm italic text-muted-foreground">
          Paste a job description. Keyword-gap runs instantly, offline. AI bullet-tailoring lives on each Experience
          bullet (the “Tailor” button) once you paste a JD here.
        </p>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="jd">Job description</Label>
          <Textarea
            id="jd"
            className="min-h-24"
            value={jd}
            onChange={(e) => onJdChange(e.target.value)}
            placeholder="Paste the target job posting here…"
            rows={6}
          />
        </div>

        {storageError && <p role="alert" className="text-sm text-destructive">{storageError}</p>}

        {gap && (
          <div className="flex flex-col gap-3">
            <div className="flex items-baseline justify-between">
              <strong>Keyword coverage</strong>
              <span>{gap.score}%</span>
            </div>
            <Progress value={gap.score} aria-label="Keyword coverage" />
            {gap.missing.length > 0 && (
              <>
                <p className="text-sm italic text-muted-foreground">
                  Missing keywords — weave the true ones into your bullets:
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {gap.missing.slice(0, 30).map((k) => (
                    <Badge variant="destructive" key={k}>
                      {k}
                    </Badge>
                  ))}
                </div>
              </>
            )}
            {gap.matched.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {gap.matched.slice(0, 20).map((k) => (
                  <Badge variant="secondary" key={k}>
                    {k}
                  </Badge>
                ))}
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  )
}
