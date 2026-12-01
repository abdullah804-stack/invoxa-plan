import type { ApiConfig } from '../config.js';
import type { AiModel } from './ai.js';

/**
 * The configured text providers in preference order, so one free tier running
 * out costs a retry instead of an error. Receipts and sound need Gemini, but
 * anything that is words only can use any of the three.
 */
export function textModels(config: ApiConfig): AiModel[] {
  const configured: AiModel[] = [];
  if (config.geminiApiKey) {
    configured.push({ provider: 'gemini', apiKey: config.geminiApiKey, model: config.geminiModel });
  }
  if (config.groqApiKey) {
    configured.push({ provider: 'groq', apiKey: config.groqApiKey, model: config.groqModel });
  }
  if (config.deepseekApiKey) {
    configured.push({
      provider: 'deepseek',
      apiKey: config.deepseekApiKey,
      model: config.deepseekModel,
    });
  }
  return [
    ...configured.filter((model) => model.provider === config.aiProvider),
    ...configured.filter((model) => model.provider !== config.aiProvider),
  ];
}
