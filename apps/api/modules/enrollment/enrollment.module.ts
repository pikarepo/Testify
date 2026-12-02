import {
  EnrollmentAppService,
  type EnrollStudentInput,
} from './application/enrollment.app.service';
import { EnrollmentRepository } from './infrastructure/enrollment.repository';
import { EnrollmentController } from './presentation/enrollment.controller';

export function createEnrollmentModule(
  deps: { enrollStudent?: (input: EnrollStudentInput) => Promise<void> } = {},
) {
  const repository = new EnrollmentRepository();
  const appService = new EnrollmentAppService(repository, deps.enrollStudent);
  const controller = new EnrollmentController(appService);
  return { controller, appService, repository };
}
