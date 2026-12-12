import type { Context } from 'hono';
import { z } from 'zod';
import { BaseController } from '../../../core/controller/base.controller';
import { BadRequestError } from '../../../errors/app-error';
import type { SubmissionAppService } from '../application/submission.app.service';

const IdSchema = z.uuid();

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

export class SubmissionController extends BaseController<SubmissionAppService> {
  mine = async (c: Context) => {
    this.noCache(c);
    return this.ok(
      c,
      await this.service.getMine(this.param(c, 'assignmentId', IdSchema), c.get('profile')),
    );
  };

  addPage = async (c: Context) => {
    const assignmentId = this.param(c, 'assignmentId', IdSchema);
    const form = await c.req.parseBody();
    const file = form['file'];
    if (!(file instanceof File)) {
      throw new BadRequestError('Choose an image of your paper.');
    }
    const password = typeof form['password'] === 'string' ? form['password'] : undefined;
    return this.created(
      c,
      await this.service.addPage(assignmentId, c.get('profile'), file, password),
    );
  };

  deletePage = async (c: Context) => {
    await this.service.deletePage(
      this.param(c, 'assignmentId', IdSchema),
      this.param(c, 'pageId', IdSchema),
      c.get('profile'),
    );
    return this.noContent(c);
  };

  submit = async (c: Context) => {
    const { password } = SubmitPaperSchema.parse(await c.req.json().catch(() => ({})));
    return this.ok(
      c,
      await this.service.submit(
        this.param(c, 'assignmentId', IdSchema),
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
      await this.service.listForAssignment(this.param(c, 'assignmentId', IdSchema)),
    );
  };

  getForAdmin = async (c: Context) => {
    this.noCache(c);
    return this.ok(c, await this.service.getForAdmin(this.param(c, 'submissionId', IdSchema)));
  };

  saveAnnotations = async (c: Context) => {
    const annotations = AnnotationsSchema.parse(await c.req.json());
    return this.ok(
      c,
      await this.service.saveAnnotations(
        this.param(c, 'pageId', IdSchema),
        annotations,
        c.get('userId'),
      ),
    );
  };
}
