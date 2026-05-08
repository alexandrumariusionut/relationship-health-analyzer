import { z } from "zod";

// --- Auth schemas ---
export const RegisterSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8).max(128),
});

export const LoginSchema = z.object({
  email: z.string().email(),
  password: z.string(),
});

// --- Conversation schemas ---
export const CreateConversationSchema = z.object({
  title: z.string().max(200).optional(),
  text: z.string().min(1).max(5_000_000),
  autoDeleteHours: z.coerce.number().positive().optional(),
});

// --- Score category weights used in Pass 2 scoring ---
export const SCORE_WEIGHTS = {
  communication: 0.2,
  respect: 0.25,
  balance: 0.15,
  conflictResolution: 0.2,
  emotionalSafety: 0.2,
} as const;

export type ScoreCategory = keyof typeof SCORE_WEIGHTS;

export interface ScoreBreakdown {
  communication: number;
  respect: number;
  balance: number;
  conflictResolution: number;
  emotionalSafety: number;
}

// --- Computed metrics (calculated locally, no AI) ---
export interface ComputedMetrics {
  messageCountPerSpeaker: Record<string, number>;
  avgMessageLengthPerSpeaker: Record<string, number>;
  responseTimePatterns: { speaker: string; avgSeconds: number }[];
  initiationCountPerSpeaker: Record<string, number>;
  pronounCounts: Record<string, { we: number; i: number; you: number }>;
  questionFrequencyPerSpeaker: Record<string, number>;
  emojiCountPerSpeaker: Record<string, number>;
  nlpFeatures?: any; // NLP analysis result from Python service (optional)
}

// --- Analysis pipeline types ---

/** Pass 1 output: per-chunk tone, behavior, bids, repairs, and flooding analysis */
export interface Pass1Result {
  tones: { speaker: string; tone: string }[];
  behaviors: { type: string; speaker: string; severity: string; evidence: string }[];
  emotionalBids: { speaker: string; type: "toward" | "away" | "against"; quote: string }[];
  repairAttempts: { speaker: string; category: string; successful: boolean; quote: string }[];
  floodingIndicators: { speaker: string; indicator: string; quote: string }[];
}

/** Pass 2 output: synthesized scores, pattern flags, and new assessment fields */
export interface Pass2Result {
  scores: ScoreBreakdown;
  overallScore: number;
  unhealthyFlags: { pattern: string; severity: string; evidence: string[] }[];
  positiveFlags: { pattern: string; strength: string; evidence: string[] }[];
  patterns: { name: string; description: string; frequency: string }[];
  crisisDetected: boolean;
  positiveToNegativeRatio: number;
  communicationBalance: {
    messageRatio: string;
    initiationRatio: string;
    questionRatio: string;
  };
  attachmentIndicators: { speaker: string; style: string; markers: string[] }[];
  nvcScore: number;
  conflictStyles: { speaker: string; style: string; description: string }[];
  demandWithdrawDynamic: string | null;
}

/** Pass 3 output: educational content, suggestions, rewrites, and safety paths */
export interface Pass3Result {
  suggestions: { category: string; suggestion: string; priority: string }[];
  educationalNotes: { topic: string; content: string; resource?: string }[];
  rewrites: { original: string; improved: string; explanation: string }[];
  cycleBreakers: { cycle: string; strategy: string }[];
  culturalNotes: string[];
  strengthsSummary: string;
  safetyPath?: { message: string; resources: string[] };
}

/** Full analysis result combining all passes */
export interface AnalysisResult {
  overallScore: number;
  scoreBreakdown: ScoreBreakdown;
  unhealthyFlags: Pass2Result["unhealthyFlags"];
  positiveFlags: Pass2Result["positiveFlags"];
  patterns: Pass2Result["patterns"];
  suggestions: Pass3Result["suggestions"];
  educationalNotes: Pass3Result["educationalNotes"];
  disclaimer: string;
  crisisResources: string | null;
  // New fields
  positiveToNegativeRatio: number;
  communicationBalance: Pass2Result["communicationBalance"];
  attachmentIndicators: Pass2Result["attachmentIndicators"];
  nvcScore: number;
  conflictStyles: Pass2Result["conflictStyles"];
  demandWithdrawDynamic: string | null;
  emotionalBids: { toward: number; away: number; against: number };
  repairAttempts: { total: number; successful: number; failed: number };
  rewrites: Pass3Result["rewrites"];
  cycleBreakers: Pass3Result["cycleBreakers"];
  culturalNotes: string[];
  strengthsSummary: string;
  safetyPath?: Pass3Result["safetyPath"];
  computedMetrics: ComputedMetrics;
  modelUsed: string;
}

/** Parsed chat message */
export interface ChatMessage {
  timestamp?: string;
  speaker: string;
  text: string;
}

/** JWT payload stored in token */
export interface JwtPayload {
  userId: string;
  email: string;
}

/** Express request augmented with authenticated user */
export interface AuthRequest {
  userId: string;
}
