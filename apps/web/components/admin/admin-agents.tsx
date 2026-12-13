'use client';

import {
  type AgentJob,
  type AgentJobStatus,
  type AgentPolicy,
  type AgentStructure,
  type AgentToken,
  useAgentJobs,
  useAgentPolicy,
  useAgentStatus,
  useAgentTokens,
  useApproveAgentJob,
  useCancelAgentJob,
  useCreateAgentJob,
  useCreateAgentToken,
  useRejectAgentJob,
  useRevokeAgentToken,
  useUpdateAgentPolicy,
} from 'app-frontend';
import {
  Activity,
  Check,
  Copy,
  KeyRound,
  Plus,
  RefreshCw,
  Save,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react';
import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Label, Textarea } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';

const TERMINAL: readonly AgentJobStatus[] = [
  'completed',
  'failed',
  'cancelled',
  'rejected',
  'expired',
];

const STATUS_FILTERS: readonly { value: string; label: string }[] = [
  { value: '', label: 'All statuses' },
  { value: 'queued', label: 'Queued' },
  { value: 'verifying', label: 'Verifying' },
  { value: 'pending_review', label: 'Needs review' },
  { value: 'completed', label: 'Completed' },
  { value: 'import_failed', label: 'Import failed' },
  { value: 'failed', label: 'Failed' },
  { value: 'cancelled', label: 'Cancelled' },
];

const DEFAULT_STRUCTURE = JSON.stringify(
  {
    subject: 'Applied Physics',
    chapters: [
      {
        title: 'Atomic Structure',
        weight: 100,
        topics: [{ title: 'Bohr Model', weight: 100, target: 5 }],
      },
    ],
  },
  null,
  2,
);

const NUMERIC_POLICY_FIELDS = [
  {
    key: 'minQuestionsPerJob',
    label: 'Minimum questions per job',
    hint: 'Payloads below this count are rejected.',
    min: 0,
    max: 10_000,
  },
  {
    key: 'maxQuestionsPerJob',
    label: 'Maximum questions per job',
    hint: 'Hard cap for admin jobs.',
    min: 1,
    max: 10_000,
  },
  {
    key: 'userMaxQuestionsPerJob',
    label: 'Maximum questions per student job',
    hint: 'Further limited by the cap above.',
    min: 1,
    max: 10_000,
  },
  {
    key: 'studentDailyJobQuota',
    label: 'Student daily job quota',
    hint: 'Jobs one student may queue per day.',
    min: 0,
    max: 1_000,
  },
  {
    key: 'adminDailyJobQuota',
    label: 'Admin daily job quota',
    hint: 'Jobs one admin may queue per day.',
    min: 0,
    max: 10_000,
  },
  {
    key: 'studentMaxConcurrentJobs',
    label: 'Student concurrent jobs',
    hint: 'Jobs running at once per student.',
    min: 1,
    max: 50,
  },
  {
    key: 'adminMaxConcurrentJobs',
    label: 'Admin concurrent jobs',
    hint: 'Jobs running at once per admin.',
    min: 1,
    max: 500,
  },
  {
    key: 'maxPayloadChars',
    label: 'Maximum payload size (chars)',
    hint: 'Anything larger is rejected before verification.',
    min: 1_000,
    max: 50_000_000,
  },
] as const;

type NumericPolicyKey = (typeof NUMERIC_POLICY_FIELDS)[number]['key'];

type PolicyForm = Record<NumericPolicyKey, string> & {
  userJobsRequireApproval: boolean;
  allowedProviders: string;
  studentProviders: string;
};

function policyToForm(policy: AgentPolicy): PolicyForm {
  return {
    userJobsRequireApproval: policy.userJobsRequireApproval,
    minQuestionsPerJob: String(policy.minQuestionsPerJob),
    maxQuestionsPerJob: String(policy.maxQuestionsPerJob),
    userMaxQuestionsPerJob: String(policy.userMaxQuestionsPerJob),
    studentDailyJobQuota: String(policy.studentDailyJobQuota),
    adminDailyJobQuota: String(policy.adminDailyJobQuota),
    studentMaxConcurrentJobs: String(policy.studentMaxConcurrentJobs),
    adminMaxConcurrentJobs: String(policy.adminMaxConcurrentJobs),
    allowedProviders: policy.allowedProviders.join(', '),
    studentProviders: policy.studentProviders.join(', '),
    maxPayloadChars: String(policy.maxPayloadChars),
  };
}

function splitProviders(value: string): string[] {
  return value
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

function statusVariant(status: AgentJobStatus): 'success' | 'warning' | 'destructive' | 'muted' {
  if (status === 'completed') return 'success';
  if (status === 'pending_review' || status === 'import_failed') return 'warning';
  if (status === 'failed' || status === 'rejected' || status === 'expired') return 'destructive';
  if (status === 'cancelled') return 'muted';
  return 'muted';
}

function shortId(value: string): string {
  return value.slice(0, 8);
}

function formatDate(value: string | null): string {
  if (!value) return '—';
  return new Date(value).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function PolicyEditor({ policy }: { policy: AgentPolicy }) {
  const updatePolicy = useUpdateAgentPolicy();
  const [form, setForm] = useState<PolicyForm>(() => policyToForm(policy));
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);

  function setField<K extends keyof PolicyForm>(key: K, value: PolicyForm[K]) {
    setForm((current) => ({ ...current, [key]: value }));
    setSaved(false);
  }

  function save() {
    setError('');
    setSaved(false);

    const patch: Partial<AgentPolicy> = {
      userJobsRequireApproval: form.userJobsRequireApproval,
      allowedProviders: splitProviders(form.allowedProviders),
      studentProviders: splitProviders(form.studentProviders),
    };

    for (const field of NUMERIC_POLICY_FIELDS) {
      const raw = form[field.key].trim();
      const value = Number(raw);
      if (!raw || !Number.isInteger(value) || value < field.min || value > field.max) {
        setError(`${field.label} must be a whole number between ${field.min} and ${field.max}.`);
        return;
      }
      patch[field.key] = value;
    }

    updatePolicy.mutate(patch, {
      onSuccess: () => setSaved(true),
      onError: (cause) =>
        setError(cause instanceof Error ? cause.message : 'Could not save the policy.'),
    });
  }

  return (
    <div className="space-y-4">
      <label className="flex items-start gap-2.5 rounded-lg border border-border p-3">
        <input
          type="checkbox"
          checked={form.userJobsRequireApproval}
          onChange={(event) => setField('userJobsRequireApproval', event.target.checked)}
          className="mt-0.5 size-4 rounded border-input accent-[var(--primary)]"
        />
        <span className="min-w-0 space-y-0.5">
          <span className="block text-sm font-medium">Require approval for student drafts</span>
          <span className="block text-sm text-muted-foreground">
            When off, a verified student draft is completed immediately instead of waiting in the
            review queue.
          </span>
        </span>
      </label>

      <div className="grid gap-3 sm:grid-cols-2">
        {NUMERIC_POLICY_FIELDS.map((field) => (
          <div key={field.key} className="space-y-2">
            <Label htmlFor={`policy-${field.key}`}>{field.label}</Label>
            <Input
              id={`policy-${field.key}`}
              type="number"
              inputMode="numeric"
              min={field.min}
              max={field.max}
              value={form[field.key]}
              onChange={(event) => setField(field.key, event.target.value)}
            />
            <p className="text-sm text-muted-foreground">{field.hint}</p>
          </div>
        ))}
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="policy-allowed-providers">Allowed providers</Label>
          <Input
            id="policy-allowed-providers"
            value={form.allowedProviders}
            onChange={(event) => setField('allowedProviders', event.target.value)}
            placeholder="empty = any configured provider"
          />
          <p className="text-sm text-muted-foreground">
            Comma-separated. Empty allows every provider the agent server has configured.
          </p>
        </div>
        <div className="space-y-2">
          <Label htmlFor="policy-student-providers">Student providers</Label>
          <Input
            id="policy-student-providers"
            value={form.studentProviders}
            onChange={(event) => setField('studentProviders', event.target.value)}
            placeholder="empty = same as allowed"
          />
          <p className="text-sm text-muted-foreground">
            Comma-separated extra restriction for student jobs.
          </p>
        </div>
      </div>

      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}

      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={save} disabled={updatePolicy.isPending}>
          <Save /> {updatePolicy.isPending ? 'Saving…' : 'Save policy'}
        </Button>
        {saved ? (
          <span className="flex items-center gap-1 text-sm text-success">
            <Check className="size-4" aria-hidden /> Saved. Active within about 30 seconds.
          </span>
        ) : null}
      </div>
    </div>
  );
}

function AgentPolicyPanel() {
  const policyQuery = useAgentPolicy();

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-lg">
          <SlidersHorizontal className="size-5 text-primary" /> Limits &amp; policy
        </CardTitle>
        <CardDescription>
          Quotas, question caps, approval and provider rules. Saved to the database and refreshed by
          the API on a short interval.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {policyQuery.isLoading ? (
          <Skeleton className="h-40 w-full rounded-lg" />
        ) : policyQuery.isError || !policyQuery.data ? (
          <p className="text-sm text-destructive" role="alert">
            Could not load the agent policy.
          </p>
        ) : (
          <PolicyEditor policy={policyQuery.data} />
        )}
      </CardContent>
    </Card>
  );
}

export function AdminAgents() {
  const statusQuery = useAgentStatus();
  const jobsQuery = useAgentJobs({ limit: 25 });
  const tokensQuery = useAgentTokens();

  const createJob = useCreateAgentJob();
  const cancelJob = useCancelAgentJob();
  const approveJob = useApproveAgentJob();
  const rejectJob = useRejectAgentJob();
  const createToken = useCreateAgentToken();
  const revokeToken = useRevokeAgentToken();

  const [filter, setFilter] = useState('');
  const [kind, setKind] = useState<'questions' | 'study_content'>('questions');
  const [subject, setSubject] = useState('');
  const [instruction, setInstruction] = useState('');
  const [provider, setProvider] = useState('');
  const [model, setModel] = useState('');
  const [maxAttempts, setMaxAttempts] = useState(3);
  const [structureText, setStructureText] = useState(DEFAULT_STRUCTURE);
  const [chapterId, setChapterId] = useState('');
  const [jobError, setJobError] = useState('');
  const [createdJobId, setCreatedJobId] = useState<string | null>(null);

  const [tokenName, setTokenName] = useState('');
  const [expiresInDays, setExpiresInDays] = useState('90');
  const [issuedToken, setIssuedToken] = useState<string | null>(null);
  const [tokenError, setTokenError] = useState('');
  const [copied, setCopied] = useState(false);

  const status = statusQuery.data;
  const jobs = (jobsQuery.data?.data ?? []).filter((job) => !filter || job.status === filter);

  function submitJob() {
    setJobError('');
    setCreatedJobId(null);

    if (subject.trim().length < 1) {
      setJobError('Give the subject a name.');
      return;
    }
    if (instruction.trim().length < 1) {
      setJobError('Describe what the agent should generate.');
      return;
    }

    let structure: unknown;
    if (kind === 'questions') {
      try {
        structure = JSON.parse(structureText);
      } catch {
        setJobError('The chapter structure is not valid JSON.');
        return;
      }
      const chapters = (structure as { chapters?: unknown }).chapters;
      if (!Array.isArray(chapters) || chapters.length === 0) {
        setJobError('The structure needs at least one chapter.');
        return;
      }
    }
    if (kind === 'study_content' && !chapterId.trim()) {
      setJobError('Study-content jobs need the target chapter id.');
      return;
    }

    createJob.mutate(
      {
        kind,
        subject: subject.trim(),
        instruction: instruction.trim(),
        ...(kind === 'questions'
          ? { structure: structure as AgentStructure }
          : { chapterId: chapterId.trim() }),
        ...(provider.trim() ? { provider: provider.trim() } : {}),
        ...(model.trim() ? { model: model.trim() } : {}),
        maxAttempts,
      },
      {
        onSuccess: (created: AgentJob) => {
          setCreatedJobId(created.jobId);
          setInstruction('');
        },
        onError: (error) =>
          setJobError(error instanceof Error ? error.message : 'Could not create the job.'),
      },
    );
  }

  function submitToken() {
    setTokenError('');
    setIssuedToken(null);
    if (tokenName.trim().length < 2) {
      setTokenError('Give the token a name so you can recognise it later.');
      return;
    }
    const days = expiresInDays.trim() ? Number(expiresInDays) : null;
    if (days !== null && (!Number.isInteger(days) || days < 1)) {
      setTokenError('Expiry must be a whole number of days, or empty for no expiry.');
      return;
    }
    createToken.mutate(
      { name: tokenName.trim(), expiresInDays: days },
      {
        onSuccess: (issued) => {
          setIssuedToken(issued.token);
          setTokenName('');
        },
        onError: (error) =>
          setTokenError(error instanceof Error ? error.message : 'Could not create the token.'),
      },
    );
  }

  async function copyToken() {
    if (!issuedToken) return;
    try {
      await navigator.clipboard.writeText(issuedToken);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <Activity className="size-5 text-primary" /> Agent server
          </CardTitle>
          <CardDescription>
            Jobs are generated on the separate agent service and every payload is re-verified here
            before it can reach the catalog.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {statusQuery.isLoading ? (
            <Skeleton className="h-16 w-full rounded-lg" />
          ) : statusQuery.isError || !status ? (
            <p className="text-sm text-destructive" role="alert">
              Could not read the agent status. Check that the bridge is configured and the API is
              running.
            </p>
          ) : (
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <Badge variant={status.connected ? 'success' : 'warning'} size="sm">
                {status.connected
                  ? 'Connected'
                  : status.configured
                    ? 'Disconnected'
                    : 'Not configured'}
              </Badge>
              <span className="text-muted-foreground">
                Agent: <span className="font-medium text-foreground">{status.agentId ?? '—'}</span>
              </span>
              <span className="text-muted-foreground">
                Active jobs:{' '}
                <span className="font-medium text-foreground">{status.activeJobs ?? 0}</span>
              </span>
              <span className="text-muted-foreground">
                Last message: {formatDate(status.lastMessageAt)}
              </span>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => void statusQuery.refetch()}
                disabled={statusQuery.isFetching}
              >
                <RefreshCw /> Refresh
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <Sparkles className="size-5 text-primary" /> Generate with agents
          </CardTitle>
          <CardDescription>
            Question jobs fill the chapter/topic structure you paste below; the agent may only use
            those titles. Admin jobs import straight into the catalog once verified.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="agent-kind">Job kind</Label>
              <select
                id="agent-kind"
                value={kind}
                onChange={(event) => setKind(event.target.value as 'questions' | 'study_content')}
                className="h-10 w-full rounded-lg border border-border bg-surface px-3 text-sm outline-none focus:border-primary/50"
              >
                <option value="questions">Questions</option>
                <option value="study_content">Study content</option>
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="agent-subject">Subject</Label>
              <Input
                id="agent-subject"
                value={subject}
                onChange={(event) => setSubject(event.target.value)}
                placeholder="e.g. Applied Physics"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="agent-provider">Provider (optional)</Label>
              <Input
                id="agent-provider"
                value={provider}
                onChange={(event) => setProvider(event.target.value)}
                placeholder="fake, deepseek, glm…"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="agent-model">Model (optional)</Label>
              <Input
                id="agent-model"
                value={model}
                onChange={(event) => setModel(event.target.value)}
                placeholder="provider default"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="agent-attempts">Max attempts</Label>
              <Input
                id="agent-attempts"
                type="number"
                min={1}
                max={10}
                value={maxAttempts}
                onChange={(event) => setMaxAttempts(Number(event.target.value))}
              />
            </div>
            {kind === 'study_content' ? (
              <div className="space-y-2">
                <Label htmlFor="agent-chapter">Target chapter id</Label>
                <Input
                  id="agent-chapter"
                  value={chapterId}
                  onChange={(event) => setChapterId(event.target.value)}
                  placeholder="uuid of an existing chapter"
                />
              </div>
            ) : null}
          </div>

          <div className="space-y-2">
            <Label htmlFor="agent-instruction">Instruction</Label>
            <Textarea
              id="agent-instruction"
              value={instruction}
              onChange={(event) => setInstruction(event.target.value)}
              placeholder="What should the agent produce? Scope, difficulty mix, question styles…"
              className="min-h-24"
            />
          </div>

          {kind === 'questions' ? (
            <div className="space-y-2">
              <Label htmlFor="agent-structure">Chapter/topic structure (JSON)</Label>
              <Textarea
                id="agent-structure"
                value={structureText}
                onChange={(event) => setStructureText(event.target.value)}
                spellCheck={false}
                className="min-h-48 font-mono text-xs"
              />
              <p className="text-sm text-muted-foreground">
                Titles here are canonical: the returned payload is rejected if it invents a chapter
                or topic.
              </p>
            </div>
          ) : null}

          {jobError ? (
            <p role="alert" className="text-sm text-destructive">
              {jobError}
            </p>
          ) : null}
          {createdJobId ? (
            <p className="text-sm text-muted-foreground">
              Job queued: <span className="font-mono text-foreground">{createdJobId}</span>. Follow
              it in the list below.
            </p>
          ) : null}

          <Button onClick={submitJob} disabled={createJob.isPending}>
            <Sparkles /> {createJob.isPending ? 'Queueing…' : 'Queue job'}
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <RefreshCw className="size-5 text-primary" /> Jobs &amp; review queue
          </CardTitle>
          <CardDescription>
            Student jobs wait in “Needs review”; approving re-verifies the stored payload before it
            is imported. This list refreshes every few seconds.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <Label htmlFor="agent-filter" className="sr-only">
              Filter by status
            </Label>
            <select
              id="agent-filter"
              value={filter}
              onChange={(event) => setFilter(event.target.value)}
              className="h-9 rounded-lg border border-border bg-surface px-3 text-sm outline-none focus:border-primary/50"
            >
              {STATUS_FILTERS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => void jobsQuery.refetch()}
              disabled={jobsQuery.isFetching}
            >
              <RefreshCw /> Refresh
            </Button>
          </div>

          {jobsQuery.isLoading ? (
            <Skeleton className="h-24 w-full rounded-lg" />
          ) : jobs.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No jobs match this filter yet. Queue one above.
            </p>
          ) : (
            <ul className="divide-y divide-border">
              {jobs.map((job) => (
                <li key={job.jobId} className="flex flex-col gap-2 py-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant={statusVariant(job.status)} size="sm">
                      {job.status.replace(/_/g, ' ')}
                    </Badge>
                    <span className="text-sm font-medium">{job.subject}</span>
                    <span className="text-sm text-muted-foreground">
                      {job.kind === 'questions' ? 'Questions' : 'Study content'} · {job.visibility}{' '}
                      · attempt {job.attempts}/{job.maxAttempts}
                      {job.questionCount !== null ? ` · ${job.questionCount} questions` : ''}
                    </span>
                  </div>
                  <p className="text-sm text-muted-foreground">
                    <span className="font-mono">{shortId(job.jobId)}</span> ·{' '}
                    {job.provider ?? 'default provider'}
                    {job.agentId ? ` · ${job.agentId}` : ''} · {formatDate(job.createdAt)}
                  </p>
                  {job.verificationIssues.length > 0 ? (
                    <p className="text-sm text-destructive">
                      {job.verificationIssues.slice(0, 3).join(' · ')}
                      {job.verificationIssues.length > 3
                        ? ` · +${job.verificationIssues.length - 3} more`
                        : ''}
                    </p>
                  ) : null}
                  {job.errorMessage && job.status !== 'completed' ? (
                    <p className="text-sm text-muted-foreground">{job.errorMessage}</p>
                  ) : null}
                  <div className="flex flex-wrap gap-1.5">
                    {job.status === 'pending_review' ? (
                      <>
                        <Button
                          size="sm"
                          disabled={approveJob.isPending}
                          onClick={() => approveJob.mutate(job.jobId)}
                        >
                          <Check /> Approve &amp; import
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={rejectJob.isPending}
                          onClick={() => {
                            const reason = window.prompt('Reason for rejecting this draft?') ?? '';
                            rejectJob.mutate({ jobId: job.jobId, reason: reason || undefined });
                          }}
                        >
                          <X /> Reject
                        </Button>
                      </>
                    ) : null}
                    {!TERMINAL.includes(job.status) ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={cancelJob.isPending}
                        onClick={() => cancelJob.mutate(job.jobId)}
                      >
                        <X /> Cancel
                      </Button>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <AgentPolicyPanel />

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <KeyRound className="size-5 text-primary" /> User tokens
          </CardTitle>
          <CardDescription>
            Tokens let scripts and mobile clients call the agent API as their owner. Only a hash is
            stored; the plaintext is shown once and cannot be recovered.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-[2fr_1fr_auto] sm:items-end">
            <div className="space-y-2">
              <Label htmlFor="token-name">Token name</Label>
              <Input
                id="token-name"
                value={tokenName}
                onChange={(event) => setTokenName(event.target.value)}
                placeholder="e.g. grading script"
                maxLength={80}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="token-expiry">Expires in (days)</Label>
              <Input
                id="token-expiry"
                type="number"
                min={1}
                value={expiresInDays}
                onChange={(event) => setExpiresInDays(event.target.value)}
                placeholder="never"
              />
            </div>
            <Button onClick={submitToken} disabled={createToken.isPending}>
              <Plus /> Create
            </Button>
          </div>

          {tokenError ? (
            <p role="alert" className="text-sm text-destructive">
              {tokenError}
            </p>
          ) : null}

          {issuedToken ? (
            <div className="space-y-2 rounded-lg border border-primary/30 bg-primary-soft/40 p-3">
              <p className="text-sm font-medium">
                Copy this token now — it will not be shown again.
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <code className="min-w-0 flex-1 break-all rounded-lg bg-muted px-2 py-1 font-mono text-xs">
                  {issuedToken}
                </code>
                <Button variant="outline" size="sm" onClick={() => void copyToken()}>
                  {copied ? <Check /> : <Copy />} {copied ? 'Copied' : 'Copy'}
                </Button>
              </div>
            </div>
          ) : null}

          {tokensQuery.isLoading ? (
            <Skeleton className="h-20 w-full rounded-lg" />
          ) : (tokensQuery.data ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">No tokens have been issued yet.</p>
          ) : (
            <ul className="divide-y divide-border">
              {(tokensQuery.data ?? []).map((token: AgentToken) => (
                <li key={token.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-medium">{token.name}</span>
                      <Badge variant={token.revokedAt ? 'destructive' : 'muted'} size="sm">
                        {token.revokedAt ? 'Revoked' : 'Active'}
                      </Badge>
                      <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs">
                        {token.tokenPrefix}…
                      </code>
                    </div>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {token.scopes.length} scope{token.scopes.length === 1 ? '' : 's'} · expires{' '}
                      {token.expiresAt ? formatDate(token.expiresAt) : 'never'} · last used{' '}
                      {formatDate(token.lastUsedAt)}
                    </p>
                  </div>
                  {!token.revokedAt ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={revokeToken.isPending}
                      onClick={() => {
                        if (
                          window.confirm(`Revoke “${token.name}”? Clients using it stop working.`)
                        ) {
                          revokeToken.mutate(token.id);
                        }
                      }}
                    >
                      <X /> Revoke
                    </Button>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
