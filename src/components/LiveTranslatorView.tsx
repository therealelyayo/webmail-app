import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Languages,
  Mic,
  MicOff,
  RotateCcw,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { LIVE_TRANSLATE_LANGUAGES } from '../lib/aiCatalog';

interface LiveTranslatorViewProps {
  jwtToken: string;
  onRefreshJwt: () => Promise<string>;
  isOffline: boolean;
}

interface TranscriptLine {
  id: string;
  text: string;
  timestamp: string;
}

// Convert Float32 [-1, 1] mono samples to 16-bit PCM little-endian base64
function float32ToPcm16Base64(float32: Float32Array): string {
  const pcm16 = new Int16Array(float32.length);
  for (let i = 0; i < float32.length; i += 1) {
    const s = Math.max(-1, Math.min(1, float32[i]));
    pcm16[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  const bytes = new Uint8Array(pcm16.buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

// Decode base64 16-bit PCM little-endian (24kHz) into Float32 samples
function pcm16Base64ToFloat32(base64: string): Float32Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  const view = new DataView(bytes.buffer);
  const sampleCount = Math.floor(bytes.byteLength / 2);
  const float32 = new Float32Array(sampleCount);
  for (let i = 0; i < sampleCount; i += 1) {
    float32[i] = view.getInt16(i * 2, true) / 32768;
  }
  return float32;
}

export function LiveTranslatorView({
  jwtToken,
  onRefreshJwt,
  isOffline,
}: LiveTranslatorViewProps) {
  const [targetLanguage, setTargetLanguage] = useState('es');
  const [echoTargetLanguage, setEchoTargetLanguage] = useState(false);
  const [mutedPlayback, setMutedPlayback] = useState(false);
  const [status, setStatus] = useState<'idle' | 'connecting' | 'live' | 'error'>('idle');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [micLevel, setMicLevel] = useState(0);
  const [copied, setCopied] = useState(false);

  const [inputLines, setInputLines] = useState<TranscriptLine[]>([]);
  const [outputLines, setOutputLines] = useState<TranscriptLine[]>([]);

  // Refs used inside audio & WebSocket callbacks to avoid stale React closures
  const wsRef = useRef<WebSocket | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const nextStartTimeRef = useRef<number>(0);
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const mutedRef = useRef<boolean>(false);

  useEffect(() => {
    mutedRef.current = mutedPlayback;
  }, [mutedPlayback]);

  const stopPlaybackQueue = useCallback(() => {
    for (const src of activeSourcesRef.current) {
      try {
        src.stop();
      } catch {
        // already stopped
      }
    }
    activeSourcesRef.current.clear();
    if (outputCtxRef.current) {
      nextStartTimeRef.current = outputCtxRef.current.currentTime;
    } else {
      nextStartTimeRef.current = 0;
    }
  }, []);

  const playPcm24kChunk = useCallback((base64Audio: string) => {
    if (mutedRef.current) return;
    const ctx = outputCtxRef.current;
    if (!ctx) return;

    const samples = pcm16Base64ToFloat32(base64Audio);
    if (samples.length === 0) return;

    const buffer = ctx.createBuffer(1, samples.length, 24000);
    buffer.getChannelData(0).set(samples);

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);

    const now = ctx.currentTime;
    const startAt = Math.max(now, nextStartTimeRef.current);
    nextStartTimeRef.current = startAt + buffer.duration;

    activeSourcesRef.current.add(source);
    source.onended = () => {
      activeSourcesRef.current.delete(source);
    };
    source.start(startAt);
  }, []);

  const stopSession = useCallback(() => {
    stopPlaybackQueue();

    if (processorRef.current) {
      try {
        processorRef.current.disconnect();
      } catch {
        // ignore
      }
      processorRef.current.onaudioprocess = null;
      processorRef.current = null;
    }

    if (mediaStreamRef.current) {
      for (const track of mediaStreamRef.current.getTracks()) {
        track.stop();
      }
      mediaStreamRef.current = null;
    }

    if (inputCtxRef.current) {
      void inputCtxRef.current.close().catch(() => undefined);
      inputCtxRef.current = null;
    }

    if (outputCtxRef.current) {
      void outputCtxRef.current.close().catch(() => undefined);
      outputCtxRef.current = null;
    }

    if (wsRef.current) {
      try {
        wsRef.current.close();
      } catch {
        // ignore
      }
      wsRef.current = null;
    }

    setMicLevel(0);
    setStatus('idle');
  }, [stopPlaybackQueue]);

  useEffect(() => {
    return () => {
      stopSession();
    };
  }, [stopSession]);

  const startSession = async () => {
    if (status === 'connecting' || status === 'live') return;
    if (isOffline) {
      setErrorMsg('Disable offline mode before starting Live Translation.');
      return;
    }

    const token = jwtToken || (await onRefreshJwt());
    if (!token) {
      setErrorMsg('Workspace session token is unavailable.');
      return;
    }

    setErrorMsg(null);
    setStatus('connecting');

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      mediaStreamRef.current = stream;

      // Dedicated 16kHz AudioContext for mic input & 24kHz AudioContext for model speech output
      const inputCtx = new AudioContext({ sampleRate: 16000 });
      const outputCtx = new AudioContext({ sampleRate: 24000 });
      inputCtxRef.current = inputCtx;
      outputCtxRef.current = outputCtx;
      nextStartTimeRef.current = outputCtx.currentTime;

      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const params = new URLSearchParams({
        token,
        targetLanguage,
        echoTargetLanguage: String(echoTargetLanguage),
      });
      const ws = new WebSocket(`${protocol}//${window.location.host}/ws/translate?${params.toString()}`);
      wsRef.current = ws;

      ws.onopen = () => {
        const source = inputCtx.createMediaStreamSource(stream);
        const processor = inputCtx.createScriptProcessor(4096, 1, 1);
        processorRef.current = processor;

        processor.onaudioprocess = (event) => {
          const channel = event.inputBuffer.getChannelData(0);
          let sumSq = 0;
          for (let i = 0; i < channel.length; i += 1) {
            sumSq += channel[i] * channel[i];
          }
          const rms = Math.sqrt(sumSq / channel.length);
          setMicLevel(Math.min(100, Math.round(rms * 420)));

          if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
            const base64 = float32ToPcm16Base64(channel);
            wsRef.current.send(JSON.stringify({ audio: base64 }));
          }
        };

        source.connect(processor);
        processor.connect(inputCtx.destination);
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(String(event.data)) as {
            type?: string;
            state?: string;
            text?: string;
            audio?: string;
            message?: string;
          };

          if (msg.type === 'status' && msg.state === 'connected') {
            setStatus('live');
          } else if (msg.type === 'transcript:input' && msg.text) {
            setInputLines((prev) => [
              ...prev,
              {
                id: `in_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
                text: msg.text!,
                timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
              },
            ]);
          } else if (msg.type === 'transcript:output' && msg.text) {
            setOutputLines((prev) => [
              ...prev,
              {
                id: `out_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
                text: msg.text!,
                timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
              },
            ]);
          } else if (msg.type === 'audio' && msg.audio) {
            playPcm24kChunk(msg.audio);
          } else if (msg.type === 'interrupted') {
            stopPlaybackQueue();
          } else if (msg.type === 'error') {
            setErrorMsg(msg.message || 'Live translation encountered an error.');
            setStatus('error');
          } else if (msg.type === 'status' && msg.state === 'closed') {
            setStatus('idle');
          }
        } catch {
          // ignore malformed frames
        }
      };

      ws.onerror = () => {
        setErrorMsg('WebSocket connection to Live Translation failed.');
        setStatus('error');
      };

      ws.onclose = () => {
        setStatus((prev) => (prev === 'error' ? 'error' : 'idle'));
      };
    } catch (err) {
      stopSession();
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Microphone access is required for Live Speech-to-Speech Translation.'
      );
      setStatus('error');
    }
  };

  const selectedLangObj =
    LIVE_TRANSLATE_LANGUAGES.find((l) => l.code === targetLanguage) ?? LIVE_TRANSLATE_LANGUAGES[0];

  const handleCopyTranscript = async () => {
    const combined = [
      'Original Speech:',
      ...inputLines.map((l) => `[${l.timestamp}] ${l.text}`),
      '',
      `Translated (${selectedLangObj.name}):`,
      ...outputLines.map((l) => `[${l.timestamp}] ${l.text}`),
    ].join('\n');
    try {
      await navigator.clipboard.writeText(combined);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div className="flex-1 overflow-y-auto px-5 py-6 bg-white dark:bg-[#0B0F17]">
      <div className="max-w-5xl mx-auto space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-mono text-slate-500 dark:text-slate-400">
              gemini-3.5-live-translate-preview · 16kHz PCM In / 24kHz PCM Out
            </p>
            <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
              Live Speech-to-Speech Translation
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed max-w-2xl">
              Speak naturally in any supported language. Audio streams through the server-side
              Gemini Live interpreter and plays back spoken translations in real time with live
              dual-language transcripts.
            </p>
          </div>

          <div className="flex items-center gap-2">
            {(inputLines.length > 0 || outputLines.length > 0) && (
              <>
                <button
                  type="button"
                  onClick={() => void handleCopyTranscript()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied ? 'Copied' : 'Copy Transcript'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setInputLines([]);
                    setOutputLines([]);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Clear
                </button>
              </>
            )}
          </div>
        </div>

        {/* Control Bar */}
        <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-[#F7F8FA] dark:bg-[#0F1521] space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
            <div className="md:col-span-5 space-y-1">
              <label
                htmlFor="translate-target-language"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Target Translation Language
              </label>
              <select
                id="translate-target-language"
                value={targetLanguage}
                disabled={status === 'live' || status === 'connecting'}
                onChange={(e) => setTargetLanguage(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 disabled:opacity-60"
              >
                {LIVE_TRANSLATE_LANGUAGES.map((lang) => (
                  <option key={lang.code} value={lang.code}>
                    {lang.name} ({lang.nativeName}) — {lang.code}
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-3 flex items-center gap-2 pb-2">
              <input
                id="translate-echo-target"
                type="checkbox"
                checked={echoTargetLanguage}
                disabled={status === 'live' || status === 'connecting'}
                onChange={(e) => setEchoTargetLanguage(e.target.checked)}
                className="rounded border-slate-300 dark:border-slate-700 text-blue-700 focus:ring-blue-600"
              />
              <label
                htmlFor="translate-echo-target"
                className="text-xs text-slate-700 dark:text-slate-300 select-none"
              >
                Echo target-language speech
              </label>
            </div>

            <div className="md:col-span-4 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setMutedPlayback((m) => !m)}
                aria-label={mutedPlayback ? 'Unmute translated audio' : 'Mute translated audio'}
                className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                {mutedPlayback ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </button>

              {status === 'live' || status === 'connecting' ? (
                <button
                  type="button"
                  onClick={stopSession}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-medium rounded-lg bg-red-600 hover:bg-red-700 text-white whitespace-nowrap shrink-0"
                >
                  <MicOff className="w-4 h-4" />
                  {status === 'connecting' ? 'Cancel Connection' : 'Stop Live Translation'}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void startSession()}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-medium rounded-lg bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white whitespace-nowrap shrink-0"
                >
                  <Mic className="w-4 h-4" />
                  Start Live Translation
                </button>
              )}
            </div>
          </div>

          {/* Live Mic Input Meter */}
          <div className="flex items-center gap-3 pt-1">
            <span className="text-xs font-mono text-slate-500 dark:text-slate-400 w-32 shrink-0">
              {status === 'live'
                ? 'Listening (16kHz)'
                : status === 'connecting'
                  ? 'Connecting...'
                  : status === 'error'
                    ? 'Session Error'
                    : 'Microphone Idle'}
            </span>
            <div className="flex-1 h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
              <div
                className={`h-full transition-all duration-100 ${
                  status === 'live' ? 'bg-blue-600 dark:bg-blue-500' : 'bg-slate-400'
                }`}
                style={{ width: `${status === 'live' ? Math.max(4, micLevel) : 0}%` }}
              />
            </div>
            <span className="text-xs font-mono text-slate-500 dark:text-slate-400 shrink-0">
              → {selectedLangObj.name}
            </span>
          </div>

          {errorMsg && (
            <p
              role="alert"
              className="text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded-lg px-3 py-2"
            >
              {errorMsg}
            </p>
          )}
        </div>

        {/* Dual Real-Time Transcript Panels */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1521] flex flex-col min-h-[320px]">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                Original Spoken Audio Transcript
              </span>
              <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                Auto-detect
              </span>
            </div>
            <div className="flex-1 p-4 space-y-2.5 overflow-y-auto max-h-[420px]">
              {inputLines.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  Click &ldquo;Start Live Translation&rdquo; and speak into your microphone. Live
                  input transcription will stream here automatically.
                </p>
              ) : (
                inputLines.map((line) => (
                  <div key={line.id} className="text-sm text-slate-800 dark:text-slate-100 leading-relaxed">
                    <span className="font-mono text-[11px] text-slate-400 mr-2">
                      {line.timestamp}
                    </span>
                    <span>{line.text}</span>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-[#F7F8FA] dark:bg-[#0F1521] flex flex-col min-h-[320px]">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-800 dark:text-slate-200 inline-flex items-center gap-1.5">
                <Languages className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" />
                Translated Output ({selectedLangObj.name})
              </span>
              <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                24kHz PCM Audio
              </span>
            </div>
            <div className="flex-1 p-4 space-y-2.5 overflow-y-auto max-h-[420px]">
              {outputLines.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  Translated speech plays automatically through your speakers while its live text
                  transcript appears here.
                </p>
              ) : (
                outputLines.map((line) => (
                  <div key={line.id} className="text-sm text-slate-900 dark:text-white leading-relaxed">
                    <span className="font-mono text-[11px] text-slate-400 mr-2">
                      {line.timestamp}
                    </span>
                    <span>{line.text}</span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
