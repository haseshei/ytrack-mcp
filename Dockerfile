FROM node:20-alpine

WORKDIR /app

# Copy package files
COPY package.json package-lock.json* ./

# Install all dependencies (including dev dependencies for build)
RUN npm ci

# Copy source and build
COPY tsconfig.json ./
COPY src ./src
RUN npm run build

# Remove dev dependencies after build
RUN npm prune --production

# Create resource directories
RUN mkdir -p /data/repo /data/docs

# Environment variables
ENV NODE_ENV=production
ENV STDIO_ENABLED=false
ENV HTTP_ENABLED=true
ENV HTTP_PORT=3333

# Expose port
EXPOSE 3333

# Start server
CMD ["node", "dist/mcp-multi-transport-server.js"]
