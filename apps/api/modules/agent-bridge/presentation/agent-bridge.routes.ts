import { Hono } from 'hono';
import type { AppEnv } from '../../../core/http/app-env';
import { adminMiddleware } from '../../../middleware/admin';
import { agentAuthMiddleware, requireAgentScope } from '../../../middleware/agent-auth';
import type { AgentBridgeController } from './agent-bridge.controller';

/**
 * All agent-layer routes authenticate with either a Better Auth session or a
 * per-user token, then apply scope and role checks. Students only ever see and
 * cancel their own jobs — enforced again in the service/repository queries.
 */
export function createAgentBridgeRoutes(controller: AgentBridgeController) {
  const routes = new Hono<AppEnv>();

  routes.use('*', agentAuthMiddleware);

  // Tokens: anyone may mint their own (students get student scopes only);
  // admins may mint/revoke for other users.
  routes.post('/tokens', controller.createToken);
  routes.get('/tokens', controller.listTokens);
  routes.post('/tokens/:id/revoke', controller.revokeToken);
  routes.post('/tokens/:id/rotate', controller.rotateToken);

  // Jobs
  routes.post('/generate', requireAgentScope('agent:jobs:create'), controller.createJob);
  routes.get('/generate', controller.listJobs);
  routes.get('/generate/:jobId', controller.getJob);
  routes.post(
    '/generate/:jobId/cancel',
    requireAgentScope('agent:jobs:cancel:own'),
    controller.cancelJob,
  );

  // Review queue (admin only)
  routes.post('/generate/:jobId/approve', adminMiddleware, controller.approveJob);
  routes.post('/generate/:jobId/reject', adminMiddleware, controller.rejectJob);

  // Ops (admin only): never leak infrastructure state to students.
  routes.get('/status', adminMiddleware, controller.status);
  routes.get('/policies', adminMiddleware, controller.getPolicy);
  routes.patch('/policies', adminMiddleware, controller.updatePolicy);

  return routes;
}
