export interface PerformanceMetrics {
  startTime: number;
  firstTokenTime?: number;
  endTime?: number;
  ttftMs: number;               // Time to First Token
  totalLatencyMs: number;       // Total request duration
  promptTokens: number;
  completionTokens: number;
  tokensPerSecond: number;      // TPS = completionTokens / (generationTimeSec)
  interTokenJitterMs?: number;  // Standard deviation of inter-token stream delays
}

export class PerformanceProfiler {
  private startTime: number = 0;
  private firstTokenTime: number = 0;
  private endTime: number = 0;
  private tokenArrivalTimestamps: number[] = [];
  private promptTokens: number = 0;
  private completionTokens: number = 0;

  public start(estimatedPromptTokens: number = 0) {
    this.startTime = Date.now();
    this.firstTokenTime = 0;
    this.endTime = 0;
    this.tokenArrivalTimestamps = [];
    this.promptTokens = estimatedPromptTokens;
    this.completionTokens = 0;
  }

  public onChunk(chunkText: string) {
    const now = Date.now();
    if (this.firstTokenTime === 0) {
      this.firstTokenTime = now;
    }
    this.tokenArrivalTimestamps.push(now);
    // Simple estimation: ~1 token per 4 chars if not specified by API
    this.completionTokens += Math.max(1, Math.round(chunkText.length / 4));
  }

  public setTokenCounts(prompt: number, completion: number) {
    if (prompt > 0) this.promptTokens = prompt;
    if (completion > 0) this.completionTokens = completion;
  }

  public stop(): PerformanceMetrics {
    this.endTime = Date.now();
    const ttftMs = this.firstTokenTime > 0 ? this.firstTokenTime - this.startTime : 0;
    const totalLatencyMs = this.endTime - this.startTime;
    const generationDurationMs = this.firstTokenTime > 0 ? (this.endTime - this.firstTokenTime) : totalLatencyMs;
    const genSec = Math.max(0.01, generationDurationMs / 1000);

    const tokensPerSecond = Number((this.completionTokens / genSec).toFixed(1));

    // Calculate inter-token jitter
    let jitter = 0;
    if (this.tokenArrivalTimestamps.length > 2) {
      const deltas: number[] = [];
      for (let i = 1; i < this.tokenArrivalTimestamps.length; i++) {
        deltas.push(this.tokenArrivalTimestamps[i] - this.tokenArrivalTimestamps[i - 1]);
      }
      const avgDelta = deltas.reduce((a, b) => a + b, 0) / deltas.length;
      const variance = deltas.reduce((a, b) => a + Math.pow(b - avgDelta, 2), 0) / deltas.length;
      jitter = Number(Math.sqrt(variance).toFixed(1));
    }

    return {
      startTime: this.startTime,
      firstTokenTime: this.firstTokenTime,
      endTime: this.endTime,
      ttftMs,
      totalLatencyMs,
      promptTokens: this.promptTokens,
      completionTokens: this.completionTokens,
      tokensPerSecond,
      interTokenJitterMs: jitter
    };
  }
}
