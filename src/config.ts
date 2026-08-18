import dotenv from 'dotenv';
dotenv.config();

export const PORT = parseInt(process.env.PORT || '3010', 10);
export const LOCAL_LLM_URL = process.env.LOCAL_LLM_URL || 'http://127.0.0.1:1234/v1';
export const DATABASE_URL = process.env.DATABASE_URL || 'postgresql://postgres:postgres@localhost:5432/local_model_benchmarks?schema=public';
export const SANDBOX_TIMEOUT_MS = parseInt(process.env.SANDBOX_TIMEOUT_MS || '1200000', 10);
export const MAX_PARALLEL_TESTS = parseInt(process.env.MAX_PARALLEL_TESTS || '1', 10);

export const TASK_DOMAINS = [
  { id: 'Coding', label: 'Coding & Scripting', icon: 'terminal', weight: 1.0 },
  { id: 'Structured_JSON', label: 'Structured JSON & Tool Calling', icon: 'braces', weight: 1.0 },
  { id: 'Math_Reasoning', label: 'Mathematical & Logical Reasoning', icon: 'cpu', weight: 1.0 },
  { id: 'Instruction_Following', label: 'Instruction Following (IFEval)', icon: 'list-check', weight: 1.0 },
  { id: 'Life_Sciences', label: 'Life Sciences & Biomedical Literature', icon: 'activity', weight: 1.2 },
  { id: 'Knowledge_Graphs', label: 'Knowledge Graphs & Relation Extraction', icon: 'share-2', weight: 1.2 },
  { id: 'RAG_Search', label: 'RAG & Semantic Vector Search', icon: 'database', weight: 1.1 },
  { id: 'Long_Context', label: 'Long Context & Needle Retrieval', icon: 'search', weight: 0.9 },
  { id: 'Vision_Multimodal', label: 'Vision & Multimodal Understanding', icon: 'image', weight: 1.0 },
  { id: 'Fast_Chat', label: 'Speed & Low-Latency Chat', icon: 'zap', weight: 0.8 },
  { id: 'Overall_Balanced', label: 'Overall Capability & Balance', icon: 'award', weight: 1.0 }
] as const;

export type TaskDomainId = typeof TASK_DOMAINS[number]['id'];
