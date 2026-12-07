import cors from 'cors';
import express, { type Request, type Response } from 'express';
import { env } from './config/env';
import { checkDatabaseConnection, prisma } from './database/prisma';
import { errorHandler, notFoundHandler } from './middleware/errorHandler';

export const app = express();

app.use(
  cors({
    origin: env.CORS_ORIGIN.split(',').map((origin) => origin.trim()),
    credentials: true,
  })
);
app.use(express.json());

app.get('/api/health', async (_req: Request, res: Response) => {
  const databaseStatus = await checkDatabaseConnection();

  res.status(200).json({
    status: 'ok',
    service: 'subah-backend',
    environment: env.NODE_ENV,
    database: databaseStatus,
    timestamp: new Date().toISOString(),
  });
});

app.use(notFoundHandler);
app.use(errorHandler);

if (require.main === module) {
  const server = app.listen(env.PORT, () => {
    console.log(`Subah backend listening on port ${env.PORT} (${env.NODE_ENV})`);
  });

  const shutdown = async (signal: string) => {
    console.log(`Received ${signal}, shutting down gracefully...`);
    server.close(async () => {
      await prisma.$disconnect();
      process.exit(0);
    });
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}
