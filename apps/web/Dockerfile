FROM node:22.11.0-alpine AS dependencies
WORKDIR /workspace

RUN apk add --no-cache g++ make python3

COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json
COPY packages/config/package.json packages/config/package.json
COPY packages/database/package.json packages/database/package.json
COPY packages/types/package.json packages/types/package.json
COPY packages/ui/package.json packages/ui/package.json
COPY packages/validation/package.json packages/validation/package.json
RUN npm ci

FROM dependencies AS builder
WORKDIR /workspace
COPY . .
ARG NEXT_PUBLIC_API_URL=http://localhost:3001/api
ARG NEXT_PUBLIC_APP_ENV=production
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL
ENV NEXT_PUBLIC_APP_ENV=$NEXT_PUBLIC_APP_ENV
RUN npm run build:packages \
    && npm run build --workspace @hidata/web

FROM node:22.11.0-alpine AS runtime
ENV NODE_ENV=production \
    HOSTNAME=0.0.0.0 \
    PORT=3000
WORKDIR /workspace

RUN addgroup --system --gid 10001 hidata \
    && adduser --system --uid 10001 --ingroup hidata hidata

COPY --from=builder --chown=hidata:hidata /workspace/apps/web/.next/standalone ./
COPY --from=builder --chown=hidata:hidata /workspace/apps/web/.next/static ./apps/web/.next/static
COPY --from=builder --chown=hidata:hidata /workspace/apps/web/public ./apps/web/public

USER hidata
EXPOSE 3000
CMD ["node", "apps/web/server.js"]
