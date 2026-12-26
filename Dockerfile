FROM node:22-slim
ARG PRISMA_SCHEMA=prisma/schema.prisma
ENV PRISMA_SCHEMA=${PRISMA_SCHEMA}
RUN apt-get update && apt-get install -y openssl ca-certificates
WORKDIR /app
COPY package.json ./
RUN npm install
COPY . .
RUN npx prisma generate --schema ${PRISMA_SCHEMA}
CMD ["npm","run","api"]
