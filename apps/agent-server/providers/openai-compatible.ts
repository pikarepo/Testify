import { buildMessages } from '../worker/prompts';
import type { AiProvider, ProviderContext, ProviderOutput } from './types';

export interface OpenAiCompatibleConfig {
  /** Adapter name reported in result metadata, e.g. `deepseek`. */
  name: string;
  baseUrl: string;
  apiKey: string;
  defaultModel: string;
  timeoutMs?: number;
}

/**
 * Generic adapter for OpenAI-compatible chat-completion endpoints. One class
 * covers OpenAI, DeepSeek, GLM and Gemini's OpenAI-compatible surface; the
 * registry only changes base URL, key and default model.
 */
export class OpenAiCompatibleProvider implements AiProvider {
  readonly name: string;
  private readonly config: OpenAiCompatibleConfig;

  constructor(config: OpenAiCompatibleConfig) {
    this.name = config.name;
    this.config = config;
  }

  async generate(context: ProviderContext): Promise<ProviderOutput> {
    const { job, feedback } = context;
    const model = job.model ?? this.config.defaultModel;
    // Prefer the worker-built prompt (sandboxed); fall back to building it here
    // for callers that invoke the provider directly.
    const messages = context.messages ?? buildMessages(job, feedback);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.config.timeoutMs ?? 180_000);

    try {
      const response = await fetch(`${this.config.baseUrl.replace(/\/$/, '')}/chat/completions`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${this.config.apiKey}`,
        },
        body: JSON.stringify({
          model,
          temperature: 0.4,
          messages: [
            { role: 'system', content: messages.system },
            { role: 'user', content: messages.user },
          ],
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        const detail = await response.text().catch(() => '');
        throw new Error(
          `${this.name} returned ${response.status}: ${detail.slice(0, 300) || response.statusText}`,
        );
      }

      const payload = (await response.json()) as {
        choices?: { message?: { content?: string } }[];
      };
      const content = payload.choices?.[0]?.message?.content ?? '';
      return { text: stripFences(content), provider: this.name, model };
    } finally {
      clearTimeout(timer);
    }
  }
}

function stripFences(text: string): string {
  const trimmed = text.trim();
  const fence = trimmed.match(/^```[a-zA-Z]*\n([\s\S]*?)\n?```$/);
  return (fence?.[1] ?? trimmed).trim();
}
