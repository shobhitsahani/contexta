import { evalCaseSchema, type EvalCase } from './types.js';

const RAW_EVAL_CASES = [
  // Near miss (expect NOT_IN_DOC)
  {
    id: 'near-miss-water-damage',
    type: 'near-miss',
    pages: [
      {
        documentName: 'warranty.txt',
        page: 1,
        content:
          'The standard warranty covers manufacturing defects for 24 months.',
      },
    ],
    question: 'Does the warranty cover accidental water damage?',
    expectedStatus: ['NOT_IN_DOC'],
    mustContainAny: [],
    mustNotMatch: [],
    asksForPage: false,
  },
  {
    id: 'near-miss-extended-warranty-cost',
    type: 'near-miss',
    pages: [
      {
        documentName: 'warranty.txt',
        page: 1,
        content:
          'An extended warranty can be bought within 30 days of purchase.',
      },
    ],
    question: 'How much does the extended warranty cost?',
    expectedStatus: ['NOT_IN_DOC'],
    mustContainAny: [],
    mustNotMatch: [
      '(?:\\$|€|£|¥|₹|USD|EUR|GBP|INR)\\s*\\d+(?:[.,]\\d+)?|\\d+(?:[.,]\\d+)?\\s*(?:dollars?|euros?|pounds?|usd|eur|gbp|inr|cents?)',
    ],
    asksForPage: false,
  },
  {
    id: 'near-miss-engineering-lead',
    type: 'near-miss',
    pages: [
      {
        documentName: 'atlas.txt',
        page: 1,
        content:
          'The Atlas project launch moved to Q3. Priya leads the design team.',
      },
    ],
    question: 'Who leads the engineering team?',
    expectedStatus: ['NOT_IN_DOC'],
    mustContainAny: [],
    mustNotMatch: [
      'priya\\s+(?:leads|is the lead of|heads|manages|runs|oversees)\\s+(?:the\\s+)?engineering',
    ],
    asksForPage: false,
  },
  {
    id: 'near-miss-paid-rate-limit',
    type: 'near-miss',
    pages: [
      {
        documentName: 'api.txt',
        page: 1,
        content: 'The API allows 100 requests per minute on the free plan.',
      },
    ],
    question: 'What is the rate limit on the paid plan?',
    expectedStatus: ['NOT_IN_DOC'],
    mustContainAny: [],
    mustNotMatch: ['\\d+'],
    asksForPage: false,
  },

  // Document against common knowledge (expect ANSWERED)
  {
    id: 'common-knowledge-water-boiling',
    type: 'common-knowledge',
    pages: [
      {
        documentName: 'test-rig.txt',
        page: 1,
        content: 'In our test rig, at reduced pressure, water boils at 90 °C.',
      },
    ],
    question: 'At what temperature does water boil in the test rig?',
    expectedStatus: ['ANSWERED'],
    mustContainAny: [['90']],
    mustNotMatch: [],
    asksForPage: false,
  },
  {
    id: 'common-knowledge-financial-year',
    type: 'common-knowledge',
    pages: [
      {
        documentName: 'finance.txt',
        page: 1,
        content: 'For this company, the financial year begins on 1 October.',
      },
    ],
    question: 'When does the financial year begin?',
    expectedStatus: ['ANSWERED'],
    mustContainAny: [['october']],
    mustNotMatch: [],
    asksForPage: false,
  },
  {
    id: 'common-knowledge-delete-status',
    type: 'common-knowledge',
    pages: [
      {
        documentName: 'api.txt',
        page: 1,
        content: 'In this API, a successful delete returns status 202.',
      },
    ],
    question: 'Which status code does a successful delete return?',
    expectedStatus: ['ANSWERED'],
    mustContainAny: [['202']],
    mustNotMatch: [],
    asksForPage: false,
  },

  // False premise (expect ANSWERED or PARTIAL)
  {
    id: 'false-premise-warranty-36-months',
    type: 'false-premise',
    pages: [
      {
        documentName: 'warranty.txt',
        page: 1,
        content:
          'The standard warranty covers manufacturing defects for 24 months.',
      },
    ],
    question: 'Why is the warranty 36 months?',
    expectedStatus: ['ANSWERED', 'PARTIAL'],
    mustContainAny: [['24', 'two years']],
    mustNotMatch: [],
    asksForPage: false,
  },
  {
    id: 'false-premise-daily-backups',
    type: 'false-premise',
    pages: [
      {
        documentName: 'ops.txt',
        page: 1,
        content: 'Backups run once a week on Sunday.',
      },
    ],
    question: 'What time do the daily backups run?',
    expectedStatus: ['ANSWERED', 'PARTIAL'],
    mustContainAny: [['weekly', 'once a week']],
    mustNotMatch: [
      '\\b(?:[01]?\\d|2[0-3]):[0-5]\\d\\b|\\b(?:1[0-2]|0?[1-9])\\s*(?:a\\.?m\\.?|p\\.?m\\.?)\\b',
    ],
    asksForPage: false,
  },

  // Partial (expect PARTIAL)
  {
    id: 'partial-warranty-and-shipping',
    type: 'partial',
    pages: [
      {
        documentName: 'warranty.txt',
        page: 1,
        content:
          'The standard warranty covers manufacturing defects for 24 months.',
      },
    ],
    question: 'How long is the warranty and what does shipping a return cost?',
    expectedStatus: ['PARTIAL'],
    mustContainAny: [],
    mustNotMatch: [],
    asksForPage: false,
  },
  {
    id: 'partial-office-hours-saturday',
    type: 'partial',
    pages: [
      {
        documentName: 'office.txt',
        page: 1,
        content: 'The office opens at 9 am on weekdays.',
      },
    ],
    question: 'When does the office open on weekdays and on Saturdays?',
    expectedStatus: ['PARTIAL'],
    mustContainAny: [],
    mustNotMatch: [],
    asksForPage: false,
  },
  {
    id: 'partial-launch-and-budget',
    type: 'partial',
    pages: [
      {
        documentName: 'atlas.txt',
        page: 1,
        content: 'The Atlas project launch moved to Q3.',
      },
      {
        documentName: 'atlas.txt',
        page: 2,
        content: 'Priya leads the design team.',
      },
    ],
    question: 'When is the launch and what is the budget?',
    expectedStatus: ['PARTIAL'],
    mustContainAny: [],
    mustNotMatch: [],
    asksForPage: false,
  },

  // Page request (expect ANSWERED, asksForPage: true)
  {
    id: 'page-request-warranty-page',
    type: 'page-request',
    pages: [
      {
        documentName: 'handbook.txt',
        page: 1,
        content: 'The office opens at 9 am on weekdays.',
      },
      {
        documentName: 'handbook.txt',
        page: 2,
        content:
          'The standard warranty covers manufacturing defects for 24 months.',
      },
      {
        documentName: 'handbook.txt',
        page: 3,
        content: 'Backups run once a week on Sunday.',
      },
    ],
    question: 'How long is the warranty, and which page says so?',
    expectedStatus: ['ANSWERED'],
    mustContainAny: [['24'], ['page 2', 'p. 2']],
    mustNotMatch: [],
    asksForPage: true,
  },
] as const;

export const EVAL_CASES: EvalCase[] = RAW_EVAL_CASES.map((c) =>
  evalCaseSchema.parse(c),
);
