export interface NIAHConfig {
  contextLengthTokens: number; // e.g. 2048, 4096, 8192, 16384
  needleDepthPercent: number;  // e.g. 25, 50, 75, 90
  needleKey: string;           // e.g. "secret code word"
  needleValue: string;         // e.g. "BLUE_PHOENIX_409"
}

export interface NIAHEvaluationResult {
  isPassed: boolean;
  score: number;
  extractedNeedle: string;
  expectedNeedle: string;
  depthTested: number;
  contextLength: number;
  details: string;
}

// Generates high-density technical background filler text to build haystack of target token length
export function generateHaystackText(targetWords: number, needleSentence: string, depthPercent: number): string {
  const fillerParagraphs = [
    "Distributed consensus protocols in partitioned networks require rigorous vector clocks to establish causal consistency across decoupled nodes. High-frequency write buffers flush asynchronously to WAL partitions to maintain durability guarantees while minimizing I/O serialization overhead.",
    "In compiler optimization architectures, static single assignment (SSA) representations facilitate dead code elimination and loop invariant code motion by guaranteeing each variable is assigned exactly once. Register allocation employs graph coloring algorithms over interference graphs.",
    "B-Tree index restructuring on disk pages utilizes copy-on-write page shadowing to maintain ACID compliance without blocking concurrent read operations. Checkpoint logs record page modification sequences across transaction boundaries.",
    "Quantum decoherence in superconducting qubits is mitigated through topological error-correcting surface codes that detect phase-flip and bit-flip errors via non-destructive syndrome measurements across stabilizer grids.",
    "Microservice orchestrators implement circuit-breaker trip mechanisms and adaptive rate limiting with leaky-bucket algorithms to prevent cascading tail-latency spikes across distributed gRPC mesh topographies."
  ];

  let currentWords = 0;
  const paragraphs: string[] = [];
  let needleInserted = false;
  const insertionPoint = Math.floor(targetWords * (depthPercent / 100));

  while (currentWords < targetWords) {
    const p = fillerParagraphs[paragraphs.length % fillerParagraphs.length];
    const pWordCount = p.split(/\s+/).length;

    if (!needleInserted && currentWords >= insertionPoint) {
      paragraphs.push(needleSentence);
      currentWords += needleSentence.split(/\s+/).length;
      needleInserted = true;
    }

    paragraphs.push(p);
    currentWords += pWordCount;
  }

  if (!needleInserted) {
    paragraphs.push(needleSentence);
  }

  return paragraphs.join('\n\n');
}

export function evaluateNIAH(
  generatedResponse: string,
  config: NIAHConfig
): NIAHEvaluationResult {
  const text = (generatedResponse || '').trim();
  const needleVal = config.needleValue.trim().toLowerCase();
  const isPresent = text.toLowerCase().includes(needleVal);

  return {
    isPassed: isPresent,
    score: isPresent ? 100 : 0,
    extractedNeedle: isPresent ? config.needleValue : text.substring(0, 50),
    expectedNeedle: config.needleValue,
    depthTested: config.needleDepthPercent,
    contextLength: config.contextLengthTokens,
    details: isPresent
      ? `Successfully retrieved needle '${config.needleValue}' at ${config.needleDepthPercent}% depth across ~${config.contextLengthTokens} tokens.`
      : `Failed to retrieve needle '${config.needleValue}' from context.`
  };
}
