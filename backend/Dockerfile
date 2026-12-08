# Subah backend — production image
FROM node:20-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json package-lock.json ./
# Dev dependencies are kept: prisma CLI (migrate deploy) and tsx (seed) run in the container.
RUN npm ci
COPY prisma ./prisma
RUN npx prisma generate
COPY tsconfig.json ./
COPY src ./src
RUN npm run build
ENV NODE_ENV=production
EXPOSE 5001
# Apply pending migrations, then start. Seeding is a separate, manual step.
CMD ["sh", "-c", "npx prisma migrate deploy && node dist/server.js"]
