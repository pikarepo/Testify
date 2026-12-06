import { adminEmail, createUser, dbExec, dbQuery, signIn } from './integration';

/**
 * The local `testify_dev` schema is migration-only. These helpers create the
 * smallest catalog that the API and the security suite need, once.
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
  const existing = await dbQuery<{ id: string }>('select id from public.classes limit 1');
  if (existing.length > 0) return;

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

  const chapterId = await dbQuery<{ id: string }>(
    `insert into public.chapters (subject_id, title, description, position)
     values ($1::uuid, 'Mechanics', 'Mechanics', 0)
     returning id::text`,
    [subjectId],
  ).then((rows) => rows[0]!.id);

  const topicId = await dbQuery<{ id: string }>(
    `insert into public.topics (chapter_id, title, description, position)
     values ($1::uuid, 'Kinematics', 'Kinematics', 0)
     returning id::text`,
    [chapterId],
  ).then((rows) => rows[0]!.id);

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
        JSON.stringify(['Distance travelled', 'Change in position', 'Speed x time', 'Acceleration']),
        index,
      ],
    );
  }
}
