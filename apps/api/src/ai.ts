import { createAnthropic } from '@ai-sdk/anthropic';
import { Logger } from '@nestjs/common';
import { AiModule } from '@nestjs/ai';

// Claude, for "Fill from text" (workspaces/drafts.service.ts). It is off until
// ANTHROPIC_API_KEY is set; nothing is sent or spent before that.
export const aiKey = () => process.env.ANTHROPIC_API_KEY?.trim() ?? '';

const logger = new Logger('AiUsage');

export const ai = AiModule.forRootAsync({
  isGlobal: true,
  useFactory: () => ({
    models: {
      default: {
        // The module needs a model at startup. Without a key it is never called.
        model: createAnthropic({ apiKey: aiKey() || 'not-set' })(
          'claude-opus-5-6',
        ),
        // List prices in US dollars per million tokens, for the usage log only.
        // The provider's bill is what counts.
        pricing: { input: 4, output: 20 },
      },
    },
    defaults: {
      timeout: '25s',
      retry: { attempts: 2 },
      maxOutputTokens: 8000,
      providerOptions: { anthropic: { effort: 'low', fallbacks: 'default' } },
    },
    // Tokens and estimated cost only: never what people pasted.
    onUsage: ({ label, usage, cost }) =>
      logger.log(
        `${label ?? 'call'}: ${usage.inputTokens} in, ${usage.outputTokens} out, about $${(cost ?? 0).toFixed(4)}`,
      ),
  }),
});
