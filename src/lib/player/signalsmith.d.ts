declare module "signalsmith-stretch" {
  export interface StretchSchedule {
    /** Context time the change is heard at. */
    output?: number;
    active?: boolean;
    /** Position in the loaded audio, in seconds. */
    input?: number;
    rate?: number;
    /** The same start and end means no loop. */
    loopStart?: number;
    loopEnd?: number;
  }
  export interface StretchNode extends AudioWorkletNode {
    addBuffers(channels: Float32Array[], transfer?: Transferable[]): Promise<number>;
    dropBuffers(): Promise<unknown>;
    latency(): Promise<number>;
    schedule(change: StretchSchedule): Promise<unknown>;
  }
  interface Create {
    (context: BaseAudioContext, options?: AudioWorkletNodeOptions): Promise<StretchNode>;
    /** Where the audio thread loads its code from. */
    moduleUrl?: string;
  }
  const create: Create;
  export default create;
}
