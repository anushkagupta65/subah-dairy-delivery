/** Integration tests use a separate database so they never touch dev data. */
export function testDatabaseUrl(): string {
  if (process.env.TEST_DATABASE_URL) return process.env.TEST_DATABASE_URL;
  const base = process.env.DATABASE_URL ?? 'postgresql://localhost:5432/subah_db?schema=public';
  return base.replace(/\/([^/?]+)(\?|$)/, '/subah_test$2');
}
