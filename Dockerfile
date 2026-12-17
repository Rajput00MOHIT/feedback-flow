FROM node:22-alpine AS base
WORKDIR /app

# Install dependencies
COPY package.json ./
COPY server/package.json server/package-lock.json* ./server/
COPY client/package.json client/package-lock.json* ./client/
RUN npm --prefix server ci || npm --prefix server install
RUN npm --prefix client ci || npm --prefix client install

# Copy source and build
COPY server ./server
COPY client ./client
RUN npm run build

ENV NODE_ENV=production
ENV PORT=4000
EXPOSE 4000

CMD ["sh", "-c", "npx --prefix server prisma db push --schema=server/prisma/schema.prisma && node server/dist/index.js"]
