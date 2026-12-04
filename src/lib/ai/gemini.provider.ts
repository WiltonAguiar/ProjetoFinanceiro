// ============================================================================
// PROVEDOR CONCRETO DE IA: GOOGLE GEMINI (@google/genai)
// - Prioriza modelos rápidos e estáveis (`gemini-3.1-flash-lite` ~1.1s)
// - Aplica AbortController individual por tentativa para NUNCA travar em 503!
// ============================================================================

import { GoogleGenAI } from '@google/genai';
import {
  ADVISOR_RESPONSE_SCHEMA,
  COMMAND_RESPONSE_SCHEMA,
  buildAdvisorUserPrompt,
  buildCommandSystemInstruction,
} from './prompts';
import type {
  AIAdvisorCompactSummary,
  AIAdvisorStructuredOutput,
  AICommandContext,
  AICommandStructuredOutput,
  AIProvider,
} from './types';

// Modelos que frequentemente sofrem fila/503 e não devem bloquear a 1ª tentativa
const OVERLOADED_OR_LEGACY_MODELS = new Set([
  'gemini-3.8-flash',
  'gemini-3.7-flash',
  'gemini-3.6-flash',
  'gemini-3.5-flash',
  'gemini-2.5-flash',
  'gemini-2.0-flash',
  'gemini-flash-latest',
]);

function getGeminiConfig() {
  const apiKey = process.env.GEMINI_API_KEY?.trim() ?? '';
  const model = process.env.GEMINI_MODEL?.trim() || 'gemini-3.1-flash-lite';
  return { apiKey, model };
}

function getCandidateModels(configuredModel: string): string[] {
  const fastReliableChain = [
    'gemini-3.1-flash-lite',
    'gemini-flash-lite-latest',
    'gemini-4-hydrogen',
    'gemini-3.5-flash-lite',
  ];

  const ordered = OVERLOADED_OR_LEGACY_MODELS.has(configuredModel)
    ? [...fastReliableChain, configuredModel]
    : [configuredModel, ...fastReliableChain];

  return Array.from(new Set(ordered.filter(Boolean)));
}

function isRetryableOrTimeoutError(err: unknown): boolean {
  const name = err instanceof Error ? err.name : '';
  const msg = err instanceof Error ? err.message : String(err);
  if (name === 'AbortError') return true;
  return (
    msg.includes('aborted') ||
    msg.includes('AbortError') ||
    msg.includes('"code":404') ||
    msg.includes('"code":429') ||
    msg.includes('"code":500') ||
    msg.includes('"code":502') ||
    msg.includes('"code":503') ||
    msg.includes('"code":504') ||
    msg.includes('NOT_FOUND') ||
    msg.includes('UNAVAILABLE') ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('DEADLINE_EXCEEDED') ||
    msg.includes('high demand') ||
    msg.includes('fetch failed')
  );
}

export function isGeminiConfigured(): boolean {
  const { apiKey } = getGeminiConfig();
  return Boolean(apiKey && apiKey !== 'sua-chave-gemini-aqui');
}

export class GeminiAIProvider implements AIProvider {
  private async generateWithFallback(
    ai: GoogleGenAI,
    configuredModel: string,
    payload: Omit<Parameters<GoogleGenAI['models']['generateContent']>[0], 'model'>,
    perAttemptTimeoutMs = 7000
  ) {
    const candidates = getCandidateModels(configuredModel);
    let lastError: unknown;

    for (const candidate of candidates) {
      const ac = new AbortController();
      const timer = setTimeout(() => ac.abort(), perAttemptTimeoutMs);
      try {
        const res = await ai.models.generateContent({
          ...payload,
          model: candidate,
          config: {
            ...(payload.config ?? {}),
            abortSignal: ac.signal,
          },
        });
        clearTimeout(timer);
        return res;
      } catch (err) {
        clearTimeout(timer);
        lastError = err;
        if (!isRetryableOrTimeoutError(err)) {
          throw err;
        }
      }
    }

    const rawMsg = lastError instanceof Error ? lastError.message : '';
    if (rawMsg.includes('high demand') || rawMsg.includes('503') || rawMsg.includes('aborted')) {
      throw new Error(
        'Os servidores de IA do Google estão com alta demanda neste instante. Tente novamente em alguns segundos ou use o modo Manual Rápido.'
      );
    }

    throw lastError instanceof Error
      ? lastError
      : new Error('Nenhum modelo Gemini disponível no momento.');
  }

  async interpretCommand(params: {
    text?: string;
    audioBase64?: string;
    audioMimeType?: string;
    context: AICommandContext;
  }): Promise<AICommandStructuredOutput> {
    const { apiKey, model } = getGeminiConfig();
    if (!apiKey || apiKey === 'sua-chave-gemini-aqui') {
      throw new Error(
        'GEMINI_API_KEY não configurada no ambiente. Adicione sua chave do Google AI Studio para usar voz/IA.'
      );
    }

    const ai = new GoogleGenAI({ apiKey });
    const systemInstruction = buildCommandSystemInstruction(params.context);

    const parts: Array<
      | { text: string }
      | { inlineData: { mimeType: string; data: string } }
    > = [];

    const isAudio = Boolean(params.audioBase64 && params.audioMimeType);

    if (params.audioBase64 && params.audioMimeType) {
      parts.push({
        inlineData: {
          mimeType: params.audioMimeType,
          data: params.audioBase64,
        },
      });
      parts.push({
        text: 'Transcreva fielmente este áudio em `transcript` e extraia a intenção financeira estruturada conforme as instruções.',
      });
    } else if (params.text) {
      parts.push({
        text: params.text,
      });
    } else {
      throw new Error('Envie um comando em texto ou gravação de áudio.');
    }

    const response = await this.generateWithFallback(
      ai,
      model,
      {
        contents: [{ role: 'user', parts }],
        config: {
          systemInstruction,
          responseMimeType: 'application/json',
          responseSchema: COMMAND_RESPONSE_SCHEMA,
          temperature: 0.1,
        },
      },
      isAudio ? 13000 : 7000
    );

    const rawJson = response.text;
    if (!rawJson) {
      throw new Error('O Gemini retornou uma resposta vazia.');
    }

    return JSON.parse(rawJson) as AICommandStructuredOutput;
  }

  async generateAdvisorInsights(
    summary: AIAdvisorCompactSummary
  ): Promise<AIAdvisorStructuredOutput> {
    const { apiKey, model } = getGeminiConfig();
    if (!apiKey || apiKey === 'sua-chave-gemini-aqui') {
      throw new Error(
        'GEMINI_API_KEY não configurada para gerar conselhos personalizados.'
      );
    }

    const ai = new GoogleGenAI({ apiKey });
    const response = await this.generateWithFallback(
      ai,
      model,
      {
        contents: buildAdvisorUserPrompt(summary),
        config: {
          systemInstruction:
            'Você é um consultor financeiro acolhedor, gentil e objetivo especializado em finanças de jovens casais no Brasil. Responda sempre em JSON válido.',
          responseMimeType: 'application/json',
          responseSchema: ADVISOR_RESPONSE_SCHEMA,
          temperature: 0.4,
        },
      },
      8500
    );

    const rawJson = response.text;
    if (!rawJson) {
      throw new Error('Não foi possível gerar dicas no momento.');
    }

    return JSON.parse(rawJson) as AIAdvisorStructuredOutput;
  }
}

export const aiProvider: AIProvider = new GeminiAIProvider();
