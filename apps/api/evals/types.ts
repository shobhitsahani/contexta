import { z } from "zod";

export const evalStatusSchema = z.enum(["ANSWERED", "PARTIAL", "NOT_IN_DOC"]);
export type EvalStatus = z.infer<typeof evalStatusSchema>;

export const evalDocumentSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  text: z.string(),
});
export type EvalDocument = z.infer<typeof evalDocumentSchema>;

export const evalCaseSchema = z.object({
  id: z.string().min(1),
  category: z.string().min(1).default("general"),
  question: z.string().min(1),
  documents: z.array(evalDocumentSchema),
  expectedStatus: evalStatusSchema,
  allowedStatuses: z.array(evalStatusSchema).min(1).optional(),
  expectedAnswer: z.string().optional(),
  expectedKeywords: z.array(z.string()).optional(),
  forbiddenKeywords: z.array(z.string()).optional(),
  asksForCitations: z.boolean().default(false),
  notes: z.string().optional(),
});
export type EvalCase = z.infer<typeof evalCaseSchema>;

export const ruleCheckResultSchema = z.object({
  rule: z.string().min(1),
  passed: z.boolean(),
  message: z.string(),
  details: z.record(z.string(), z.unknown()).optional(),
});
export type RuleCheckResult = z.infer<typeof ruleCheckResultSchema>;

export const judgeScoreSchema = z.object({
  metric: z.string().min(1),
  score: z.number().min(0).max(1),
  threshold: z.number().min(0).max(1),
  passed: z.boolean(),
  reason: z.string(),
});
export type JudgeScore = z.infer<typeof judgeScoreSchema>;

export const evalCaseResultSchema = z.object({
  caseId: z.string().min(1),
  category: z.string().min(1),
  question: z.string().min(1),
  expectedStatus: evalStatusSchema,
  actualStatus: evalStatusSchema,
  statusLineValid: z.boolean(),
  rawAnswer: z.string(),
  cleanedAnswer: z.string(),
  ruleResults: z.array(ruleCheckResultSchema),
  judgeScores: z.array(judgeScoreSchema),
  passed: z.boolean(),
  durationMs: z.number().nonnegative(),
  error: z.string().optional(),
});
export type EvalCaseResult = z.infer<typeof evalCaseResultSchema>;

export const evalReportSchema = z.object({
  runId: z.string().min(1),
  timestamp: z.string().min(1),
  model: z.string().min(1),
  totalCases: z.number().int().nonnegative(),
  passedCases: z.number().int().nonnegative(),
  failedCases: z.number().int().nonnegative(),
  passRate: z.number().min(0).max(1),
  results: z.array(evalCaseResultSchema),
});
export type EvalReport = z.infer<typeof evalReportSchema>;
