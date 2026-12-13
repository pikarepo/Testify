import { FakeProvider } from './fake';
import { OpenAiCompatibleProvider } from './openai-compatible';
import type { AiProvider, ProviderRegistry } from './types';

export { FakeProvider } from './fake';
export { OpenAiCompatibleProvider } from './openai-compatible';
export type { AiProvider, ProviderContext, ProviderOutput, ProviderRegistry } from './types';

interface ProviderEnv {
  [key: string]: string | undefined;
}

/**
 * Provider keys live only in the agent-server process. Workers receive text
 * over the supervisor IPC/socket and never a key, so a compromised worker
 * cannot exfiltrate provider credentials.
 */
export function createProviderRegistry(env: ProviderEnv = process.env): ProviderRegistry {
  const providers = new Map<string, AiProvider>();
  providers.set('fake', new FakeProvider());

  const add = (
    name: string,
    baseUrl: string | undefined,
    apiKey: string | undefined,
    defaultModel: string,
  ) => {
    if (!baseUrl || !apiKey) return;
    providers.set(name, new OpenAiCompatibleProvider({ name, baseUrl, apiKey, defaultModel }));
  };

  add(
    'openai',
    env.OPENAI_BASE_URL ?? 'https://api.openai.com/v1',
    env.OPENAI_API_KEY,
    env.OPENAI_MODEL ?? 'gpt-4o-mini',
  );
  add(
    'deepseek',
    env.DEEPSEEK_BASE_URL ?? 'https://api.deepseek.com/v1',
    env.DEEPSEEK_API_KEY,
    env.DEEPSEEK_MODEL ?? 'deepseek-chat',
  );
  add(
    'glm',
    env.GLM_BASE_URL ?? 'https://open.bigmodel.cn/api/paas/v4',
    env.GLM_API_KEY,
    env.GLM_MODEL ?? 'glm-4-plus',
  );
  add(
    'gemini',
    env.GEMINI_BASE_URL ?? 'https://generativelanguage.googleapis.com/v1beta/openai',
    env.GEMINI_API_KEY,
    env.GEMINI_MODEL ?? 'gemini-2.0-flash',
  );
  add('llm', env.AGENT_LLM_BASE_URL, env.AGENT_LLM_API_KEY, env.AGENT_LLM_MODEL ?? 'gpt-4o-mini');

  return {
    resolve(name: string | undefined): AiProvider {
      const key = (name ?? 'fake').trim().toLowerCase();
      const provider = providers.get(key);
      if (!provider) {
        throw new Error(
          `Unknown or unconfigured provider "${key}". Configured: ${[...providers.keys()].join(', ')}.`,
        );
      }
      return provider;
    },
    list: () => [...providers.keys()],
  };
}
