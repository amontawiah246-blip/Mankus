import React, { useEffect, useRef, useState } from 'react';
import { Bot, Mic, MicOff, Send, Volume2, VolumeX, X, BarChart3 } from 'lucide-react';

export interface AIModelOption {
  id: string;
  provider: 'auto' | 'gemini' | 'groq' | 'nvidia';
  model: string;
  label: string;
  supportsVision: boolean;
  configured: boolean;
}

export interface AssistantAction {
  type:
    | 'navigate_tab'
    | 'select_farm'
    | 'create_farm'
    | 'add_specimen'
    | 'log_care'
    | 'add_note'
    | 'toggle_sensor_stream'
    | 'toggle_offline_mode'
    | 'export_report';
  tab?: string;
  farmNameOrId?: string;
  name?: string;
  location?: string;
  areaSqm?: number;
  climateZone?: string;
  soilType?: string;
  primaryPurpose?: string;
  commonName?: string;
  botanicalName?: string;
  classification?: string;
  quantity?: number;
  zoneName?: string;
  sunlight?: string;
  waterNeeds?: string;
  specimenName?: string;
  actionType?: string;
  notes?: string;
  nextDueDate?: string;
  title?: string;
  category?: string;
  content?: string;
  pinned?: boolean;
  enabled?: boolean;
  format?: string;
}

interface AssistantChart {
  title: string;
  unit: string;
  series: Array<{ label: string; value: number }>;
}

interface ChatTurn {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  chart?: AssistantChart | null;
  executedLabels?: string[];
  modelUsed?: string;
}

interface AIAssistantOrbProps {
  models: AIModelOption[];
  selectedModel: string;
  onSelectModel: (modelId: string) => void;
  appContext: Record<string, unknown>;
  onExecuteActions: (actions: AssistantAction[]) => Promise<string[]>;
}

export const AIAssistantOrb: React.FC<AIAssistantOrbProps> = ({
  models,
  selectedModel,
  onSelectModel,
  appContext,
  onExecuteActions,
}) => {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [messages, setMessages] = useState<ChatTurn[]>([
    {
      id: 'welcome',
      role: 'assistant',
      text: 'Ask me about plant care, pest control, live sensor charts, or give a voice command to control any part of Mumku.',
    },
  ]);
  const [loading, setLoading] = useState(false);
  const [recording, setRecording] = useState(false);
  const [voiceReplyOn, setVoiceReplyOn] = useState(true);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<BlobPart[]>([]);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, open]);

  const speakReply = async (text: string) => {
    if (!voiceReplyOn || !text.trim()) return;
    try {
      const res = await fetch('/api/ai/speak', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text }),
      });
      if (res.ok) {
        const data = (await res.json()) as { audioBase64?: string };
        if (data.audioBase64) {
          const audio = new Audio(`data:audio/wav;base64,${data.audioBase64}`);
          await audio.play();
          return;
        }
      }
    } catch {
      // Fall back to browser SpeechSynthesis below
    }

    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.rate = 1.02;
      window.speechSynthesis.speak(utter);
    }
  };

  const sendPrompt = async (promptText: string) => {
    const clean = promptText.trim();
    if (!clean || loading) return;

    const userMsg: ChatTurn = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: clean,
    };
    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setLoading(true);

    try {
      const res = await fetch('/api/ai/assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: clean,
          history: messages.slice(-6).map((m) => ({ role: m.role, text: m.text })),
          modelChoice: selectedModel,
          appContext,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Assistant request failed.');
      }

      let executedLabels: string[] = [];
      if (Array.isArray(data.actions) && data.actions.length > 0) {
        executedLabels = await onExecuteActions(data.actions);
      }

      const replyText = String(data.reply || 'Done.');
      const assistantMsg: ChatTurn = {
        id: `a-${Date.now()}`,
        role: 'assistant',
        text: replyText,
        chart: data.chart || null,
        executedLabels,
        modelUsed: data._meta ? `${data._meta.provider}/${data._meta.model}` : undefined,
      };
      setMessages((prev) => [...prev, assistantMsg]);
      speakReply(replyText);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: 'assistant',
          text: err instanceof Error ? err.message : 'Unable to reach AI provider.',
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const toggleVoiceRecording = async () => {
    if (recording) {
      mediaRecorderRef.current?.stop();
      setRecording(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      audioChunksRef.current = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) audioChunksRef.current.push(e.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(audioChunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        const reader = new FileReader();
        reader.onload = async () => {
          const dataUrl = String(reader.result);
          const audioBase64 = dataUrl.split(',')[1];
          if (!audioBase64) return;
          setLoading(true);
          try {
            const trRes = await fetch('/api/ai/transcribe', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ audioBase64, mimeType: blob.type || 'audio/webm' }),
            });
            const trData = await trRes.json();
            if (!trRes.ok) throw new Error(trData.error || 'Voice transcription failed.');
            setLoading(false);
            if (trData.text) {
              await sendPrompt(trData.text);
            }
          } catch (err) {
            setLoading(false);
            setMessages((prev) => [
              ...prev,
              {
                id: `v-err-${Date.now()}`,
                role: 'assistant',
                text: err instanceof Error ? err.message : 'Could not transcribe audio.',
              },
            ]);
          }
        };
        reader.readAsDataURL(blob);
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecording(true);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: `mic-err-${Date.now()}`,
          role: 'assistant',
          text: 'Microphone access denied. Type your command below or enable microphone permission.',
        },
      ]);
    }
  };

  return (
    <>
      {/* Animated Moving Small AI Icon */}
      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Open Mumku Voice and Control AI"
          className="fixed bottom-5 right-5 z-40 group w-14 h-14 rounded-full bg-emerald-800 text-white shadow-lg flex items-center justify-center mumku-orb-animate hover:bg-emerald-900 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700 no-print"
        >
          <span className="absolute inset-0 rounded-full border-2 border-emerald-400/50 mumku-orb-ring pointer-events-none" />
          <Bot className="w-6 h-6 relative z-10" />
        </button>
      )}

      {/* Floating Voice, Chart & Command Drawer */}
      {open && (
        <div className="fixed bottom-5 right-5 z-50 w-[380px] max-w-[calc(100vw-2rem)] h-[520px] max-h-[82vh] bg-white border border-slate-200 rounded-xl shadow-xl flex flex-col overflow-hidden no-print">
          <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-7 h-7 rounded-full bg-emerald-800 text-white flex items-center justify-center shrink-0">
                <Bot className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h3 className="text-xs font-semibold text-slate-900 truncate">Mumku Voice & Control AI</h3>
                <p className="text-[11px] text-slate-500 truncate">Talk, chart metrics & control app</p>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => setVoiceReplyOn((v) => !v)}
                title={voiceReplyOn ? 'Mute spoken replies' : 'Speak AI replies'}
                className="p-1.5 rounded-md text-slate-600 hover:bg-slate-200/70"
              >
                {voiceReplyOn ? <Volume2 className="w-4 h-4 text-emerald-800" /> : <VolumeX className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close AI Assistant"
                className="p-1.5 rounded-md text-slate-500 hover:bg-slate-200/70"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Model Selector Bar (No API key fields) */}
          <div className="px-4 py-2 border-b border-slate-100 bg-white flex items-center justify-between gap-2">
            <label htmlFor="mumku-ai-model" className="text-[11px] font-medium text-slate-500 whitespace-nowrap">
              AI Model
            </label>
            <select
              id="mumku-ai-model"
              value={selectedModel}
              onChange={(e) => onSelectModel(e.target.value)}
              className="flex-1 text-xs px-2 py-1 border border-slate-200 rounded-md bg-slate-50 text-slate-800 truncate"
            >
              {models.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}{m.configured ? '' : ' (Add key in Secrets)'}
                </option>
              ))}
            </select>
          </div>

          {/* Conversation & Inline Charts */}
          <div className="flex-1 overflow-y-auto p-4 space-y-3 text-xs">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-[88%] rounded-xl px-3.5 py-2.5 leading-relaxed ${
                    msg.role === 'user'
                      ? 'bg-emerald-800 text-white'
                      : 'bg-slate-100 text-slate-900 border border-slate-200'
                  }`}
                >
                  <p className="whitespace-pre-line">{msg.text}</p>

                  {msg.chart && msg.chart.series && msg.chart.series.length > 0 && (
                    <div className="mt-2.5 bg-white border border-slate-200 rounded-lg p-3 space-y-2">
                      <div className="flex items-center justify-between text-[11px] font-semibold text-slate-800">
                        <span className="inline-flex items-center gap-1">
                          <BarChart3 className="w-3.5 h-3.5 text-emerald-700" />
                          {msg.chart.title}
                        </span>
                        <span className="font-mono text-slate-500">{msg.chart.unit}</span>
                      </div>
                      <div className="space-y-1.5">
                        {(() => {
                          const maxVal = Math.max(
                            1,
                            ...msg.chart.series.map((s) => Math.abs(s.value))
                          );
                          return msg.chart.series.map((pt, idx) => (
                            <div key={idx} className="space-y-0.5">
                              <div className="flex justify-between text-[10px] text-slate-600">
                                <span className="truncate">{pt.label}</span>
                                <span className="font-mono tabular-nums font-medium text-slate-900">
                                  {pt.value} {msg.chart?.unit}
                                </span>
                              </div>
                              <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                                <div
                                  className="h-full bg-emerald-700 rounded-full"
                                  style={{ width: `${Math.min(100, (Math.abs(pt.value) / maxVal) * 100)}%` }}
                                />
                              </div>
                            </div>
                          ));
                        })()}
                      </div>
                    </div>
                  )}

                  {msg.executedLabels && msg.executedLabels.length > 0 && (
                    <div className="mt-2 pt-2 border-t border-slate-200/80 text-[11px] text-emerald-800 font-medium">
                      Executed: {msg.executedLabels.join(' · ')}
                    </div>
                  )}

                  {msg.modelUsed && (
                    <p className="mt-1 text-[10px] text-slate-500 font-mono">
                      {msg.modelUsed}
                    </p>
                  )}
                </div>
              </div>
            ))}
            {loading && (
              <div className="text-xs text-slate-500">Thinking & running farm command...</div>
            )}
            <div ref={scrollEndRef} />
          </div>

          {/* Quick Actions */}
          <div className="px-3 py-1.5 border-t border-slate-100 flex items-center gap-1.5 overflow-x-auto">
            <button
              type="button"
              onClick={() => sendPrompt('Chart my latest sensor readings')}
              className="px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-slate-100 rounded-md hover:bg-slate-200 whitespace-nowrap shrink-0"
            >
              Chart Sensors
            </button>
            <button
              type="button"
              onClick={() => sendPrompt('Start live sensor probe stream and open Sensors tab')}
              className="px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-slate-100 rounded-md hover:bg-slate-200 whitespace-nowrap shrink-0"
            >
              Start Live Sensors
            </button>
            <button
              type="button"
              onClick={() => sendPrompt('Open Landscape Calculator')}
              className="px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-slate-100 rounded-md hover:bg-slate-200 whitespace-nowrap shrink-0"
            >
              Open Calculator
            </button>
          </div>

          {/* Voice + Text Input Bar */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendPrompt(input);
            }}
            className="p-3 border-t border-slate-200 bg-white flex items-center gap-2"
          >
            <button
              type="button"
              onClick={toggleVoiceRecording}
              title={recording ? 'Stop recording & send' : 'Tap to speak command'}
              className={`p-2 rounded-lg border transition-colors shrink-0 ${
                recording
                  ? 'bg-red-600 border-red-600 text-white'
                  : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
              }`}
            >
              {recording ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            </button>

            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={recording ? 'Listening... tap mic to send' : 'Ask or command Mumku...'}
              className="flex-1 px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-700"
            />

            <button
              type="submit"
              disabled={loading || !input.trim()}
              aria-label="Send message"
              className="p-2 rounded-lg bg-emerald-800 text-white hover:bg-emerald-900 disabled:opacity-50 shrink-0"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      )}
    </>
  );
};
