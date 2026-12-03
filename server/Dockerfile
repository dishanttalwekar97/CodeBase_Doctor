FROM node:20-alpine

WORKDIR /app/server

# Install git (required by simple-git for cloning repositories) and OpenSSL (required by Prisma)
RUN apk add --no-cache git openssl

COPY package*.json ./
RUN npm install

COPY prisma ./prisma
RUN npx prisma generate

COPY tsconfig.json ./
COPY src ./src
RUN npm run build

ENV NODE_ENV=production
ENV PORT=5000

EXPOSE 5000

CMD ["sh", "-c", "npx prisma db push --skip-generate && node dist/index.js"]
