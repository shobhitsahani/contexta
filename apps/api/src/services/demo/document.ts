import { eq } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import { documentPages, documents } from '../../db/schema.js';

/**
 * A small, self-contained handbook for the no-signup demo.
 *
 * The demo answers from `document_pages` directly (full context), so no
 * embeddings or uploads are needed and the demo costs one model call.
 */
export const DEMO_DOCUMENT_ID = '00000000-0000-4000-8000-000000000001';
export const DEMO_DOCUMENT_NAME = 'Contexta Demo - Employee Handbook.txt';

export const DEMO_PAGES: string[] = [
  `Welcome to Northwind Labs

This handbook explains the working rules at Northwind Labs. It is a fictional document used only to demonstrate Contexta. Nothing here is legal or HR advice.

Working hours
Full-time employees work 37.5 hours per week. Core hours are 10:00 to 15:00 local time, Monday to Thursday. Friday afternoons are reserved for learning, documentation, and team demos. Employees may shift the remaining hours with their manager's approval.

Remote work
Employees may work remotely up to three days per week. Fully remote arrangements need director approval and are reviewed every six months. Remote employees must join team stand-ups by video and keep their calendars current.`,
  `Time off

Annual leave
Full-time employees receive 25 days of paid annual leave each calendar year, plus public holidays. Leave accrues monthly at 2.08 days per month. Up to five unused days may be carried into the next year and must be used by 31 March.

Sick leave
Employees receive 10 paid sick days per year. A medical note is required for absences longer than three consecutive working days. Report sick leave to your manager before 10:00 on the first day of absence.

Parental leave
The company offers 16 weeks of paid parental leave for the primary caregiver and 6 weeks for the secondary caregiver. Leave must be taken within 12 months of the birth or adoption.`,
  `Expenses and equipment

Expenses
Employees may claim reasonable business expenses within 30 days of purchase. Receipts are required for any expense over 20 USD. Meals during business travel are capped at 60 USD per day. Personal upgrades, alcohol, and fines are not reimbursable.

Equipment
Every new employee receives a laptop, a monitor, and a 150 USD home-office budget. Equipment remains company property and must be returned within 14 days of leaving the company. Replacement laptops are provided every four years, or earlier if the device fails.

Learning budget
Each employee has 1,000 USD per year for courses, books, and conferences. Spending above 500 USD needs manager approval. Unused learning budget does not carry over.`,
  `Security, conduct, and leaving

Security
Use the company password manager and enable multi-factor authentication on every work account. Report a suspected security incident within 1 hour to security@northwind.example. Do not store customer data on personal devices. Customer data must be deleted from personal devices within 24 hours of an approved exception ending.

Conduct
Harassment, discrimination, and retaliation are not tolerated. Raise concerns with your manager or the People team. Investigations are confidential to the extent the law allows. Conflicts of interest must be disclosed in writing.

Leaving the company
Employees must give 30 days written notice. During the final two weeks, access to production systems is removed and handover documentation is completed. Final pay includes unused annual leave, subject to the carry-over limit above.`,
];

export interface DemoDocument {
  id: string;
  name: string;
  pages: Array<{ pageNumber: number; text: string }>;
}

function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

/**
 * Creates or refreshes the shared demo document. Safe to call on every boot:
 * the row uses a fixed id and the pages are replaced inside one transaction.
 */
export async function ensureDemoDocument(db: Db): Promise<DemoDocument> {
  const sizeBytes = Buffer.byteLength(DEMO_PAGES.join('\n\n'), 'utf8');
  const tokenEstimate = DEMO_PAGES.reduce(
    (total, page) => total + estimateTokens(page),
    0,
  );

  await db.transaction(async (tx) => {
    await tx
      .insert(documents)
      .values({
        id: DEMO_DOCUMENT_ID,
        userId: null,
        name: DEMO_DOCUMENT_NAME,
        mime: 'text/plain',
        sizeBytes,
        storageKey: 'demo://employee-handbook',
        status: 'ready',
        isDemo: true,
        pageCount: DEMO_PAGES.length,
        extractionMethod: 'text',
        tokenEstimate,
        summaryStatus: 'skipped',
      })
      .onConflictDoUpdate({
        target: documents.id,
        set: {
          name: DEMO_DOCUMENT_NAME,
          status: 'ready',
          isDemo: true,
          pageCount: DEMO_PAGES.length,
          updatedAt: new Date(),
        },
      });

    await tx
      .delete(documentPages)
      .where(eq(documentPages.documentId, DEMO_DOCUMENT_ID));

    await tx.insert(documentPages).values(
      DEMO_PAGES.map((text, index) => ({
        documentId: DEMO_DOCUMENT_ID,
        pageNumber: index + 1,
        text,
        tokenEstimate: estimateTokens(text),
      })),
    );
  });

  return getDemoDocument(db);
}

export async function getDemoDocument(db: Db): Promise<DemoDocument> {
  const rows = await db
    .select({
      id: documents.id,
      name: documents.name,
      status: documents.status,
      isDemo: documents.isDemo,
    })
    .from(documents)
    .where(eq(documents.id, DEMO_DOCUMENT_ID))
    .limit(1);
  const document = rows[0];
  if (!document || !document.isDemo || document.status !== 'ready') {
    throw new Error('Demo document is not available.');
  }

  const pages = await db
    .select({
      pageNumber: documentPages.pageNumber,
      text: documentPages.text,
    })
    .from(documentPages)
    .where(eq(documentPages.documentId, DEMO_DOCUMENT_ID))
    .orderBy(documentPages.pageNumber);

  return {
    id: document.id,
    name: document.name,
    pages,
  };
}
