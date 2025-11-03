FROM node:20-alpine

WORKDIR /app

# Copy package files
COPY package.json package-lock.json* ./

# Install dependencies
RUN npm ci --only=production

# Copy source and build
COPY tsconfig.json ./
COPY src ./src
RUN npm run build

# Create resource directories
RUN mkdir -p /data/repo /data/docs

# Environment variables
ENV NODE_ENV=production
ENV MCP_MODE=multi
ENV HTTP_PORT=3333

# Expose port
EXPOSE 3333

# Start server
CMD ["node", "dist/mcp-multi-transport-server.js"]
