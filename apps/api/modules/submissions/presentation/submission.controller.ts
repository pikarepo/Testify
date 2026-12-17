import { idSchema } from 'app-shared';
import type { Context } from 'hono';
import { z } from 'zod';
import { BaseController } from '../../../core/controller/base.controller';
import { BadRequestError } from '../../../errors/app-error';
import type { SubmissionAppService } from '../application/submission.app.service';

const StrokeSchema = z.object({
  color: z
    .string()
    .trim()
    .regex(/^#[0-9a-fA-F]{6}$/, 'Use a #rrggbb colour'),
  width: z.number().min(1).max(20),
  points: z
    .array(z.object({ x: z.number().min(0).max(1), y: z.number().min(0).max(1) }))
    .min(1)
    .max(2000),
});

const AnnotationsSchema = z.object({
  strokes: z.array(StrokeSchema).max(300),
});

const SubmitPaperSchema = z.object({
  password: z.string().max(200).optional(),
});

async function readPassword(c: Context): Promise<string | undefined> {
  const { password } = SubmitPaperSchema.parse(await c.req.json().catch(() => ({})));
  return password;
}

export class SubmissionController extends BaseController<SubmissionAppService> {
  mine = async (c: Context) => {
    this.noCache(c);
    return this.ok(
      c,
      await this.service.getMine(this.param(c, 'assignmentId', idSchema), c.get('profile')),
    );
  };

  addPage = async (c: Context) => {
    const assignmentId = this.param(c, 'assignmentId', idSchema);
    const form = await c.req.parseBody();
    const file = form.file;
    if (!(file instanceof File)) {
      throw new BadRequestError('Choose an image of your paper.');
    }
    const password = typeof form.password === 'string' ? form.password : undefined;
    return this.created(
      c,
      await this.service.addPage(assignmentId, c.get('profile'), file, password),
    );
  };

  deletePage = async (c: Context) => {
    const password = await readPassword(c);
    await this.service.deletePage(
      this.param(c, 'assignmentId', idSchema),
      this.param(c, 'pageId', idSchema),
      c.get('profile'),
      password,
    );
    return this.noContent(c);
  };

  uploadFile = async (c: Context) => {
    const assignmentId = this.param(c, 'assignmentId', idSchema);
    const form = await c.req.parseBody();
    const file = form.file;
    if (!(file instanceof File)) {
      throw new BadRequestError('Choose a safe file to submit.');
    }
    const password = typeof form.password === 'string' ? form.password : undefined;
    return this.created(
      c,
      await this.service.uploadFile(assignmentId, c.get('profile'), file, password),
    );
  };

  deleteFile = async (c: Context) => {
    const password = await readPassword(c);
    return this.ok(
      c,
      await this.service.deleteFile(
        this.param(c, 'assignmentId', idSchema),
        c.get('profile'),
        password,
      ),
    );
  };

  submit = async (c: Context) => {
    const password = await readPassword(c);
    return this.ok(
      c,
      await this.service.submit(
        this.param(c, 'assignmentId', idSchema),
        c.get('profile'),
        password,
      ),
    );
  };

  submitPaper = async (c: Context) => {
    const password = await readPassword(c);
    return this.ok(
      c,
      await this.service.submitPaper(
        this.param(c, 'assignmentId', idSchema),
        c.get('profile'),
        password,
      ),
    );
  };

  // ── Admin ─────────────────────────────────────────────────────────────────

  listForAssignment = async (c: Context) => {
    this.noCache(c);
    return this.ok(
      c,
      await this.service.listForAssignment(this.param(c, 'assignmentId', idSchema)),
    );
  };

  getForAdmin = async (c: Context) => {
    this.noCache(c);
    return this.ok(c, await this.service.getForAdmin(this.param(c, 'submissionId', idSchema)));
  };

  deleteForAdmin = async (c: Context) => {
    await this.service.deleteSubmission(this.param(c, 'submissionId', idSchema));
    return this.noContent(c);
  };

  saveAnnotations = async (c: Context) => {
    const annotations = AnnotationsSchema.parse(await c.req.json());
    return this.ok(
      c,
      await this.service.saveAnnotations(
        this.param(c, 'pageId', idSchema),
        annotations,
        c.get('userId'),
      ),
    );
  };
}
