import { app } from './app';
import { env } from './config/env';
import { prisma } from './database/prisma';
import { startScheduler } from './jobs/scheduler';

export { app };

if (require.main === module) {
  const server = app.listen(env.PORT, () => {
    console.log(`Subah backend listening on port ${env.PORT} (${env.NODE_ENV})`);
  });
  const timer = env.ENABLE_JOBS ? startScheduler() : null;

  const shutdown = async (signal: string) => {
    console.log(`Received ${signal}, shutting down gracefully...`);
    if (timer) clearInterval(timer);
    server.close(async () => {
      await prisma.$disconnect();
      process.exit(0);
    });
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}
