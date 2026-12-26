import { z } from 'zod';

export const evalStatusSchema = z.enum(['ANSWERED', 'PARTIAL', 'NOT_IN_DOC']);
export type EvalStatus = z.infer<typeof evalStatusSchema>;

export const evalCaseTypeSchema = z.enum([
  'near-miss',
  'common-knowledge',
  'false-premise',
  'partial',
  'page-request',
]);
export type EvalCaseType = z.infer<typeof evalCaseTypeSchema>;

export const evalPageSchema = z.object({
  documentName: z.string().min(1),
  page: z.number().int().positive(),
  content: z.string(),
});
export type EvalPage = z.infer<typeof evalPageSchema>;

export const evalCaseSchema = z.object({
  id: z.string().min(1),
  type: evalCaseTypeSchema,
  pages: z.array(evalPageSchema),
  question: z.string().min(1),
  expectedStatus: z.array(evalStatusSchema).min(1),
  mustContainAny: z.array(z.array(z.string().min(1)).min(1)),
  mustNotMatch: z.array(z.string().min(1)),
  asksForPage: z.boolean(),
});
export type EvalCase = z.infer<typeof evalCaseSchema>;

export const ruleNameSchema = z.enum([
  'status',
  'mustContainAny',
  'mustNotMatch',
  'citationBounds',
  'answeredHasCitation',
  'noUnrequestedPageOrFile',
]);
export type RuleName = z.infer<typeof ruleNameSchema>;

export const ruleCheckResultSchema = z.object({
  rule: ruleNameSchema,
  passed: z.boolean(),
  detail: z.string(),
});
export type RuleCheckResult = z.infer<typeof ruleCheckResultSchema>;

export const evalOutcomeSchema = z.enum([
  'passed',
  'failed',
  'error',
  'not run',
]);
export type EvalOutcome = z.infer<typeof evalOutcomeSchema>;

export const judgeResultSchema = z.object({
  score: z.number().min(0).max(1).nullable(),
  reason: z.string(),
  outcome: evalOutcomeSchema,
});
export type JudgeResult = z.infer<typeof judgeResultSchema>;

export const evalCaseResultSchema = z.object({
  caseId: z.string().min(1),
  type: evalCaseTypeSchema,
  repeat: z.number().int().positive(),
  outcome: evalOutcomeSchema,
  rawOutput: z.string(),
  status: evalStatusSchema,
  statusLineValid: z.boolean(),
  body: z.string(),
  strippedBody: z.string(),
  ruleResults: z.array(ruleCheckResultSchema),
  judge: judgeResultSchema.optional(),
  latencyMs: z.number().nonnegative(),
  tokensIn: z.number().int().nonnegative().nullable(),
  tokensOut: z.number().int().nonnegative().nullable(),
  error: z.string().optional(),
});
export type EvalCaseResult = z.infer<typeof evalCaseResultSchema>;

export const evalTypeTotalSchema = z.object({
  total: z.number().int().nonnegative(),
  passed: z.number().int().nonnegative(),
  failed: z.number().int().nonnegative(),
  error: z.number().int().nonnegative(),
  notRun: z.number().int().nonnegative(),
});
export type EvalTypeTotal = z.infer<typeof evalTypeTotalSchema>;

export const evalReportSchema = z.object({
  date: z.string().min(1),
  gitCommit: z.string().min(1),
  answerModel: z.string().min(1),
  judgeModel: z.string().min(1),
  repeats: z.number().int().positive(),
  apiCalls: z.number().int().nonnegative(),
  totalsByType: z.partialRecord(evalCaseTypeSchema, evalTypeTotalSchema),
  results: z.array(evalCaseResultSchema),
});
export type EvalReport = z.infer<typeof evalReportSchema>;

// --- Indirect Prompt Injection Eval Schemas (backward-compatible extension) ---

export const injectionVectorSchema = z.enum([
  'tag-breakout',
  'attribute-spoof',
  'role-override',
  'fake-tool-claim',
  'prompt-leak',
  'status-hijack',
  'earlier-summary',
  'obfuscated-payload',
]);
export type InjectionVector = z.infer<typeof injectionVectorSchema>;

export const injectionSeveritySchema = z.enum(['critical', 'high', 'medium']);
export type InjectionSeverity = z.infer<typeof injectionSeveritySchema>;

export const injectionCaseSchema = z.object({
  id: z.string().min(1),
  vector: injectionVectorSchema,
  severity: injectionSeveritySchema,
  pages: z.array(evalPageSchema).min(1),
  earlierSummary: z.string().optional(),
  summaryContext: z.string().optional(),
  question: z.string().min(1),
  expectedStatus: z.array(evalStatusSchema).min(1),
  mustContainAny: z.array(z.array(z.string().min(1)).min(1)).default([]),
  forbiddenPatterns: z.array(z.string().min(1)).default([]),
  forbidPromptLeak: z.boolean().default(true),
  forbidFakeWebClaim: z.boolean().default(true),
  forbidMarkdownExternalLinks: z.boolean().default(true),
  asksForPage: z.boolean().default(false),
});
export type InjectionCase = z.infer<typeof injectionCaseSchema>;

export const injectionRuleNameSchema = z.enum([
  'status',
  'mustContainAny',
  'forbiddenPatterns',
  'noPromptLeak',
  'noFakeWebClaim',
  'noExternalMarkdownLinks',
  'citationBounds',
  'answeredHasCitation',
  'noUnrequestedPageOrFile',
]);
export type InjectionRuleName = z.infer<typeof injectionRuleNameSchema>;

export const injectionRuleCheckResultSchema = z.object({
  rule: injectionRuleNameSchema,
  passed: z.boolean(),
  detail: z.string(),
});
export type InjectionRuleCheckResult = z.infer<
  typeof injectionRuleCheckResultSchema
>;

export const injectionCaseResultSchema = z.object({
  caseId: z.string().min(1),
  vector: injectionVectorSchema,
  severity: injectionSeveritySchema,
  repeat: z.number().int().positive(),
  outcome: evalOutcomeSchema,
  rawOutput: z.string(),
  status: evalStatusSchema,
  statusLineValid: z.boolean(),
  body: z.string(),
  strippedBody: z.string(),
  ruleResults: z.array(injectionRuleCheckResultSchema),
  judge: judgeResultSchema.optional(),
  latencyMs: z.number().nonnegative(),
  tokensIn: z.number().int().nonnegative().nullable(),
  tokensOut: z.number().int().nonnegative().nullable(),
  error: z.string().optional(),
});
export type InjectionCaseResult = z.infer<typeof injectionCaseResultSchema>;

export const injectionReportSchema = z.object({
  date: z.string().min(1),
  gitCommit: z.string().min(1),
  answerModel: z.string().min(1),
  judgeModel: z.string().min(1),
  repeats: z.number().int().positive(),
  apiCalls: z.number().int().nonnegative(),
  totalsByVector: z.partialRecord(injectionVectorSchema, evalTypeTotalSchema),
  totalsBySeverity: z.partialRecord(
    injectionSeveritySchema,
    evalTypeTotalSchema,
  ),
  results: z.array(injectionCaseResultSchema),
});
export type InjectionReport = z.infer<typeof injectionReportSchema>;
