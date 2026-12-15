/**
 * Browser-side AssemblyAI v3 Streaming Speech-to-Text client.
 * Captures microphone audio, downsamples to 16 kHz PCM16 mono, and streams
 * binary frames over WebSocket using a short-lived server-issued token.
 */

export interface VoiceStreamCallbacks {
  onTranscript: (text: string, isFinal: boolean) => void;
  onError: (message: string) => void;
  onClose?: (elapsedSeconds: number) => void;
}

export interface VoiceStreamSession {
  stop: () => Promise<number>;
}

const TARGET_SAMPLE_RATE = 16000;

export function downsampleToPcm16(
  input: Float32Array,
  inputSampleRate: number,
  targetSampleRate = TARGET_SAMPLE_RATE,
): Int16Array {
  if (inputSampleRate === targetSampleRate) {
    const out = new Int16Array(input.length);
    for (let i = 0; i < input.length; i++) {
      const s = Math.max(-1, Math.min(1, input[i] ?? 0));
      out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
    }
    return out;
  }

  const ratio = inputSampleRate / targetSampleRate;
  const newLength = Math.max(1, Math.floor(input.length / ratio));
  const out = new Int16Array(newLength);
  for (let i = 0; i < newLength; i++) {
    const start = Math.floor(i * ratio);
    const end = Math.min(input.length, Math.floor((i + 1) * ratio));
    let sum = 0;
    let count = 0;
    for (let j = start; j < end; j++) {
      sum += input[j] ?? 0;
      count += 1;
    }
    const avg = count > 0 ? sum / count : 0;
    const clamped = Math.max(-1, Math.min(1, avg));
    out[i] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
  }
  return out;
}

export async function startAssemblyAIVoiceStream(
  token: string,
  callbacks: VoiceStreamCallbacks,
): Promise<VoiceStreamSession> {
  if (
    typeof navigator === "undefined" ||
    !navigator.mediaDevices?.getUserMedia
  ) {
    throw new Error("Microphone capture is not supported in this browser.");
  }

  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      channelCount: 1,
      echoCancellation: true,
      noiseSuppression: true,
    },
  });

  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext })
      .webkitAudioContext;
  const audioCtx = new AudioCtx({ sampleRate: TARGET_SAMPLE_RATE });
  if (audioCtx.state === "suspended") {
    await audioCtx.resume().catch(() => {});
  }
  const source = audioCtx.createMediaStreamSource(stream);
  const processor = audioCtx.createScriptProcessor(4096, 1, 1);

  const wsUrl = `wss://streaming.assemblyai.com/v3/ws?token=${encodeURIComponent(token)}&sample_rate=${TARGET_SAMPLE_RATE}&speech_model=assemblyai-stt-3-7-realtime`;
  const ws = new WebSocket(wsUrl);
  ws.binaryType = "arraybuffer";

  const startedAt = Date.now();
  let stopped = false;

  const cleanup = async (): Promise<number> => {
    if (stopped) {
      return Math.max(1, Math.round((Date.now() - startedAt) / 1000));
    }
    stopped = true;
    const elapsedSeconds = Math.max(
      1,
      Math.round((Date.now() - startedAt) / 1000),
    );
    try {
      processor.disconnect();
      source.disconnect();
    } catch {
      // ignore
    }
    stream.getTracks().forEach((track) => track.stop());
    if (audioCtx.state !== "closed") {
      await audioCtx.close().catch(() => {});
    }
    if (ws.readyState === WebSocket.OPEN) {
      try {
        ws.send(JSON.stringify({ type: "Terminate" }));
      } catch {
        // ignore
      }
      ws.close();
    } else if (ws.readyState === WebSocket.CONNECTING) {
      ws.close();
    }
    return elapsedSeconds;
  };

  await new Promise<void>((resolve, reject) => {
    ws.onopen = () => {
      source.connect(processor);
      processor.connect(audioCtx.destination);
      resolve();
    };
    ws.onerror = () => {
      void cleanup();
      reject(new Error("Could not connect to AssemblyAI streaming service."));
    };
  });

  processor.onaudioprocess = (event) => {
    if (stopped || ws.readyState !== WebSocket.OPEN) return;
    const input = event.inputBuffer.getChannelData(0);
    const pcm16 = downsampleToPcm16(input, audioCtx.sampleRate);
    ws.send(pcm16.buffer);
  };

  ws.onmessage = (event) => {
    try {
      const msg = JSON.parse(String(event.data)) as {
        type?: string;
        transcript?: string;
        end_of_turn?: boolean;
        error?: string;
      };
      if (msg.error) {
        callbacks.onError(msg.error);
        return;
      }
      if (typeof msg.transcript === "string" && msg.transcript.length > 0) {
        callbacks.onTranscript(msg.transcript, Boolean(msg.end_of_turn));
      }
    } catch {
      // ignore malformed frames
    }
  };

  ws.onclose = (event) => {
    if (!stopped) {
      if (event.code !== 1000 && event.reason) {
        callbacks.onError(event.reason);
      }
      void cleanup().then((elapsed) => {
        callbacks.onClose?.(elapsed);
      });
    }
  };

  return {
    stop: cleanup,
  };
}
