import { EngineSynth, type EngineState, type EngineVoice } from './engineSynth';

/** What an audio worklet provides; the DOM types do not describe it. */
declare const sampleRate: number;
declare class AudioWorkletProcessor {
  readonly port: MessagePort;
}
declare function registerProcessor(name: string, processor: unknown): void;

/** Runs the engine on the browser's sound thread. */
class EngineProcessor extends AudioWorkletProcessor {
  private synth: EngineSynth | null = null;
  private readonly state: EngineState = { rpm: 800, load: 0 };
  private done = false;

  constructor() {
    super();
    this.port.onmessage = ({ data }: MessageEvent) => {
      const m = data as { voice?: EngineVoice; rpm?: number; load?: number; stop?: boolean };
      if (m.voice) this.synth = new EngineSynth(sampleRate, m.voice);
      if (m.rpm !== undefined) this.state.rpm = m.rpm;
      if (m.load !== undefined) this.state.load = m.load;
      if (m.stop) this.done = true;
    };
  }

  process(_: Float32Array[][], outputs: Float32Array[][]): boolean {
    const channel = outputs[0]?.[0];
    if (channel && this.synth) this.synth.process(channel, this.state);
    // False lets the browser clear the processor away.
    return !this.done;
  }
}

registerProcessor('pcm-engine', EngineProcessor);
