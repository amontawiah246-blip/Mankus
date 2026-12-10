import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { GoogleGenAI, Type } from '@google/genai';

const PORT = Number(process.env.PORT) || 3000;

function getAiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function getTtsClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    apiVersion: 'v1beta',
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

interface ModelOption {
  id: string;
  provider: 'auto' | 'gemini' | 'groq' | 'nvidia';
  model: string;
  label: string;
  supportsVision: boolean;
  configured: boolean;
}

function getAvailableModels(): ModelOption[] {
  const hasGemini = Boolean(process.env.GEMINI_API_KEY);
  const hasGroq = Boolean(process.env.GROQ_API_KEY);
  const hasNvidia = Boolean(process.env.NVIDIA_API_KEY);

  return [
    {
      id: 'auto',
      provider: 'auto',
      model: 'auto',
      label: 'Auto Failover (Gemini → Groq → NVIDIA)',
      supportsVision: true,
      configured: hasGemini || hasGroq || hasNvidia,
    },
    {
      id: 'gemini:gemini-4-hydrogen',
      provider: 'gemini',
      model: 'gemini-4-hydrogen',
      label: 'Gemini 4 Hydrogen (Multimodal)',
      supportsVision: true,
      configured: hasGemini,
    },
    {
      id: 'gemini:gemini-3.5-flash-lite',
      provider: 'gemini',
      model: 'gemini-3.5-flash-lite',
      label: 'Gemini 3.5 Flash Lite (Fast)',
      supportsVision: true,
      configured: hasGemini,
    },
    {
      id: 'groq:openai/gpt-oss-120b',
      provider: 'groq',
      model: 'openai/gpt-oss-120b',
      label: 'Groq · openai/gpt-oss-120b',
      supportsVision: false,
      configured: hasGroq,
    },
    {
      id: 'groq:qwen/qwen3.8-27b',
      provider: 'groq',
      model: 'qwen/qwen3.8-27b',
      label: 'Groq · qwen/qwen3.8-27b',
      supportsVision: false,
      configured: hasGroq,
    },
    {
      id: 'groq:openai/gpt-oss-20b',
      provider: 'groq',
      model: 'openai/gpt-oss-20b',
      label: 'Groq · openai/gpt-oss-20b',
      supportsVision: false,
      configured: hasGroq,
    },
    {
      id: 'groq:allam-2-7b',
      provider: 'groq',
      model: 'allam-2-7b',
      label: 'Groq · allam-2-7b',
      supportsVision: false,
      configured: hasGroq,
    },
    {
      id: 'nvidia:meta/llama-3.3-70b-instruct',
      provider: 'nvidia',
      model: 'meta/llama-3.3-70b-instruct',
      label: 'NVIDIA · Llama 3.3 70B Instruct',
      supportsVision: false,
      configured: hasNvidia,
    },
    {
      id: 'nvidia:nvidia/llama-3.1-nemotron-70b-instruct',
      provider: 'nvidia',
      model: 'nvidia/llama-3.1-nemotron-70b-instruct',
      label: 'NVIDIA · Nemotron 70B Instruct',
      supportsVision: false,
      configured: hasNvidia,
    },
    {
      id: 'nvidia:meta/llama-3.2-90b-vision-instruct',
      provider: 'nvidia',
      model: 'meta/llama-3.2-90b-vision-instruct',
      label: 'NVIDIA · Llama 3.2 90B Vision',
      supportsVision: true,
      configured: hasNvidia,
    },
  ];
}

function extractJsonObject(raw: string): Record<string, unknown> {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  try {
    return JSON.parse(candidate) as Record<string, unknown>;
  } catch {
    const start = candidate.indexOf('{');
    const end = candidate.lastIndexOf('}');
    if (start >= 0 && end > start) {
      return JSON.parse(candidate.slice(start, end + 1)) as Record<string, unknown>;
    }
    throw new Error('Model returned non-JSON output.');
  }
}

async function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function callOpenAICompatibleJson(params: {
  endpoint: string;
  apiKey: string;
  model: string;
  systemInstruction: string;
  userPrompt: string;
  imageBase64?: string;
  mimeType?: string;
  jsonMode?: boolean;
}): Promise<Record<string, unknown>> {
  const userContent: unknown = params.imageBase64
    ? [
        { type: 'text', text: params.userPrompt },
        {
          type: 'image_url',
          image_url: {
            url: `data:${params.mimeType || 'image/jpeg'};base64,${params.imageBase64}`,
          },
        },
      ]
    : params.userPrompt;

  const body: Record<string, unknown> = {
    model: params.model,
    messages: [
      {
        role: 'system',
        content: `${params.systemInstruction}\nAlways respond with valid raw JSON only—no markdown commentary outside JSON.`,
      },
      { role: 'user', content: userContent },
    ],
    temperature: 0.2,
    max_tokens: 2048,
  };
  if (params.jsonMode) {
    body.response_format = { type: 'json_object' };
  }

  const res = await fetch(params.endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${params.apiKey}`,
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Provider HTTP ${res.status}: ${text.slice(0, 240)}`);
  }

  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = data.choices?.[0]?.message?.content || '{}';
  return extractJsonObject(content);
}

async function generateStructuredWithFallback(params: {
  modelChoice?: string;
  systemInstruction: string;
  prompt: string;
  schemaHint: string;
  geminiSchema: Record<string, unknown>;
  imageBase64?: string;
  mimeType?: string;
}): Promise<Record<string, unknown>> {
  const choice = params.modelChoice || 'auto';
  const hasImage = Boolean(params.imageBase64);
  const errors: string[] = [];

  type Candidate = { provider: 'gemini' | 'groq' | 'nvidia'; model: string };
  const candidates: Candidate[] = [];

  if (choice.startsWith('gemini:')) {
    candidates.push({ provider: 'gemini', model: choice.slice(7) });
  } else if (choice.startsWith('groq:')) {
    candidates.push({ provider: 'groq', model: choice.slice(5) });
  } else if (choice.startsWith('nvidia:')) {
    candidates.push({ provider: 'nvidia', model: choice.slice(7) });
  }

  // Always append automatic failover chain so demand spikes (503) degrade gracefully
  if (process.env.GEMINI_API_KEY) {
    candidates.push({ provider: 'gemini', model: 'gemini-4-hydrogen' });
    candidates.push({ provider: 'gemini', model: 'gemini-3.5-flash-lite' });
  }
  if (hasImage && process.env.NVIDIA_API_KEY) {
    candidates.push({ provider: 'nvidia', model: 'meta/llama-3.2-90b-vision-instruct' });
  }
  if (!hasImage && process.env.GROQ_API_KEY) {
    candidates.push({ provider: 'groq', model: 'openai/gpt-oss-120b' });
    candidates.push({ provider: 'groq', model: 'qwen/qwen3.8-27b' });
  }
  if (!hasImage && process.env.NVIDIA_API_KEY) {
    candidates.push({ provider: 'nvidia', model: 'meta/llama-3.3-70b-instruct' });
  }

  // Deduplicate preserving priority order
  const seen = new Set<string>();
  const uniqueCandidates = candidates.filter((c) => {
    const key = `${c.provider}:${c.model}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  for (const cand of uniqueCandidates) {
    if (cand.provider === 'gemini') {
      const ai = getAiClient();
      if (!ai) continue;
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const parts: Array<{ inlineData: { mimeType: string; data: string } } | { text: string }> = [];
          if (params.imageBase64) {
            parts.push({
              inlineData: {
                mimeType: params.mimeType || 'image/jpeg',
                data: params.imageBase64,
              },
            });
          }
          parts.push({ text: params.prompt });

          const response = await ai.models.generateContent({
            model: cand.model,
            contents: { parts },
            config: {
              systemInstruction: params.systemInstruction,
              responseMimeType: 'application/json',
              responseSchema: params.geminiSchema,
            },
          });
          const parsed = JSON.parse(response.text || '{}') as Record<string, unknown>;
          return { ...parsed, _meta: { provider: 'gemini', model: cand.model } };
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          errors.push(`gemini/${cand.model}: ${msg}`);
          if (attempt === 0 && (msg.includes('503') || msg.includes('UNAVAILABLE') || msg.includes('429'))) {
            await sleep(550);
            continue;
          }
          break;
        }
      }
    } else if (cand.provider === 'groq') {
      const groqKey = process.env.GROQ_API_KEY;
      if (!groqKey || hasImage) continue;
      try {
        const parsed = await callOpenAICompatibleJson({
          endpoint: 'https://api.groq.com/openai/v1/chat/completions',
          apiKey: groqKey,
          model: cand.model,
          systemInstruction: params.systemInstruction,
          userPrompt: `${params.prompt}\n\nRequired JSON schema:\n${params.schemaHint}`,
          jsonMode: true,
        });
        return { ...parsed, _meta: { provider: 'groq', model: cand.model } };
      } catch (err) {
        errors.push(`groq/${cand.model}: ${err instanceof Error ? err.message : String(err)}`);
      }
    } else if (cand.provider === 'nvidia') {
      const nvidiaKey = process.env.NVIDIA_API_KEY;
      if (!nvidiaKey) continue;
      if (hasImage && !cand.model.includes('vision')) continue;
      try {
        const parsed = await callOpenAICompatibleJson({
          endpoint: 'https://integrate.api.nvidia.com/v1/chat/completions',
          apiKey: nvidiaKey,
          model: cand.model,
          systemInstruction: params.systemInstruction,
          userPrompt: `${params.prompt}\n\nRequired JSON schema:\n${params.schemaHint}`,
          imageBase64: params.imageBase64,
          mimeType: params.mimeType,
          jsonMode: false,
        });
        return { ...parsed, _meta: { provider: 'nvidia', model: cand.model } };
      } catch (err) {
        errors.push(`nvidia/${cand.model}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
  }

  throw new Error(
    errors[0] ||
      'No AI provider succeeded. Ensure GEMINI_API_KEY, GROQ_API_KEY, or NVIDIA_API_KEY is configured in Settings > Secrets.'
  );
}

function calcVpdKpa(airTempC: number, humidityPct: number): number {
  const svp = 0.61078 * Math.exp((17.27 * airTempC) / (airTempC + 237.3));
  const vpd = svp * (1 - Math.min(100, Math.max(0, humidityPct)) / 100);
  return Math.round(vpd * 100) / 100;
}

function evaluateAlerts(reading: {
  soilMoisturePct: number;
  airTempC: number;
  humidityPct: number;
  vpdKpa: number;
  soilPh: number;
  ecMsCm: number;
}): string[] {
  const alerts: string[] = [];
  if (reading.soilMoisturePct < 24) alerts.push(`Low Soil Moisture (${reading.soilMoisturePct.toFixed(1)}%) — Trigger irrigation`);
  if (reading.soilMoisturePct > 78) alerts.push(`Root Zone Saturation (${reading.soilMoisturePct.toFixed(1)}%) — Check drainage`);
  if (reading.vpdKpa > 1.8) alerts.push(`High VPD Stress (${reading.vpdKpa.toFixed(2)} kPa) — Increase misting/shade`);
  if (reading.vpdKpa < 0.35) alerts.push(`Low VPD Fungal Risk (${reading.vpdKpa.toFixed(2)} kPa) — Increase airflow`);
  if (reading.airTempC > 34) alerts.push(`Heat Threshold (${reading.airTempC.toFixed(1)}°C) — Vent greenhouse`);
  if (reading.airTempC < 4) alerts.push(`Frost Risk (${reading.airTempC.toFixed(1)}°C) — Activate thermal protection`);
  if (reading.soilPh < 5.2 || reading.soilPh > 7.8) alerts.push(`Soil pH Drift (${reading.soilPh.toFixed(2)}) — Amend substrate`);
  if (reading.ecMsCm > 3.6) alerts.push(`High Substrate Salinity (EC ${reading.ecMsCm.toFixed(2)} mS/cm) — Flush lines`);
  return alerts;
}

interface SensorPacket {
  id: string;
  farmId: string;
  zoneId: string;
  deviceId: string;
  deviceName: string;
  source: 'hardware_webhook' | 'live_probe_stream' | 'manual_csv';
  timestamp: string;
  soilMoisturePct: number;
  soilTempC: number;
  airTempC: number;
  humidityPct: number;
  vpdKpa: number;
  lightPar: number;
  ecMsCm: number;
  soilPh: number;
  alerts: string[];
}

const sensorHistory = new Map<string, SensorPacket[]>();
const sseClients = new Set<express.Response>();
const activeProbeTimers = new Map<string, NodeJS.Timeout>();

function seedInitialBaselineIfEmpty(farmId: string): SensorPacket[] {
  const existing = sensorHistory.get(farmId);
  if (existing && existing.length > 0) return existing;

  const now = Date.now();
  const series: SensorPacket[] = [];
  for (let i = 15; i >= 0; i--) {
    const ts = new Date(now - i * 15 * 60 * 1000);
    const hourFactor = Math.sin(((16 - i) / 16) * Math.PI);
    const soilMoisturePct = Number((46.5 - (15 - i) * 0.32 + Math.sin(i) * 0.6).toFixed(1));
    const airTempC = Number((21.2 + hourFactor * 4.8).toFixed(1));
    const soilTempC = Number((18.4 + hourFactor * 1.9).toFixed(1));
    const humidityPct = Number((66 - hourFactor * 11).toFixed(1));
    const vpdKpa = calcVpdKpa(airTempC, humidityPct);
    const lightPar = Math.round(240 + hourFactor * 480);
    const ecMsCm = Number((2.15 + Math.cos(i * 0.5) * 0.12).toFixed(2));
    const soilPh = Number((6.42 + Math.sin(i * 0.3) * 0.06).toFixed(2));
    series.push({
      id: `pkt-${farmId}-${ts.getTime()}`,
      farmId,
      zoneId: 'Zone A - Glasshouse',
      deviceId: 'ESP32-AGRI-01',
      deviceName: 'RootZone & Canopy Node 01',
      source: 'live_probe_stream',
      timestamp: ts.toISOString(),
      soilMoisturePct,
      soilTempC,
      airTempC,
      humidityPct,
      vpdKpa,
      lightPar,
      ecMsCm,
      soilPh,
      alerts: evaluateAlerts({ soilMoisturePct, airTempC, humidityPct, vpdKpa, soilPh, ecMsCm }),
    });
  }
  sensorHistory.set(farmId, series);
  return series;
}

function recordSensorPacket(packet: SensorPacket) {
  const list = sensorHistory.get(packet.farmId) ?? [];
  list.push(packet);
  if (list.length > 120) {
    list.splice(0, list.length - 120);
  }
  sensorHistory.set(packet.farmId, list);
  const payload = `data: ${JSON.stringify(packet)}\n\n`;
  for (const res of sseClients) {
    res.write(payload);
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '25mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, timestamp: new Date().toISOString() });
  });

  app.get('/api/ai/models', (_req, res) => {
    res.json({ models: getAvailableModels() });
  });

  // Voice Speech-to-Text (Groq Whisper Turbo -> Gemini Transcribe failover)
  app.post('/api/ai/transcribe', async (req, res) => {
    try {
      const { audioBase64, mimeType } = req.body as { audioBase64?: string; mimeType?: string };
      if (!audioBase64) {
        return res.status(400).json({ error: 'Audio recording payload is required.' });
      }
      const audioBuffer = Buffer.from(audioBase64, 'base64');
      const groqKey = process.env.GROQ_API_KEY;

      if (groqKey) {
        try {
          const ext = mimeType?.includes('mp4') ? 'm4a' : mimeType?.includes('wav') ? 'wav' : 'webm';
          const form = new FormData();
          form.append('file', new Blob([audioBuffer], { type: mimeType || 'audio/webm' }), `voice.${ext}`);
          form.append('model', 'whisper-large-v3-turbo');

          const groqRes = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
            method: 'POST',
            headers: { Authorization: `Bearer ${groqKey}` },
            body: form,
          });
          if (groqRes.ok) {
            const data = (await groqRes.json()) as { text?: string };
            return res.json({ text: data.text || '', provider: 'groq/whisper-large-v3-turbo' });
          }
        } catch (groqErr) {
          console.warn('Groq Whisper fallback to Gemini:', groqErr);
        }
      }

      const ai = getAiClient();
      if (!ai) {
        return res.status(500).json({ error: 'Neither GROQ_API_KEY nor GEMINI_API_KEY is configured for voice transcription.' });
      }
      const response = await ai.models.generateContent({
        model: 'gemini-3.5-transcribe',
        contents: {
          parts: [
            { inlineData: { mimeType: mimeType || 'audio/webm', data: audioBase64 } },
            { text: 'Transcribe this horticultural voice command or question accurately.' },
          ],
        },
      });
      res.json({ text: (response.text || '').trim(), provider: 'gemini/gemini-3.5-transcribe' });
    } catch (error) {
      console.error('transcribe error:', error);
      res.status(500).json({ error: error instanceof Error ? error.message : 'Transcription failed.' });
    }
  });

  // Text-to-Speech via Gemini TTS (optional WAV audio for voice assistant)
  app.post('/api/ai/speak', async (req, res) => {
    try {
      const { text } = req.body as { text?: string };
      if (!text?.trim()) return res.status(400).json({ error: 'Text is required.' });
      const ttsAi = getTtsClient();
      if (!ttsAi) return res.status(503).json({ error: 'TTS unavailable' });

      const response = await ttsAi.models.generateContent({
        model: 'gemini-3.8-flash-lite-tts',
        contents: [
          {
            role: 'user',
            parts: [{ text: text.slice(0, 600) }],
          },
        ],
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: 'Kore' },
            },
          },
        },
      });
      const audioBase64 = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (!audioBase64) return res.status(503).json({ error: 'No audio returned' });
      res.json({ audioBase64, mimeType: 'audio/wav' });
    } catch (err) {
      res.status(503).json({ error: err instanceof Error ? err.message : 'TTS failed' });
    }
  });

  // Conversational Voice + Chart + App-Control Assistant
  app.post('/api/ai/assistant', async (req, res) => {
    try {
      const { message, history, modelChoice, appContext } = req.body as {
        message: string;
        history?: Array<{ role: 'user' | 'assistant'; text: string }>;
        modelChoice?: string;
        appContext?: Record<string, unknown>;
      };
      if (!message?.trim()) {
        return res.status(400).json({ error: 'Message is required.' });
      }

      const historyBlock = (history || [])
        .slice(-6)
        .map((h) => `${h.role.toUpperCase()}: ${h.text}`)
        .join('\n');

      const result = await generateStructuredWithFallback({
        modelChoice,
        systemInstruction:
          'You are Mumku AI Co-Pilot, an expert horticulturist, landscape engineer, and automated app controller. You can answer any question, generate chart series data from live farm metrics, and return structured app actions to control the application automatically when instructed (navigating tabs, creating farms, adding specimens, logging care, saving field notes, toggling sensor stream, toggling offline mode, or exporting reports). Only emit actions the user explicitly requested or clearly intended.',
        prompt: `Live Workspace Context:\n${JSON.stringify(appContext || {})}\n\nRecent Conversation:\n${historyBlock}\n\nUser Instruction:\n${message}`,
        schemaHint: `{
  "reply": "string (clear conversational answer)",
  "chart": null | { "title": "string", "unit": "string", "series": [{ "label": "string", "value": number }] },
  "actions": [
    { "type": "navigate_tab", "tab": "overview|diagnostics|sensors|landscape|nursery|catalog" },
    { "type": "select_farm", "farmNameOrId": "string" },
    { "type": "create_farm", "name": "string", "location": "string", "areaSqm": number, "climateZone": "string", "soilType": "string", "primaryPurpose": "Commercial Nursery|Landscape Project|Crop Production|Botanical Estate" },
    { "type": "add_specimen", "commonName": "string", "botanicalName": "string", "classification": "Tree|Shrub|Perennial|Annual|Turfgrass|Succulent|Climber|Vegetable/Herb|Fern/Palm", "quantity": number, "zoneName": "string", "sunlight": "Full Sun|Partial Shade|Full Shade", "waterNeeds": "Low|Moderate|High" },
    { "type": "log_care", "specimenName": "string", "actionType": "Watering|Fertilizing|Pruning|Pest Treatment|Repotting|Soil Amendment|Harvest", "notes": "string", "nextDueDate": "YYYY-MM-DD" },
    { "type": "add_note", "title": "string", "category": "Soil & Compost|Frost & Weather|Propagation|Irrigation|Pest Watch|General", "content": "string", "pinned": boolean },
    { "type": "toggle_sensor_stream", "enabled": boolean },
    { "type": "toggle_offline_mode", "enabled": boolean },
    { "type": "export_report", "format": "inventory_csv|telemetry_csv|audit_html|json" }
  ]
}`,
        geminiSchema: {
          type: Type.OBJECT,
          properties: {
            reply: { type: Type.STRING },
            chart: {
              type: Type.OBJECT,
              nullable: true,
              properties: {
                title: { type: Type.STRING },
                unit: { type: Type.STRING },
                series: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      label: { type: Type.STRING },
                      value: { type: Type.NUMBER },
                    },
                    required: ['label', 'value'],
                  },
                },
              },
              required: ['title', 'unit', 'series'],
            },
            actions: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  type: {
                    type: Type.STRING,
                    enum: [
                      'navigate_tab',
                      'select_farm',
                      'create_farm',
                      'add_specimen',
                      'log_care',
                      'add_note',
                      'toggle_sensor_stream',
                      'toggle_offline_mode',
                      'export_report',
                    ],
                  },
                  tab: { type: Type.STRING },
                  farmNameOrId: { type: Type.STRING },
                  name: { type: Type.STRING },
                  location: { type: Type.STRING },
                  areaSqm: { type: Type.NUMBER },
                  climateZone: { type: Type.STRING },
                  soilType: { type: Type.STRING },
                  primaryPurpose: { type: Type.STRING },
                  commonName: { type: Type.STRING },
                  botanicalName: { type: Type.STRING },
                  classification: { type: Type.STRING },
                  quantity: { type: Type.NUMBER },
                  zoneName: { type: Type.STRING },
                  sunlight: { type: Type.STRING },
                  waterNeeds: { type: Type.STRING },
                  specimenName: { type: Type.STRING },
                  actionType: { type: Type.STRING },
                  notes: { type: Type.STRING },
                  nextDueDate: { type: Type.STRING },
                  title: { type: Type.STRING },
                  category: { type: Type.STRING },
                  content: { type: Type.STRING },
                  pinned: { type: Type.BOOLEAN },
                  enabled: { type: Type.BOOLEAN },
                  format: { type: Type.STRING },
                },
                required: ['type'],
              },
            },
          },
          required: ['reply', 'actions'],
        },
      });

      res.json(result);
    } catch (error) {
      console.error('assistant error:', error);
      res.status(500).json({ error: error instanceof Error ? error.message : 'AI assistant error.' });
    }
  });

  // 1. AI Plant Identification (Common + Botanical Name + Classification)
  app.post('/api/ai/identify-plant', async (req, res) => {
    try {
      const { imageBase64, mimeType, notes, modelChoice } = req.body as {
        imageBase64?: string;
        mimeType?: string;
        notes?: string;
        modelChoice?: string;
      };
      if (!imageBase64 && !notes) {
        return res.status(400).json({ error: 'Provide either a plant image or descriptive notes.' });
      }

      const result = await generateStructuredWithFallback({
        modelChoice,
        imageBase64,
        mimeType,
        systemInstruction:
          'You are a master botanist and commercial horticulturist. Return accurate, evidence-based botanical taxonomy and actionable horticultural parameters.',
        prompt: `Identify this horticultural plant specimen accurately. Include common name, botanical Latin binomial name, botanical family, growth classification, practical landscape/crop uses, light, water, soil pH range, ideal spacing in cm, USDA hardiness zones, pruning & maintenance instructions, and companion plants.${notes ? ` Field notes: ${notes}` : ''}`,
        schemaHint: `{ "commonName": string, "botanicalName": string, "family": string, "classification": "Tree|Shrub|Perennial|Annual|Turfgrass|Succulent|Climber|Vegetable/Herb|Fern/Palm", "uses": string[], "sunlight": "Full Sun|Partial Shade|Full Shade", "waterNeeds": "Low|Moderate|High", "soilPhRange": string, "idealSpacingCm": number, "hardinessZones": string, "pruningAndMaintenance": string, "companionPlants": string[], "confidencePercent": number, "notes": string }`,
        geminiSchema: {
          type: Type.OBJECT,
          properties: {
            commonName: { type: Type.STRING },
            botanicalName: { type: Type.STRING },
            family: { type: Type.STRING },
            classification: {
              type: Type.STRING,
              enum: ['Tree', 'Shrub', 'Perennial', 'Annual', 'Turfgrass', 'Succulent', 'Climber', 'Vegetable/Herb', 'Fern/Palm'],
            },
            uses: { type: Type.ARRAY, items: { type: Type.STRING } },
            sunlight: { type: Type.STRING, enum: ['Full Sun', 'Partial Shade', 'Full Shade'] },
            waterNeeds: { type: Type.STRING, enum: ['Low', 'Moderate', 'High'] },
            soilPhRange: { type: Type.STRING },
            idealSpacingCm: { type: Type.NUMBER },
            hardinessZones: { type: Type.STRING },
            pruningAndMaintenance: { type: Type.STRING },
            companionPlants: { type: Type.ARRAY, items: { type: Type.STRING } },
            confidencePercent: { type: Type.NUMBER },
            notes: { type: Type.STRING },
          },
          required: [
            'commonName',
            'botanicalName',
            'family',
            'classification',
            'uses',
            'sunlight',
            'waterNeeds',
            'soilPhRange',
            'idealSpacingCm',
            'pruningAndMaintenance',
            'confidencePercent',
          ],
        },
      });
      res.json(result);
    } catch (error) {
      console.error('identify-plant error:', error);
      res.status(500).json({ error: error instanceof Error ? error.message : 'Plant identification failed.' });
    }
  });

  // 2. AI Pest & Disease Identification and Control
  app.post('/api/ai/diagnose-pest', async (req, res) => {
    try {
      const { imageBase64, mimeType, plantName, symptomsNotes, modelChoice } = req.body as {
        imageBase64?: string;
        mimeType?: string;
        plantName?: string;
        symptomsNotes?: string;
        modelChoice?: string;
      };
      if (!imageBase64 && !symptomsNotes) {
        return res.status(400).json({ error: 'Provide a leaf/plant photo or symptom description.' });
      }

      const result = await generateStructuredWithFallback({
        modelChoice,
        imageBase64,
        mimeType,
        systemInstruction:
          'You are a certified plant pathologist and Integrated Pest Management (IPM) agronomist. Distinguish between fungal, bacterial, viral, insect, and nutrient causes, and give safe actionable protocols.',
        prompt: `Diagnose the plant pest, pathogen, or physiological disorder shown. Host plant: ${plantName || 'Unknown specimen'}. Observed field notes: ${symptomsNotes || 'Visual inspection from uploaded photo'}. Provide both organic/biological control and IPM chemical control options, plus quarantine guidance.`,
        schemaHint: `{ "diagnosisName": string, "scientificName": string, "category": "Fungal|Bacterial|Viral|Insect Pest|Nutrient Deficiency|Environmental Stress|Healthy", "severity": "Low|Moderate|High|Critical", "confidencePercent": number, "observedSymptoms": string[], "organicControlProtocol": string[], "chemicalIpmProtocol": string[], "preventiveCare": string[], "quarantineRecommended": boolean, "spreadRiskNotes": string }`,
        geminiSchema: {
          type: Type.OBJECT,
          properties: {
            diagnosisName: { type: Type.STRING },
            scientificName: { type: Type.STRING },
            category: {
              type: Type.STRING,
              enum: ['Fungal', 'Bacterial', 'Viral', 'Insect Pest', 'Nutrient Deficiency', 'Environmental Stress', 'Healthy'],
            },
            severity: { type: Type.STRING, enum: ['Low', 'Moderate', 'High', 'Critical'] },
            confidencePercent: { type: Type.NUMBER },
            observedSymptoms: { type: Type.ARRAY, items: { type: Type.STRING } },
            organicControlProtocol: { type: Type.ARRAY, items: { type: Type.STRING } },
            chemicalIpmProtocol: { type: Type.ARRAY, items: { type: Type.STRING } },
            preventiveCare: { type: Type.ARRAY, items: { type: Type.STRING } },
            quarantineRecommended: { type: Type.BOOLEAN },
            spreadRiskNotes: { type: Type.STRING },
          },
          required: [
            'diagnosisName',
            'scientificName',
            'category',
            'severity',
            'confidencePercent',
            'observedSymptoms',
            'organicControlProtocol',
            'chemicalIpmProtocol',
            'preventiveCare',
            'quarantineRecommended',
            'spreadRiskNotes',
          ],
        },
      });
      res.json(result);
    } catch (error) {
      console.error('diagnose-pest error:', error);
      res.status(500).json({ error: error instanceof Error ? error.message : 'Pest diagnosis failed.' });
    }
  });

  // 3. Camera Area Survey (Notebook #6)
  app.post('/api/ai/survey-area', async (req, res) => {
    try {
      const { imageBase64, mimeType, knownWidthM, knownLengthM, siteGoal, modelChoice } = req.body as {
        imageBase64?: string;
        mimeType?: string;
        knownWidthM?: number;
        knownLengthM?: number;
        siteGoal?: string;
        modelChoice?: string;
      };
      if (!imageBase64) {
        return res.status(400).json({ error: 'Site camera photo is required for area survey.' });
      }

      const result = await generateStructuredWithFallback({
        modelChoice,
        imageBase64,
        mimeType,
        systemInstruction:
          'You are a senior landscape architect and site surveyor. Give concrete, practical site survey analysis and zone recommendations.',
        prompt: `Conduct a professional landscape site survey from this site photo. Reference scale hints: width=${knownWidthM || 'estimate'}m, length=${knownLengthM || 'estimate'}m. Project goal: ${siteGoal || 'Balanced landscape design & planting plan'}. Assess sunlight/shade patterns, slope and drainage cues, existing plants/trees, hardscape obstacles, and divide the site into practical planting zones.`,
        schemaHint: `{ "estimatedAreaSqm": number, "sunExposureAssessment": string, "soilAndDrainageCues": string, "existingVegetation": string[], "hardscapeObstacles": string[], "microclimateNotes": string, "recommendedZones": [{ "zoneName": string, "purpose": string, "sunLevel": string, "suggestedCropOrPlants": string, "areaSharePercent": number }], "fieldPreparationSteps": string[] }`,
        geminiSchema: {
          type: Type.OBJECT,
          properties: {
            estimatedAreaSqm: { type: Type.NUMBER },
            sunExposureAssessment: { type: Type.STRING },
            soilAndDrainageCues: { type: Type.STRING },
            existingVegetation: { type: Type.ARRAY, items: { type: Type.STRING } },
            hardscapeObstacles: { type: Type.ARRAY, items: { type: Type.STRING } },
            microclimateNotes: { type: Type.STRING },
            recommendedZones: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  zoneName: { type: Type.STRING },
                  purpose: { type: Type.STRING },
                  sunLevel: { type: Type.STRING },
                  suggestedCropOrPlants: { type: Type.STRING },
                  areaSharePercent: { type: Type.NUMBER },
                },
                required: ['zoneName', 'purpose', 'sunLevel', 'suggestedCropOrPlants', 'areaSharePercent'],
              },
            },
            fieldPreparationSteps: { type: Type.ARRAY, items: { type: Type.STRING } },
          },
          required: [
            'estimatedAreaSqm',
            'sunExposureAssessment',
            'soilAndDrainageCues',
            'existingVegetation',
            'hardscapeObstacles',
            'recommendedZones',
            'fieldPreparationSteps',
          ],
        },
      });
      res.json(result);
    } catch (error) {
      console.error('survey-area error:', error);
      res.status(500).json({ error: error instanceof Error ? error.message : 'Area survey failed.' });
    }
  });

  // 4. Hand-Drawn Landscape Design -> Mechanical / CAD Vector Plan (Notebook #9)
  app.post('/api/ai/sketch-to-plan', async (req, res) => {
    try {
      const { imageBase64, mimeType, siteWidthM, siteLengthM, stylePreference, modelChoice } = req.body as {
        imageBase64?: string;
        mimeType?: string;
        siteWidthM?: number;
        siteLengthM?: number;
        stylePreference?: string;
        modelChoice?: string;
      };
      if (!imageBase64) {
        return res.status(400).json({ error: 'Hand-drawn sketch image is required.' });
      }
      const w = Number(siteWidthM) || 20;
      const l = Number(siteLengthM) || 14;

      const result = await generateStructuredWithFallback({
        modelChoice,
        imageBase64,
        mimeType,
        systemInstruction:
          'You are a CAD landscape draftsman. Translate hand sketches into crisp orthogonal and circular CAD elements with realistic dimensions, botanical species assignments, and accurate planting quantities.',
        prompt: `Convert this hand-drawn landscape sketch into a clean, proportioned mechanical/CAD landscape plan. Site bounds: ${w}m wide x ${l}m deep (${(w * l).toFixed(1)} sqm). Style: ${stylePreference || 'Architectural Horticultural Plan'}. Map every drawn zone, lawn, planting bed, pathway, tree, water feature, nursery bench, or irrigation line into normalized 0-100% coordinates (xPct, yPct, widthPct, heightPct) so it renders cleanly on a 2D CAD grid.`,
        schemaHint: `{ "planTitle": string, "scaleRatio": string, "totalAreaSqm": number, "orientationNorthDeg": number, "elements": [{ "id": string, "label": string, "type": "lawn|planting_bed|pathway|tree|water_feature|hardscape|nursery_bench|irrigation_line", "xPct": number, "yPct": number, "widthPct": number, "heightPct": number, "shape": "rect|circle|polygon", "rotationDeg": number, "dimensionsLabel": string, "plantSpecies": string, "quantity": number }], "irrigationSpecs": string, "engineeringNotes": string[] }`,
        geminiSchema: {
          type: Type.OBJECT,
          properties: {
            planTitle: { type: Type.STRING },
            scaleRatio: { type: Type.STRING },
            totalAreaSqm: { type: Type.NUMBER },
            orientationNorthDeg: { type: Type.NUMBER },
            elements: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  id: { type: Type.STRING },
                  label: { type: Type.STRING },
                  type: {
                    type: Type.STRING,
                    enum: ['lawn', 'planting_bed', 'pathway', 'tree', 'water_feature', 'hardscape', 'nursery_bench', 'irrigation_line'],
                  },
                  xPct: { type: Type.NUMBER },
                  yPct: { type: Type.NUMBER },
                  widthPct: { type: Type.NUMBER },
                  heightPct: { type: Type.NUMBER },
                  shape: { type: Type.STRING, enum: ['rect', 'circle', 'polygon'] },
                  rotationDeg: { type: Type.NUMBER },
                  dimensionsLabel: { type: Type.STRING },
                  plantSpecies: { type: Type.STRING },
                  quantity: { type: Type.NUMBER },
                },
                required: ['id', 'label', 'type', 'xPct', 'yPct', 'widthPct', 'heightPct', 'shape', 'dimensionsLabel', 'plantSpecies', 'quantity'],
              },
            },
            irrigationSpecs: { type: Type.STRING },
            engineeringNotes: { type: Type.ARRAY, items: { type: Type.STRING } },
          },
          required: ['planTitle', 'scaleRatio', 'totalAreaSqm', 'orientationNorthDeg', 'elements', 'irrigationSpecs', 'engineeringNotes'],
        },
      });
      res.json(result);
    } catch (error) {
      console.error('sketch-to-plan error:', error);
      res.status(500).json({ error: error instanceof Error ? error.message : 'Mechanical plan conversion failed.' });
    }
  });

  // 5. AI Plant Selection According to Area & Space (Notebook #3)
  app.post('/api/ai/recommend-plants', async (req, res) => {
    try {
      const { areaSqm, sunExposure, soilType, climateZone, designGoal, spacingMode, modelChoice } = req.body as {
        areaSqm: number;
        sunExposure: string;
        soilType: string;
        climateZone: string;
        designGoal: string;
        spacingMode: 'triangular' | 'square';
        modelChoice?: string;
      };

      const result = await generateStructuredWithFallback({
        modelChoice,
        systemInstruction:
          'You are a landscape planting designer. Return botanical names, common names, layer roles, spacing in cm, area allocation percent totaling 100%, exact plant counts, and soil/care notes.',
        prompt: `Recommend a curated 5-species horticultural planting palette for an area of ${areaSqm} sqm, ${sunExposure}, ${soilType} soil, climate ${climateZone}, goal: ${designGoal}. Use ${spacingMode} spacing geometry and compute exact realistic quantities that fit within ${areaSqm} sqm total footprint.`,
        schemaHint: `{ "paletteSummary": string, "species": [{ "commonName": string, "botanicalName": string, "layerRole": string, "spacingCm": number, "areaSharePercent": number, "recommendedQuantity": number, "maintenanceNote": string }] }`,
        geminiSchema: {
          type: Type.OBJECT,
          properties: {
            paletteSummary: { type: Type.STRING },
            species: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  commonName: { type: Type.STRING },
                  botanicalName: { type: Type.STRING },
                  layerRole: { type: Type.STRING },
                  spacingCm: { type: Type.NUMBER },
                  areaSharePercent: { type: Type.NUMBER },
                  recommendedQuantity: { type: Type.NUMBER },
                  maintenanceNote: { type: Type.STRING },
                },
                required: ['commonName', 'botanicalName', 'layerRole', 'spacingCm', 'areaSharePercent', 'recommendedQuantity', 'maintenanceNote'],
              },
            },
          },
          required: ['paletteSummary', 'species'],
        },
      });
      res.json(result);
    } catch (error) {
      console.error('recommend-plants error:', error);
      res.status(500).json({ error: error instanceof Error ? error.message : 'Plant recommendation failed.' });
    }
  });

  // 6. Predictive Yield Modeling from Real Telemetry + Area
  app.post('/api/ai/yield-forecast', async (req, res) => {
    try {
      const { farmName, cropName, areaSqm, recentTelemetry, historicalYieldKg, modelChoice } = req.body as {
        farmName: string;
        cropName: string;
        areaSqm: number;
        recentTelemetry: SensorPacket[];
        historicalYieldKg?: number;
        modelChoice?: string;
      };
      const latest = recentTelemetry?.[recentTelemetry.length - 1];
      const avgMoisture = recentTelemetry?.length
        ? (recentTelemetry.reduce((s, r) => s + r.soilMoisturePct, 0) / recentTelemetry.length).toFixed(1)
        : '45.0';
      const avgVpd = recentTelemetry?.length
        ? (recentTelemetry.reduce((s, r) => s + r.vpdKpa, 0) / recentTelemetry.length).toFixed(2)
        : '0.95';
      const avgPar = recentTelemetry?.length
        ? Math.round(recentTelemetry.reduce((s, r) => s + r.lightPar, 0) / recentTelemetry.length)
        : 450;

      const result = await generateStructuredWithFallback({
        modelChoice,
        systemInstruction:
          'You are a precision greenhouse agronomist specializing in VPD, PAR light integral, and root-zone EC/moisture yield modeling. Provide realistic quantitative yield estimates.',
        prompt: `Run predictive horticultural yield modeling for site "${farmName}", crop/stock "${cropName}", production footprint ${areaSqm} sqm, historical baseline ${historicalYieldKg || 'none'} kg. Observed telemetry averages: soil moisture ${avgMoisture}%, VPD ${avgVpd} kPa, PAR ${avgPar} umol/m2/s, latest temp ${latest?.airTempC ?? 23}°C, EC ${latest?.ecMsCm ?? 2.1} mS/cm, pH ${latest?.soilPh ?? 6.4}.`,
        schemaHint: `{ "cropName": string, "projectedYieldKg": number, "yieldPerSqmKg": number, "optimalHarvestWindow": string, "confidencePercent": number, "limitingFactors": string[], "irrigationRecommendation": string, "fertilizationAdjustment": string, "summary": string }`,
        geminiSchema: {
          type: Type.OBJECT,
          properties: {
            cropName: { type: Type.STRING },
            projectedYieldKg: { type: Type.NUMBER },
            yieldPerSqmKg: { type: Type.NUMBER },
            optimalHarvestWindow: { type: Type.STRING },
            confidencePercent: { type: Type.NUMBER },
            limitingFactors: { type: Type.ARRAY, items: { type: Type.STRING } },
            irrigationRecommendation: { type: Type.STRING },
            fertilizationAdjustment: { type: Type.STRING },
            summary: { type: Type.STRING },
          },
          required: [
            'cropName',
            'projectedYieldKg',
            'yieldPerSqmKg',
            'optimalHarvestWindow',
            'confidencePercent',
            'limitingFactors',
            'irrigationRecommendation',
            'fertilizationAdjustment',
            'summary',
          ],
        },
      });
      res.json(result);
    } catch (error) {
      console.error('yield-forecast error:', error);
      res.status(500).json({ error: error instanceof Error ? error.message : 'Yield modeling failed.' });
    }
  });

  // 7. Automated Sensor Integration Endpoints
  app.get('/api/sensors/latest', (req, res) => {
    const farmId = String(req.query.farmId || 'default-farm');
    const series = seedInitialBaselineIfEmpty(farmId);
    res.json({
      farmId,
      streamingActive: activeProbeTimers.has(farmId),
      readings: series,
      latest: series[series.length - 1],
    });
  });

  app.post('/api/sensors/ingest', (req, res) => {
    const body = req.body as Partial<SensorPacket>;
    const farmId = String(body.farmId || 'default-farm');
    const soilMoisturePct = Number(body.soilMoisturePct);
    const soilTempC = Number(body.soilTempC ?? 19.5);
    const airTempC = Number(body.airTempC);
    const humidityPct = Number(body.humidityPct);
    const lightPar = Number(body.lightPar ?? 420);
    const ecMsCm = Number(body.ecMsCm ?? 2.1);
    const soilPh = Number(body.soilPh ?? 6.5);

    if (Number.isNaN(soilMoisturePct) || Number.isNaN(airTempC) || Number.isNaN(humidityPct)) {
      return res.status(400).json({
        error: 'soilMoisturePct, airTempC, and humidityPct numeric values are required.',
      });
    }

    const vpdKpa = calcVpdKpa(airTempC, humidityPct);
    const alerts = evaluateAlerts({
      soilMoisturePct,
      airTempC,
      humidityPct,
      vpdKpa,
      soilPh,
      ecMsCm,
    });

    const packet: SensorPacket = {
      id: `pkt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      farmId,
      zoneId: String(body.zoneId || 'Zone A'),
      deviceId: String(body.deviceId || 'HARDWARE-NODE'),
      deviceName: String(body.deviceName || 'External Field Controller'),
      source: body.source || 'hardware_webhook',
      timestamp: new Date().toISOString(),
      soilMoisturePct,
      soilTempC,
      airTempC,
      humidityPct,
      vpdKpa,
      lightPar,
      ecMsCm,
      soilPh,
      alerts,
    };

    recordSensorPacket(packet);
    res.status(201).json({ status: 'ingested', packet });
  });

  app.post('/api/sensors/probe-toggle', (req, res) => {
    const { farmId = 'default-farm', enabled } = req.body as {
      farmId?: string;
      enabled?: boolean;
    };
    seedInitialBaselineIfEmpty(farmId);

    const existingTimer = activeProbeTimers.get(farmId);
    if (existingTimer) {
      clearInterval(existingTimer);
      activeProbeTimers.delete(farmId);
    }

    if (enabled) {
      const timer = setInterval(() => {
        const list = sensorHistory.get(farmId) ?? [];
        const prev = list[list.length - 1];
        const soilMoisturePct = Number(
          Math.min(82, Math.max(18, (prev?.soilMoisturePct ?? 45) + (Math.random() - 0.52) * 1.4)).toFixed(1)
        );
        const airTempC = Number(
          Math.min(37, Math.max(8, (prev?.airTempC ?? 23) + (Math.random() - 0.48) * 0.6)).toFixed(1)
        );
        const soilTempC = Number(
          Math.min(30, Math.max(7, (prev?.soilTempC ?? 19.5) + (Math.random() - 0.5) * 0.25)).toFixed(1)
        );
        const humidityPct = Number(
          Math.min(92, Math.max(30, (prev?.humidityPct ?? 62) + (Math.random() - 0.5) * 1.8)).toFixed(1)
        );
        const vpdKpa = calcVpdKpa(airTempC, humidityPct);
        const lightPar = Math.max(60, Math.round((prev?.lightPar ?? 480) + (Math.random() - 0.5) * 35));
        const ecMsCm = Number(
          Math.min(4.0, Math.max(0.8, (prev?.ecMsCm ?? 2.2) + (Math.random() - 0.5) * 0.06)).toFixed(2)
        );
        const soilPh = Number(
          Math.min(8.2, Math.max(4.8, (prev?.soilPh ?? 6.45) + (Math.random() - 0.5) * 0.04)).toFixed(2)
        );

        const packet: SensorPacket = {
          id: `pkt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          farmId,
          zoneId: 'Zone A - Glasshouse',
          deviceId: 'ESP32-AGRI-01',
          deviceName: 'RootZone & Canopy Node 01',
          source: 'live_probe_stream',
          timestamp: new Date().toISOString(),
          soilMoisturePct,
          soilTempC,
          airTempC,
          humidityPct,
          vpdKpa,
          lightPar,
          ecMsCm,
          soilPh,
          alerts: evaluateAlerts({ soilMoisturePct, airTempC, humidityPct, vpdKpa, soilPh, ecMsCm }),
        };
        recordSensorPacket(packet);
      }, 4000);
      activeProbeTimers.set(farmId, timer);
    }

    res.json({ farmId, streamingActive: activeProbeTimers.has(farmId) });
  });

  app.get('/api/sensors/stream', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();
    sseClients.add(res);
    req.on('close', () => {
      sseClients.delete(res);
    });
  });

  const httpServer = http.createServer(app);

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR === 'true' ? false : { server: httpServer },
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Mumku server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
