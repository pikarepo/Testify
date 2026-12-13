'use client';

import {
  type AgentJob,
  type AgentJobStatus,
  type AgentStructure,
  type AgentToken,
  useAgentJobs,
  useAgentTokens,
  useCancelAgentJob,
  useCreateAgentJob,
  useCreateAgentToken,
  useRevokeAgentToken,
  useSubjectTree,
} from 'app-frontend';
import type { Id } from 'app-shared';
import {
  Check,
  Copy,
  KeyRound,
  ListChecks,
  Plus,
  RefreshCw,
  Sparkles,
  Wand2,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input, Label, Textarea } from '@/components/ui/input';
import { StatusPill } from '@/components/workspace/primitives';
import { AccessGate, Empty, Panel, WorkspacePage } from '@/components/workspace/ui';
import { useWorkspaceScope } from './scope';

const ACTIVE_STATUSES: readonly AgentJobStatus[] = [
  'queued',
  'assigned',
  'running',
  'building',
  'verifying',
];

function statusLabel(status: AgentJobStatus): string {
  switch (status) {
    case 'pending_review':
      return 'Awaiting instructor review';
    case 'completed':
      return 'Approved';
    case 'import_failed':
      return 'Import failed';
    case 'queued':
    case 'assigned':
    case 'running':
    case 'building':
    case 'verifying':
      return 'Generating';
    default:
      return status.replace(/_/g, ' ');
  }
}

function statusTone(
  status: AgentJobStatus,
): 'neutral' | 'primary' | 'success' | 'warning' | 'danger' {
  if (status === 'completed') return 'success';
  if (status === 'pending_review') return 'warning';
  if (status === 'failed' || status === 'import_failed' || status === 'expired') return 'danger';
  if (ACTIVE_STATUSES.includes(status)) return 'primary';
  return 'neutral';
}

function formatWhen(value: string | null): string {
  if (!value) return '—';
  return new Date(value).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function AiDraftsPage() {
  const { access, subjects, loadingSubjects, needsClass } = useWorkspaceScope();

  const [subjectId, setSubjectId] = useState('');
  const [chapterId, setChapterId] = useState('');
  // Topic picks are stored with the chapter they belong to, so switching
  // chapters starts from "all topics" without an effect.
  const [selection, setSelection] = useState<{ chapterId: Id; topicIds: Id[] }>({
    chapterId: '',
    topicIds: [],
  });
  const [perTopic, setPerTopic] = useState(3);
  const [instruction, setInstruction] = useState('');
  const [formError, setFormError] = useState('');
  const [queued, setQueued] = useState<string | null>(null);

  const [tokenName, setTokenName] = useState('');
  const [expiresInDays, setExpiresInDays] = useState('90');
  const [issuedToken, setIssuedToken] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [tokenError, setTokenError] = useState('');

  const activeSubjectId = subjectId || subjects[0]?.id || '';
  const treeQuery = useSubjectTree(activeSubjectId || undefined, Boolean(activeSubjectId));
  const chapters = useMemo(() => treeQuery.data?.chapters ?? [], [treeQuery.data]);
  const activeChapter = chapters.find((chapter) => chapter.id === chapterId) ?? chapters[0] ?? null;
  const activeChapterId = activeChapter?.id ?? '';
  const chapterTopics = activeChapter?.topics ?? [];
  const selectedTopicIds =
    selection.chapterId === activeChapterId
      ? selection.topicIds
      : chapterTopics.map((topic) => topic.id);

  // Students can only see their own jobs; the API scopes the query by role.
  const jobsQuery = useAgentJobs({ limit: 20 });
  const tokensQuery = useAgentTokens();

  const createJob = useCreateAgentJob();
  const cancelJob = useCancelAgentJob();
  const createToken = useCreateAgentToken();
  const revokeToken = useRevokeAgentToken();

  const jobs = jobsQuery.data?.data ?? [];
  const totalQuestions = selectedTopicIds.length * perTopic;
  const selectedTopics = chapterTopics.filter((topic) => selectedTopicIds.includes(topic.id));

  function setTopicSelection(topicIds: Id[]) {
    setSelection({ chapterId: activeChapterId, topicIds });
  }

  function toggleTopic(topicId: Id) {
    setTopicSelection(
      selectedTopicIds.includes(topicId)
        ? selectedTopicIds.filter((id) => id !== topicId)
        : [...selectedTopicIds, topicId],
    );
  }

  function submitJob() {
    setFormError('');
    setQueued(null);

    if (!activeSubjectId || !treeQuery.data) {
      setFormError('Choose a subject first.');
      return;
    }
    if (!activeChapter) {
      setFormError('Choose a chapter to generate questions for.');
      return;
    }
    if (selectedTopics.length === 0) {
      setFormError('Select at least one topic.');
      return;
    }
    if (!Number.isInteger(perTopic) || perTopic < 1 || perTopic > 50) {
      setFormError('Questions per topic must be between 1 and 50.');
      return;
    }
    if (instruction.trim().length < 1) {
      setFormError('Say what kind of questions you want.');
      return;
    }

    // Titles must match the catalog exactly; the server rejects invented ones.
    const structure: AgentStructure = {
      subject: treeQuery.data.subject.name,
      chapters: [
        {
          title: activeChapter.title,
          weight: 100,
          topics: selectedTopics.map((topic) => ({
            title: topic.title,
            weight: 100,
            target: perTopic,
          })),
        },
      ],
    };

    createJob.mutate(
      {
        kind: 'questions',
        subject: treeQuery.data.subject.name,
        structure,
        instruction: instruction.trim(),
        maxAttempts: 3,
        idempotencyKey: crypto.randomUUID(),
      },
      {
        onSuccess: (job: AgentJob) => {
          setQueued(job.jobId);
          setInstruction('');
        },
        onError: (error) =>
          setFormError(error instanceof Error ? error.message : 'Could not queue the request.'),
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

  if (access.loading) {
    return (
      <WorkspacePage icon={Sparkles} title="Loading" description="Checking your account…">
        <div className="h-40 animate-pulse rounded-2xl bg-muted" />
      </WorkspacePage>
    );
  }

  if (!access.signedIn) {
    return (
      <AccessGate
        icon={Sparkles}
        title="Sign in for AI drafts"
        description="Draft generation is tied to your account, so you need to sign in before you can queue a request."
        action="signin"
        redirectTo={'/agent' as never}
      />
    );
  }

  if (needsClass) {
    return (
      <AccessGate
        title="Class access required"
        description="Verify your class enrollment code to see the chapters and topics your drafts are built from."
        action="class"
      />
    );
  }

  return (
    <WorkspacePage
      icon={Sparkles}
      title="AI drafts"
      description="Ask the study agent for extra practice on a chapter you are working through."
      meta={
        <>
          <Badge variant="muted" size="sm">
            Private to you
          </Badge>
          <span>Instructor approval required before anything is published</span>
        </>
      }
    >
      <Panel
        title="Request practice questions"
        description="Pick a chapter, choose the topics, and the agent drafts new questions from your own catalog."
      >
        {loadingSubjects ? (
          <div className="h-24 animate-pulse rounded-xl bg-muted" />
        ) : subjects.length === 0 ? (
          <Empty
            icon={Sparkles}
            title="No subjects assigned to your class yet."
            description="Once an instructor adds subjects to your class, you can draft practice from them."
          />
        ) : (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="draft-subject">Subject</Label>
                <select
                  id="draft-subject"
                  value={activeSubjectId}
                  onChange={(event) => {
                    setSubjectId(event.target.value);
                    setChapterId('');
                  }}
                  className="h-10 w-full rounded-xl border border-input bg-surface px-3 text-sm shadow-2xs outline-none focus-visible:border-primary/60 focus-visible:ring-2 focus-visible:ring-ring/20"
                >
                  {subjects.map((subject) => (
                    <option key={subject.id} value={subject.id}>
                      {subject.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="draft-chapter">Chapter</Label>
                <select
                  id="draft-chapter"
                  value={activeChapterId}
                  onChange={(event) => setChapterId(event.target.value)}
                  disabled={treeQuery.isLoading || chapters.length === 0}
                  className="h-10 w-full rounded-xl border border-input bg-surface px-3 text-sm shadow-2xs outline-none focus-visible:border-primary/60 focus-visible:ring-2 focus-visible:ring-ring/20 disabled:opacity-50"
                >
                  {chapters.length === 0 ? (
                    <option value="">No chapters</option>
                  ) : (
                    chapters.map((chapter) => (
                      <option key={chapter.id} value={chapter.id}>
                        {chapter.title}
                      </option>
                    ))
                  )}
                </select>
              </div>
            </div>

            {treeQuery.isError ? (
              <p role="alert" className="text-sm text-destructive">
                Could not load the chapters for this subject.
              </p>
            ) : activeChapter && activeChapter.topics.length > 0 ? (
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-medium">Topics</p>
                  <div className="flex gap-1.5">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() =>
                        setTopicSelection(activeChapter.topics.map((topic) => topic.id))
                      }
                    >
                      Select all
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => setTopicSelection([])}>
                      Clear
                    </Button>
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {activeChapter.topics.map((topic) => {
                    const active = selectedTopicIds.includes(topic.id);
                    return (
                      <button
                        key={topic.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => toggleTopic(topic.id)}
                        className={
                          active
                            ? 'inline-flex min-h-8 max-w-full items-center gap-1.5 rounded-xl border border-primary/30 bg-primary-soft px-2.5 py-1 text-fluid-2xs font-medium text-primary'
                            : 'inline-flex min-h-8 max-w-full items-center gap-1.5 rounded-xl border border-border/60 bg-surface px-2.5 py-1 text-fluid-2xs font-medium text-muted-foreground hover:border-primary/30 hover:text-foreground'
                        }
                      >
                        {active ? (
                          <Check className="size-3 shrink-0" aria-hidden />
                        ) : (
                          <Plus className="size-3 shrink-0" aria-hidden />
                        )}
                        <span dir="auto" className="max-w-56 truncate">
                          {topic.title}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : activeChapter ? (
              <p className="text-sm text-muted-foreground">
                This chapter has no topics yet, so there is nothing to draft from.
              </p>
            ) : null}

            <div className="grid gap-3 sm:grid-cols-[10rem_1fr] sm:items-end">
              <div className="space-y-2">
                <Label htmlFor="draft-per-topic">Questions per topic</Label>
                <Input
                  id="draft-per-topic"
                  type="number"
                  min={1}
                  max={50}
                  value={perTopic}
                  onChange={(event) => setPerTopic(Number(event.target.value))}
                />
              </div>
              <p className="text-sm text-muted-foreground">
                {selectedTopicIds.length} topic{selectedTopicIds.length === 1 ? '' : 's'} ·{' '}
                {Number.isFinite(totalQuestions) ? totalQuestions : 0} question
                {totalQuestions === 1 ? '' : 's'} requested
              </p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="draft-instruction">What should the questions cover?</Label>
              <Textarea
                id="draft-instruction"
                value={instruction}
                onChange={(event) => setInstruction(event.target.value)}
                placeholder="e.g. numerical problems on this chapter, mixed difficulty, explain each step"
                className="min-h-24"
              />
            </div>

            {formError ? (
              <p role="alert" className="text-sm text-destructive">
                {formError}
              </p>
            ) : null}
            {queued ? (
              <p className="text-sm text-muted-foreground">
                Request queued. Track it below — it stays private until an instructor approves it.
              </p>
            ) : null}

            <Button
              onClick={submitJob}
              disabled={
                createJob.isPending ||
                !activeChapter ||
                selectedTopics.length === 0 ||
                instruction.trim().length === 0
              }
            >
              <Wand2 /> {createJob.isPending ? 'Queueing…' : 'Queue request'}
            </Button>
          </div>
        )}
      </Panel>

      <Panel
        title="My requests"
        description="New questions never go into the class catalog until an instructor reviews and approves them."
        count={jobs.length}
        flush
        actions={
          <Button
            variant="ghost"
            size="sm"
            onClick={() => void jobsQuery.refetch()}
            disabled={jobsQuery.isFetching}
          >
            <RefreshCw /> Refresh
          </Button>
        }
      >
        {jobsQuery.isLoading ? (
          <div className="card-body space-y-2">
            {[0, 1].map((key) => (
              <div key={key} className="h-16 animate-pulse rounded-xl bg-muted" />
            ))}
          </div>
        ) : jobs.length === 0 ? (
          <div className="card-body">
            <Empty
              icon={ListChecks}
              title="No requests yet."
              description="Queue your first draft above; it will appear here as it is generated and reviewed."
            />
          </div>
        ) : (
          <ul className="divide-y divide-border">
            {jobs.map((job) => (
              <li key={job.jobId} className="list-row space-y-2">
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                  <StatusPill tone={statusTone(job.status)}>{statusLabel(job.status)}</StatusPill>
                  <span dir="auto" className="min-w-0 flex-1 truncate text-sm font-medium">
                    {job.subject}
                  </span>
                  {job.questionCount !== null ? (
                    <span className="text-fluid-2xs text-muted-foreground tabular-nums">
                      {job.questionCount} question{job.questionCount === 1 ? '' : 's'}
                    </span>
                  ) : null}
                </div>
                <p className="t-meta line-clamp-2 text-muted-foreground">{job.instruction}</p>
                {job.verificationIssues.length > 0 ? (
                  <p className="t-meta text-destructive">
                    {job.verificationIssues.slice(0, 2).join(' · ')}
                  </p>
                ) : null}
                {job.errorMessage && job.status !== 'completed' ? (
                  <p className="t-meta text-muted-foreground">{job.errorMessage}</p>
                ) : null}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="t-meta text-muted-foreground">
                    Requested {formatWhen(job.createdAt)} · attempt {job.attempts}/{job.maxAttempts}
                  </p>
                  {!['completed', 'failed', 'cancelled', 'rejected', 'expired'].includes(
                    job.status,
                  ) ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={cancelJob.isPending}
                      onClick={() => {
                        if (window.confirm('Cancel this request?')) cancelJob.mutate(job.jobId);
                      }}
                    >
                      <X /> Cancel
                    </Button>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel
        title="Script access"
        description="Tokens let your own scripts call the draft API as you. Only a hash is stored; the plaintext is shown once."
        flush
        actions={
          <Badge variant="muted" size="sm">
            <KeyRound className="size-3" aria-hidden /> {(tokensQuery.data ?? []).length}
          </Badge>
        }
      >
        <div className="card-body space-y-4">
          <div className="grid gap-3 sm:grid-cols-[2fr_1fr_auto] sm:items-end">
            <div className="space-y-2">
              <Label htmlFor="user-token-name">Token name</Label>
              <Input
                id="user-token-name"
                value={tokenName}
                onChange={(event) => setTokenName(event.target.value)}
                placeholder="e.g. my revision script"
                maxLength={80}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="user-token-expiry">Expires in (days)</Label>
              <Input
                id="user-token-expiry"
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
            <div className="space-y-2 rounded-xl border border-primary/30 bg-primary-soft/40 p-3">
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
            <div className="h-16 animate-pulse rounded-xl bg-muted" />
          ) : (tokensQuery.data ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">You have no tokens yet.</p>
          ) : (
            <ul className="divide-y divide-border">
              {(tokensQuery.data ?? []).map((token: AgentToken) => (
                <li key={token.id} className="flex flex-wrap items-center gap-2 py-2.5">
                  <span className="min-w-0 flex-1 truncate text-sm font-medium">{token.name}</span>
                  <Badge variant={token.revokedAt ? 'destructive' : 'muted'} size="sm">
                    {token.revokedAt ? 'Revoked' : 'Active'}
                  </Badge>
                  <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs">
                    {token.tokenPrefix}…
                  </code>
                  <span className="t-meta text-muted-foreground">
                    expires {token.expiresAt ? formatWhen(token.expiresAt) : 'never'}
                  </span>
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
        </div>
      </Panel>

      <p className="t-meta flex items-center gap-1.5 text-muted-foreground">
        <Sparkles className="size-3.5 shrink-0" aria-hidden />
        Drafts are generated by the study agent and verified again on the server before they are
        saved. Nothing is added to the shared question bank without instructor approval.
      </p>
    </WorkspacePage>
  );
}
