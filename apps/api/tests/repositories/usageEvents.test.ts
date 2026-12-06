import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  countQuestionsForUser,
  getGlobalDaily,
  incrementGlobalDaily,
  listUsageByDay,
  recordUsageEvent,
} from "../../src/db/repositories/usageEvents.js";
import { users } from "../../src/db/schema.js";
import { createTestDatabase, type TestDatabase } from "../helpers/testDb.js";

describe("usageEvents repository", () => {
  let testDb: TestDatabase;

  beforeEach(async () => {
    testDb = await createTestDatabase();
  });

  afterEach(async () => {
    await testDb.close();
  });

  async function createUser(email: string): Promise<string> {
    const [row] = await testDb.db
      .insert(users)
      .values({ email })
      .returning({ id: users.id });
    return row.id;
  }

  it("records an event and counts only questions", async () => {
    const userId = await createUser("count@example.com");

    await recordUsageEvent(testDb.db, {
      userId,
      kind: "question",
      provider: "gemini",
      model: "gemini-2.5-flash",
      tokensIn: 1200,
      tokensOut: 180,
      keySource: "server",
    });
    await recordUsageEvent(testDb.db, { userId, kind: "web_search" });
    await recordUsageEvent(testDb.db, { userId, kind: "summary" });

    await expect(countQuestionsForUser(testDb.db, userId)).resolves.toBe(1);
  });

  it("scopes question counts to one user", async () => {
    const a = await createUser("a@example.com");
    const b = await createUser("b@example.com");

    await recordUsageEvent(testDb.db, { userId: a, kind: "question" });
    await recordUsageEvent(testDb.db, { userId: a, kind: "question" });
    await recordUsageEvent(testDb.db, { userId: b, kind: "question" });

    await expect(countQuestionsForUser(testDb.db, a)).resolves.toBe(2);
    await expect(countQuestionsForUser(testDb.db, b)).resolves.toBe(1);
  });

  it("honours the since cutoff", async () => {
    const userId = await createUser("since@example.com");
    const cutoff = new Date(Date.now() + 60_000);

    await recordUsageEvent(testDb.db, { userId, kind: "question" });

    await expect(
      countQuestionsForUser(testDb.db, userId, cutoff),
    ).resolves.toBe(0);
    await expect(
      countQuestionsForUser(testDb.db, userId, new Date(Date.now() - 60_000)),
    ).resolves.toBe(1);
  });

  it("accumulates the daily global counter across calls", async () => {
    const first = await incrementGlobalDaily(testDb.db, "2026-12-05", {
      questions: 2,
      tokens: 900,
    });
    expect(first).toEqual({ day: "2026-12-05", questions: 2, tokens: 900 });

    const second = await incrementGlobalDaily(testDb.db, "2026-12-05", {
      questions: 1,
      tokens: 100,
    });
    expect(second).toEqual({ day: "2026-12-05", questions: 3, tokens: 1000 });

    await expect(getGlobalDaily(testDb.db, "2026-12-05")).resolves.toEqual({
      day: "2026-12-05",
      questions: 3,
      tokens: 1000,
    });
  });

  it("returns null for a day with no usage", async () => {
    await expect(getGlobalDaily(testDb.db, "2020-01-01")).resolves.toBeNull();
  });

  it("lists a date range oldest first", async () => {
    await incrementGlobalDaily(testDb.db, "2026-12-03", { questions: 1 });
    await incrementGlobalDaily(testDb.db, "2026-12-01", { questions: 5 });
    await incrementGlobalDaily(testDb.db, "2026-12-02", { questions: 2 });
    await incrementGlobalDaily(testDb.db, "2026-11-30", { questions: 9 });

    const rows = await listUsageByDay(testDb.db, "2026-12-01", "2026-12-03");

    expect(rows.map((row) => row.day)).toEqual([
      "2026-12-01",
      "2026-12-02",
      "2026-12-03",
    ]);
    expect(rows.map((row) => row.questions)).toEqual([5, 2, 1]);
  });
});
