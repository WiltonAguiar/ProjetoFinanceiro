// ============================================================================
// PROVEDOR CONCRETO DE IA: GOOGLE GEMINI (@google/genai)
// Inclui fallback automático entre modelos Flash caso algum retorne 404/503.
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

function getGeminiConfig() {
  const apiKey = process.env.GEMINI_API_KEY?.trim() ?? '';
  const model = process.env.GEMINI_MODEL?.trim() || 'gemini-3.5-flash';
  return { apiKey, model };
}

function getCandidateModels(primaryModel: string): string[] {
  const ordered = [
    primaryModel,
    'gemini-3.8-flash',
    'gemini-3.5-flash',
    'gemini-flash-latest',
  ];
  return Array.from(new Set(ordered.filter(Boolean)));
}

function isRetryableModelError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes('"code":404') ||
    msg.includes('"code":503') ||
    msg.includes('NOT_FOUND') ||
    msg.includes('UNAVAILABLE') ||
    msg.includes('high demand')
  );
}

export function isGeminiConfigured(): boolean {
  const { apiKey } = getGeminiConfig();
  return Boolean(apiKey && apiKey !== 'sua-chave-gemini-aqui');
}

export class GeminiAIProvider implements AIProvider {
  private async generateWithFallback(
    ai: GoogleGenAI,
    primaryModel: string,
    payload: Omit<Parameters<GoogleGenAI['models']['generateContent']>[0], 'model'>
  ) {
    const candidates = getCandidateModels(primaryModel);
    let lastError: unknown;

    for (const candidate of candidates) {
      try {
        return await ai.models.generateContent({
          ...payload,
          model: candidate,
        });
      } catch (err) {
        lastError = err;
        if (!isRetryableModelError(err)) {
          throw err;
        }
      }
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
        'GEMINI_API_KEY não configurada no arquivo .env.local. Adicione sua chave do Google AI Studio para usar voz/IA.'
      );
    }

    const ai = new GoogleGenAI({ apiKey });
    const systemInstruction = buildCommandSystemInstruction(params.context);

    const parts: Array<
      | { text: string }
      | { inlineData: { mimeType: string; data: string } }
    > = [];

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

    const response = await this.generateWithFallback(ai, model, {
      contents: [{ role: 'user', parts }],
      config: {
        systemInstruction,
        responseMimeType: 'application/json',
        responseSchema: COMMAND_RESPONSE_SCHEMA,
        temperature: 0.1,
      },
    });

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
        'GEMINI_API_KEY não configurada no arquivo .env.local para gerar conselhos personalizados.'
      );
    }

    const ai = new GoogleGenAI({ apiKey });
    const response = await this.generateWithFallback(ai, model, {
      contents: buildAdvisorUserPrompt(summary),
      config: {
        systemInstruction:
          'Você é um consultor financeiro acolhedor, gentil e objetivo especializado em finanças de jovens casais no Brasil. Responda sempre em JSON válido.',
        responseMimeType: 'application/json',
        responseSchema: ADVISOR_RESPONSE_SCHEMA,
        temperature: 0.4,
      },
    });

    const rawJson = response.text;
    if (!rawJson) {
      throw new Error('Não foi possível gerar dicas no momento.');
    }

    return JSON.parse(rawJson) as AIAdvisorStructuredOutput;
  }
}

export const aiProvider: AIProvider = new GeminiAIProvider();
