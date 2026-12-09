import { adminEmail, createUser, dbExec, dbQuery, signIn } from './integration';

/**
 * The local `testify_dev` schema is migration-only. These helpers create the
 * smallest catalog that the API and the security suite need, idempotently.
 */
export async function ensureAdminSession(): Promise<string> {
  try {
    return await signIn(adminEmail);
  } catch {
    await createUser({ email: adminEmail, role: 'admin', fullName: 'Test Admin' });
    return signIn(adminEmail);
  }
}

export async function seedCatalog(): Promise<void> {
  const semesterId = await dbQuery<{ id: string }>(
    `insert into public.semesters (code, name, is_active)
     values ('dev-2026', 'Dev Semester', true)
     on conflict (code) do update set name = excluded.name
     returning id::text`,
  ).then((rows) => rows[0]!.id);

  const classId = await dbQuery<{ id: string }>(
    `insert into public.classes (code, name, semester_id, is_active)
     values ('bscs-1a', 'BSCS 1A', $1::uuid, true)
     on conflict (code) do update set name = excluded.name
     returning id::text`,
    [semesterId],
  ).then((rows) => rows[0]!.id);

  const subjectId = await dbQuery<{ id: string }>(
    `insert into public.subjects (slug, name, description, is_active)
     values ('physics', 'Physics', 'Physics', true)
     on conflict (slug) do update set name = excluded.name
     returning id::text`,
  ).then((rows) => rows[0]!.id);

  await dbExec(
    `insert into public.class_subjects (class_id, subject_id)
     values ($1::uuid, $2::uuid) on conflict do nothing`,
    [classId, subjectId],
  );

  // Self-started practice/attempts resolve scope against the active midterm.
  const midtermId = await dbQuery<{ id: string }>(
    `insert into public.midterms (semester_id, code, name, position, is_active)
     values ($1::uuid, 'dev-midterm', 'Dev Midterm', 0, true)
     on conflict (semester_id, code) do update set is_active = true
     returning id::text`,
    [semesterId],
  ).then((rows) => rows[0]!.id);
  await dbExec(
    `insert into public.midterm_subjects (midterm_id, subject_id)
     values ($1::uuid, $2::uuid) on conflict do nothing`,
    [midtermId, subjectId],
  );

  const existingChapter = await dbQuery<{ id: string }>(
    `select id::text from public.chapters where subject_id = $1::uuid and title = 'Mechanics' limit 1`,
    [subjectId],
  );
  const chapterId =
    existingChapter[0]?.id ??
    (await dbQuery<{ id: string }>(
      `insert into public.chapters (subject_id, title, description, position)
       values ($1::uuid, 'Mechanics', 'Mechanics', 0)
       returning id::text`,
      [subjectId],
    ).then((rows) => rows[0]!.id));

  await dbExec('update public.chapters set weight_percent = 100 where id = $1::uuid', [chapterId]);

  const existingTopic = await dbQuery<{ id: string }>(
    `select id::text from public.topics where chapter_id = $1::uuid and title = 'Kinematics' limit 1`,
    [chapterId],
  );
  const topicId =
    existingTopic[0]?.id ??
    (await dbQuery<{ id: string }>(
      `insert into public.topics (chapter_id, title, description, position)
       values ($1::uuid, 'Kinematics', 'Kinematics', 0)
       returning id::text`,
      [chapterId],
    ).then((rows) => rows[0]!.id));

  await dbExec('update public.topics set weight_percent = 100 where id = $1::uuid', [topicId]);

  const [{ count }] = await dbQuery<{ count: string }>(
    'select count(*)::text from public.questions where chapter_id = $1::uuid',
    [chapterId],
  );
  if (Number(count) > 0) return;

  for (let index = 0; index < 12; index += 1) {
    await dbExec(
      `insert into public.questions
         (subject_id, chapter_id, topic_id, prompt, concept, difficulty, type,
          options, correct_option, position, question_kind)
       values ($1::uuid, $2::uuid, $3::uuid, $4, 'kinematics', 'easy', 'conceptual',
               $5::jsonb, 0, $6, 'mcq')`,
      [
        subjectId,
        chapterId,
        topicId,
        `Dev question ${index + 1}: what is displacement?`,
        JSON.stringify([
          'Distance travelled',
          'Change in position',
          'Speed x time',
          'Acceleration',
        ]),
        index,
      ],
    );
  }
}
