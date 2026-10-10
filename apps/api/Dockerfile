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
ARG DATABASE_URL=postgresql://hidata:hidata_local@postgres:5432/hidata?schema=public
ENV DATABASE_URL=$DATABASE_URL
RUN npm run db:generate \
    && npm run build:packages \
    && npm run build --workspace @hidata/api

FROM node:22.11.0-alpine AS runtime
ENV NODE_ENV=production
WORKDIR /workspace

RUN apk add --no-cache libstdc++ \
    && addgroup --system --gid 10001 hidata \
    && adduser --system --uid 10001 --ingroup hidata hidata

COPY --from=builder --chown=hidata:hidata /workspace/node_modules ./node_modules
COPY --from=builder --chown=hidata:hidata /workspace/apps/api/dist ./apps/api/dist
COPY --from=builder --chown=hidata:hidata /workspace/apps/api/package.json ./apps/api/package.json
COPY --from=builder --chown=hidata:hidata /workspace/apps/api/node_modules ./apps/api/node_modules
COPY --from=builder --chown=hidata:hidata /workspace/packages ./packages
COPY --from=builder --chown=hidata:hidata /workspace/package.json ./package.json

USER hidata
EXPOSE 3001
CMD ["node", "apps/api/dist/main.js"]
