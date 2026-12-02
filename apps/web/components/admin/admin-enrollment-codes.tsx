'use client';

import {
  useClasses,
  useCreateEnrollmentCode,
  useDeleteEnrollmentCode,
  useEnrollmentCodes,
  useUpdateEnrollmentCode,
} from 'app-frontend';
import { Check, Copy, KeyRound, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Label } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';

function formatDate(value: string | null): string {
  if (!value) return 'No expiry';
  return new Date(value).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

function codeStatus(row: {
  isActive: boolean;
  expiresAt: string | null;
  remainingUses: number | null;
}): { label: string; variant: 'success' | 'muted' | 'warning' | 'destructive' } {
  if (!row.isActive) return { label: 'Revoked', variant: 'destructive' };
  if (row.expiresAt && Date.parse(row.expiresAt) <= Date.now()) {
    return { label: 'Expired', variant: 'warning' };
  }
  if (row.remainingUses !== null && row.remainingUses <= 0) {
    return { label: 'Used up', variant: 'warning' };
  }
  return { label: 'Active', variant: 'success' };
}

export function AdminEnrollmentCodes() {
  const classesQuery = useClasses();
  const codesQuery = useEnrollmentCodes();
  const createCode = useCreateEnrollmentCode();
  const updateCode = useUpdateEnrollmentCode();
  const deleteCode = useDeleteEnrollmentCode();

  const [classId, setClassId] = useState('');
  const [label, setLabel] = useState('');
  const [maxUses, setMaxUses] = useState('');
  const [expiresAt, setExpiresAt] = useState('');
  const [copied, setCopied] = useState<string | null>(null);
  const [error, setError] = useState('');

  const classes = classesQuery.data ?? [];
  const selectedClassId = classId || classes[0]?.id || '';
  const codes = useMemo(
    () =>
      (codesQuery.data ?? []).filter((row) => !selectedClassId || row.classId === selectedClassId),
    [codesQuery.data, selectedClassId],
  );

  function create() {
    setError('');
    if (!selectedClassId) {
      setError('Create a class before generating an enrollment code.');
      return;
    }
    const parsedMax = maxUses.trim() ? Number(maxUses) : null;
    if (parsedMax !== null && (!Number.isInteger(parsedMax) || parsedMax < 1)) {
      setError('Usage limit must be a whole number of at least 1.');
      return;
    }
    createCode.mutate(
      {
        classId: selectedClassId,
        label: label.trim(),
        maxUses: parsedMax,
        expiresAt: expiresAt ? new Date(expiresAt).toISOString() : null,
      },
      {
        onSuccess: () => {
          setLabel('');
          setMaxUses('');
          setExpiresAt('');
        },
        onError: (cause) =>
          setError(cause instanceof Error ? cause.message : 'Could not create the code.'),
      },
    );
  }

  async function copy(code: string) {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(code);
      window.setTimeout(() => setCopied(null), 1800);
    } catch {
      setCopied(null);
    }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <header className="space-y-1">
        <h2 className="text-xl font-semibold tracking-tight sm:text-2xl">Class enrollment codes</h2>
        <p className="text-sm text-muted-foreground">
          Guests use these codes to open a class without an account. Codes grant content access
          only; they are not sign-in credentials and never appear in public class listings.
        </p>
      </header>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <KeyRound className="size-5 text-primary" /> Generate a code
          </CardTitle>
          <CardDescription>
            Codes are unique per class, can be revoked at any time and expire automatically when
            their usage limit is reached.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="code-class">Class</Label>
              <select
                id="code-class"
                value={selectedClassId}
                onChange={(event) => setClassId(event.target.value)}
                className="h-10 w-full rounded-lg border border-border bg-surface px-3 text-sm outline-none focus:border-primary/50"
              >
                {classes.length === 0 && <option value="">No classes yet</option>}
                {classes.map((classroom) => (
                  <option key={classroom.id} value={classroom.id}>
                    {classroom.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="code-label">Label (optional)</Label>
              <Input
                id="code-label"
                value={label}
                onChange={(event) => setLabel(event.target.value)}
                placeholder="e.g. Class 9 — section A"
                maxLength={100}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="code-max">Usage limit (optional)</Label>
              <Input
                id="code-max"
                type="number"
                min={1}
                value={maxUses}
                onChange={(event) => setMaxUses(event.target.value)}
                placeholder="Unlimited"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="code-expiry">Expiry (optional)</Label>
              <Input
                id="code-expiry"
                type="datetime-local"
                value={expiresAt}
                onChange={(event) => setExpiresAt(event.target.value)}
              />
            </div>
          </div>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <Button onClick={create} disabled={createCode.isPending || !selectedClassId}>
            <Plus /> {createCode.isPending ? 'Generating…' : 'Generate code'}
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <RefreshCw className="size-5 text-primary" /> Codes for this class
          </CardTitle>
          <CardDescription>
            Deactivate a code to stop new enrollments immediately; guests who already verified it
            are re-checked on every request. Delete removes it permanently.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {codesQuery.isLoading ? (
            <Skeleton className="h-24 w-full rounded-lg" />
          ) : codes.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No codes for this class yet. Generate one above and share it with your students.
            </p>
          ) : (
            <ul className="divide-y divide-border">
              {codes.map((row) => {
                const status = codeStatus(row);
                return (
                  <li key={row.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <code className="rounded-lg bg-muted px-2 py-1 font-mono text-sm font-semibold tracking-wider">
                          {row.code}
                        </code>
                        <Badge variant={status.variant} size="sm">
                          {status.label}
                        </Badge>
                      </div>
                      <p className="mt-1 text-sm text-muted-foreground">
                        {row.label ? `${row.label} · ` : ''}
                        {row.className} · used {row.useCount}
                        {row.maxUses !== null ? `/${row.maxUses}` : ''} ·{' '}
                        {formatDate(row.expiresAt)}
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-wrap gap-1.5">
                      <Button variant="outline" size="sm" onClick={() => void copy(row.code)}>
                        {copied === row.code ? <Check /> : <Copy />}
                        {copied === row.code ? 'Copied' : 'Copy'}
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={updateCode.isPending}
                        onClick={() =>
                          updateCode.mutate({ id: row.id, patch: { isActive: !row.isActive } })
                        }
                      >
                        {row.isActive ? 'Deactivate' : 'Activate'}
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={deleteCode.isPending}
                        onClick={() => {
                          if (
                            window.confirm(
                              'Delete this code permanently? Students using it will lose class access.',
                            )
                          ) {
                            deleteCode.mutate(row.id);
                          }
                        }}
                      >
                        <Trash2 /> Delete
                      </Button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
