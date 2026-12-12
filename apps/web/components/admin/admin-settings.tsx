'use client';

import { useSecuritySettings, useUpdateSecuritySettings } from 'app-frontend';
import type { SecuritySettings } from 'app-shared';
import { Check, Save, ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Label, Textarea } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';

interface FormState {
  domains: string;
  examSecondsPerQuestion: number;
  examMaxAttempts: number;
  examPassPercentage: number;
  examLateGraceSeconds: number;
  enabled: boolean;
  windowMs: number;
  max: number;
  ipMax: number;
  overallMax: number;
  authMax: number;
  loginMax: number;
  submitMax: number;
}

const defaults: FormState = {
  domains: '',
  examSecondsPerQuestion: 60,
  examMaxAttempts: 3,
  examPassPercentage: 50,
  examLateGraceSeconds: 60,
  enabled: true,
  windowMs: 60000,
  max: 120,
  ipMax: 300,
  overallMax: 2000,
  authMax: 30,
  loginMax: 30,
  submitMax: 10,
};

function toForm(data: SecuritySettings): FormState {
  return {
    domains: data.allowedEmailDomains.join('\n'),
    examSecondsPerQuestion: data.examSecondsPerQuestion,
    examMaxAttempts: data.examMaxAttempts,
    examPassPercentage: data.examPassPercentage,
    examLateGraceSeconds: data.examLateGraceSeconds,
    enabled: data.rateLimit.enabled,
    windowMs: data.rateLimit.windowMs,
    max: data.rateLimit.max,
    ipMax: data.rateLimit.ipMax,
    overallMax: data.rateLimit.overallMax,
    authMax: data.rateLimit.authMax,
    loginMax: data.rateLimit.loginMax,
    submitMax: data.rateLimit.submitMax,
  };
}

export function AdminSettings() {
  const { data, isLoading } = useSecuritySettings();
  const update = useUpdateSecuritySettings();
  const [form, setForm] = useState<FormState | null>(null);
  const [synced, setSynced] = useState(data);
  const [saved, setSaved] = useState(false);

  // Adjust local state during render when fresh server data arrives.
  if (data && data !== synced) {
    setSynced(data);
    setForm(toForm(data));
  }

  const values = form ?? defaults;

  function patch(next: Partial<FormState>) {
    setForm((current) => ({ ...(current ?? defaults), ...next }));
  }

  function save() {
    const settings: SecuritySettings = {
      allowedEmailDomains: values.domains
        .split(/[\n,]/)
        .map((value) => value.trim().replace(/^@/, '').toLowerCase())
        .filter(Boolean),
      examSecondsPerQuestion: Number(values.examSecondsPerQuestion),
      examMaxAttempts: Number(values.examMaxAttempts),
      examPassPercentage: Number(values.examPassPercentage),
      examLateGraceSeconds: Number(values.examLateGraceSeconds),
      rateLimit: {
        enabled: values.enabled,
        windowMs: Number(values.windowMs),
        max: Number(values.max),
        ipMax: Number(values.ipMax),
        overallMax: Number(values.overallMax),
        authMax: Number(values.authMax),
        loginMax: Number(values.loginMax),
        submitMax: Number(values.submitMax),
      },
    };
    update.mutate(settings, {
      onSuccess: () => {
        setSaved(true);
        window.setTimeout(() => setSaved(false), 2500);
      },
    });
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <header className="space-y-1">
        <h2 className="text-xl font-semibold tracking-tight sm:text-2xl">
          Access &amp; rate limits
        </h2>
        <p className="text-sm text-muted-foreground">
          Control who can sign in and how much traffic the API accepts.
        </p>
      </header>

      {isLoading ? (
        <Skeleton className="h-96 w-full rounded-xl" />
      ) : (
        <>
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-lg">
                <ShieldCheck className="size-5 text-primary" /> Allowed email domains
              </CardTitle>
              <CardDescription>
                One domain per line. Leave empty to allow every Google account. Administrators
                always bypass this list.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Textarea
                value={values.domains}
                onChange={(event) => patch({ domains: event.target.value })}
                placeholder={'school.edu.pk\ncollege.edu'}
                aria-label="Allowed email domains"
                className="min-h-32 font-mono"
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Exam policy</CardTitle>
              <CardDescription>
                Attempt cap, pass mark and network grace period. Time is per question: total =
                seconds per question × MCQs (60s × 100 = 100 minutes). Changes affect attempts
                started afterwards.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="examSecondsPerQuestion">Seconds per MCQ / question</Label>
                  <Input
                    id="examSecondsPerQuestion"
                    type="number"
                    min={5}
                    max={600}
                    value={values.examSecondsPerQuestion}
                    onChange={(event) =>
                      patch({ examSecondsPerQuestion: Number(event.target.value) })
                    }
                  />
                  <p className="text-sm text-muted-foreground">
                    5 – 600 per question. E.g. 60 × 100 MCQs = 100 minutes.
                  </p>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="examMaxAttempts">Max attempts</Label>
                  <Input
                    id="examMaxAttempts"
                    type="number"
                    min={1}
                    max={99}
                    value={values.examMaxAttempts}
                    onChange={(event) => patch({ examMaxAttempts: Number(event.target.value) })}
                  />
                  <p className="text-sm text-muted-foreground">1 – 99</p>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="examPassPercentage">Pass percentage</Label>
                  <Input
                    id="examPassPercentage"
                    type="number"
                    min={0}
                    max={100}
                    value={values.examPassPercentage}
                    onChange={(event) => patch({ examPassPercentage: Number(event.target.value) })}
                  />
                  <p className="text-sm text-muted-foreground">0 – 100</p>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="examLateGraceSeconds">Late grace (seconds)</Label>
                  <Input
                    id="examLateGraceSeconds"
                    type="number"
                    min={0}
                    max={300}
                    value={values.examLateGraceSeconds}
                    onChange={(event) =>
                      patch({ examLateGraceSeconds: Number(event.target.value) })
                    }
                  />
                  <p className="text-sm text-muted-foreground">0 – 300</p>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Rate limiting</CardTitle>
              <CardDescription>
                Every request counts against three rolling budgets: the route identity (user or
                anonymous IP), that IP across all routes, and the whole app. Changes take effect on
                the next request.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              <label className="flex min-h-11 items-center gap-3">
                <input
                  type="checkbox"
                  checked={values.enabled}
                  onChange={(event) => patch({ enabled: event.target.checked })}
                  className="size-4 accent-[var(--color-primary)]"
                />
                <span className="text-sm font-medium">Enable rate limiting</span>
              </label>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="windowMs">Window (milliseconds)</Label>
                  <Input
                    id="windowMs"
                    type="number"
                    min={1000}
                    max={3600000}
                    value={values.windowMs}
                    onChange={(event) => patch({ windowMs: Number(event.target.value) })}
                  />
                  <p className="text-sm text-muted-foreground">1,000 – 3,600,000</p>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="max">Per user / route max</Label>
                  <Input
                    id="max"
                    type="number"
                    min={1}
                    value={values.max}
                    onChange={(event) => patch({ max: Number(event.target.value) })}
                  />
                  <p className="text-sm text-muted-foreground">Default for all route buckets.</p>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="ipMax">Per IP max</Label>
                  <Input
                    id="ipMax"
                    type="number"
                    min={1}
                    value={values.ipMax}
                    onChange={(event) => patch({ ipMax: Number(event.target.value) })}
                  />
                  <p className="text-sm text-muted-foreground">
                    Shared by every route from one IP.
                  </p>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="overallMax">Overall max</Label>
                  <Input
                    id="overallMax"
                    type="number"
                    min={1}
                    value={values.overallMax}
                    onChange={(event) => patch({ overallMax: Number(event.target.value) })}
                  />
                  <p className="text-sm text-muted-foreground">Shared by the whole app.</p>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="authMax">Auth max</Label>
                  <Input
                    id="authMax"
                    type="number"
                    min={1}
                    value={values.authMax}
                    onChange={(event) => patch({ authMax: Number(event.target.value) })}
                  />
                  <p className="text-sm text-muted-foreground">
                    Overrides the route max on sign-in.
                  </p>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="loginMax">Login max</Label>
                  <Input
                    id="loginMax"
                    type="number"
                    min={1}
                    value={values.loginMax}
                    onChange={(event) => patch({ loginMax: Number(event.target.value) })}
                  />
                  <p className="text-sm text-muted-foreground">
                    Sign-in attempts per IP in 15 minutes.
                  </p>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="submitMax">Submit max</Label>
                  <Input
                    id="submitMax"
                    type="number"
                    min={1}
                    value={values.submitMax}
                    onChange={(event) => patch({ submitMax: Number(event.target.value) })}
                  />
                  <p className="text-sm text-muted-foreground">
                    Overrides the route max on submit.
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2">
              {saved && (
                <Badge variant="success">
                  <Check className="size-3" /> Saved
                </Badge>
              )}
              {update.isError && (
                <p className="text-sm text-destructive" role="alert">
                  {update.error instanceof Error
                    ? update.error.message
                    : 'Could not save settings. Check the values and try again.'}
                </p>
              )}
            </div>
            <Button
              size="lg"
              className="w-full sm:w-auto"
              onClick={save}
              disabled={update.isPending || !form}
            >
              <Save /> {update.isPending ? 'Saving…' : 'Save settings'}
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
