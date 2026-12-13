import { env, isAgentBridgeConfigured } from '../../lib/env';
import type { CatalogPort } from './application/agent-bridge.app.service';
import { AgentBridgeAppService } from './application/agent-bridge.app.service';
import { AgentTokenService } from './application/token.service';
import { type AgentTransport, AgentWsClient } from './infrastructure/agent-ws.client';
import { AuditRepository } from './infrastructure/audit.repository';
import { GenerationJobRepository } from './infrastructure/generation-job.repository';
import { AgentPolicyRepository } from './infrastructure/policy.repository';
import { UserTokenRepository } from './infrastructure/user-token.repository';
import { AgentBridgeController } from './presentation/agent-bridge.controller';

export function createAgentBridgeModule(input: {
  catalog: CatalogPort;
  /** Tests inject a fake transport; production uses the WebSocket client. */
  transport?: AgentTransport;
}) {
  const jobs = new GenerationJobRepository();
  const tokens = new UserTokenRepository();
  const audit = new AuditRepository();
  const policy = new AgentPolicyRepository();
  const configured = isAgentBridgeConfigured();

  // The transport needs the service for its callbacks, and the service needs
  // the transport. Callbacks only fire after construction, so the late binding
  // is safe and keeps the dependency direction one-way.
  let appService: AgentBridgeAppService;

  const transport: AgentTransport =
    input.transport ??
    new AgentWsClient({
      url: env.agentServerUrl,
      token: env.agentBridgeToken,
      maxPayloadChars: env.agentMaxPayloadChars,
      onResult: (meta, text) => appService.handleAgentResult(meta, text),
      onFailure: (jobId, message) => appService.handleAgentFailure(jobId, message),
    });

  appService = new AgentBridgeAppService({
    jobs,
    tokens,
    audit,
    policy,
    catalog: input.catalog,
    transport,
    maxPayloadChars: env.agentMaxPayloadChars,
  });

  const tokenService = new AgentTokenService({ tokens, audit });
  const controller = new AgentBridgeController(appService, tokenService);

  return {
    controller,
    appService,
    tokenService,
    repository: { jobs, tokens, audit, policy },
    transport,
    configured,
    /** Non-blocking: a missing/unreachable agent never stops the Main Server. */
    start() {
      if (!configured) {
        console.warn(
          '[agent-bridge] AGENT_SERVER_URL / AGENT_BRIDGE_TOKEN are not set; the agent layer will serve routes with connected: false.',
        );
        return;
      }
      transport.start();
    },
    stop() {
      transport.stop();
    },
  };
}

export type AgentBridgeModule = ReturnType<typeof createAgentBridgeModule>;
