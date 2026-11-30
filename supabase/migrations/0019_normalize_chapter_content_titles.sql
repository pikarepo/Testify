-- Normalize chapter content titles that accumulated duplicate file extensions
-- (for example, `CLC_250_MCQ_Question_Bank.pdf.pdf`). The download endpoint
-- also normalizes titles, but cleaning stored rows fixes existing admin/student
-- listings. Replay-safe: each update only touches rows that still match.
do $$
begin
  if to_regclass('public.chapter_contents') is null then
    return;
  end if;

  update public.chapter_contents
     set title = regexp_replace(title, '(\.pdf)+$', '.pdf', 'i')
   where title ~* '(\.pdf){2,}$';

  update public.chapter_contents
     set title = regexp_replace(title, '(\.zip)+$', '.zip', 'i')
   where title ~* '(\.zip){2,}$';
end $$;
