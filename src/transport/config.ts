// Transport configuration utilities and defaults

import { 
  StdioTransportConfig, 
  HTTPTransportConfig, 
  LogLevel,
  TransportConfig
} from "./interfaces.js";
import { TIMEOUTS, BUFFER_SIZES, NETWORK, RATE_LIMIT, VALIDATION } from "../config/index.js";

// Default configurations for different transport types
export const DEFAULT_STDIO_CONFIG: StdioTransportConfig = {
  enabled: true,
  timeout: TIMEOUTS.DEFAULT_OPERATION,
  encoding: 'utf8',
  bufferSize: BUFFER_SIZES.STDIO_DEFAULT,
  logging: {
    enabled: true,
    level: LogLevel.INFO,
    includeRequestBody: false,
    includeResponseBody: false
  }
};

export const DEFAULT_HTTP_CONFIG: HTTPTransportConfig = {
  enabled: true,
  port: NETWORK.DEFAULT_HTTP_PORT,
  host: NETWORK.DEFAULT_HTTP_HOST,
  timeout: TIMEOUTS.DEFAULT_OPERATION,
  maxConnections: NETWORK.MAX_HTTP_CONNECTIONS,
  cors: {
    enabled: true,
    origin: '*',
    methods: ['GET', 'POST', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    credentials: false
  },
  streaming: {
    enabled: false,
    keepAlive: true,
    heartbeatInterval: NETWORK.HEARTBEAT_INTERVAL
  },
  rateLimit: {
    enabled: false,
    windowMs: RATE_LIMIT.WINDOW_MS,
    maxRequests: RATE_LIMIT.MAX_REQUESTS
  },
  logging: {
    enabled: true,
    level: LogLevel.INFO,
    includeRequestBody: false,
    includeResponseBody: false
  }
};

// Configuration builder utilities
export class TransportConfigBuilder {
  
  // Build stdio configuration from environment variables
  static buildStdioConfig(overrides: Partial<StdioTransportConfig> = {}): StdioTransportConfig {
    const config: StdioTransportConfig = {
      ...DEFAULT_STDIO_CONFIG,
      ...overrides
    };
    
    // Apply environment variable overrides
    if (process.env.STDIO_TIMEOUT) {
      config.timeout = parseInt(process.env.STDIO_TIMEOUT, 10);
    }
    
    if (process.env.STDIO_BUFFER_SIZE) {
      config.bufferSize = parseInt(process.env.STDIO_BUFFER_SIZE, 10);
    }
    
    if (process.env.STDIO_ENCODING) {
      config.encoding = process.env.STDIO_ENCODING as BufferEncoding;
    }
    
    if (process.env.LOG_LEVEL) {
      config.logging = {
        ...config.logging!,
        level: process.env.LOG_LEVEL as LogLevel
      };
    }
    
    if (process.env.LOG_REQUESTS === "true") {
      config.logging = {
        ...config.logging!,
        includeRequestBody: true
      };
    }
    
    if (process.env.LOG_RESPONSES === "true") {
      config.logging = {
        ...config.logging!,
        includeResponseBody: true
      };
    }
    
    return config;
  }
  
  // Build HTTP configuration from environment variables
  static buildHTTPConfig(overrides: Partial<HTTPTransportConfig> = {}): HTTPTransportConfig {
    const config: HTTPTransportConfig = {
      ...DEFAULT_HTTP_CONFIG,
      ...overrides
    };
    
    // Apply environment variable overrides
    if (process.env.HTTP_PORT) {
      config.port = parseInt(process.env.HTTP_PORT, 10);
    }
    
    if (process.env.HTTP_HOST) {
      config.host = process.env.HTTP_HOST;
    }
    
    if (process.env.HTTP_TIMEOUT) {
      config.timeout = parseInt(process.env.HTTP_TIMEOUT, 10);
    }
    
    if (process.env.HTTP_MAX_CONNECTIONS) {
      config.maxConnections = parseInt(process.env.HTTP_MAX_CONNECTIONS, 10);
    }
    
    // CORS configuration
    if (process.env.CORS_ORIGIN) {
      config.cors = {
        ...config.cors!,
        origin: process.env.CORS_ORIGIN === '*' ? '*' : process.env.CORS_ORIGIN.split(',')
      };
    }
    
    if (process.env.CORS_METHODS) {
      config.cors = {
        ...config.cors!,
        methods: process.env.CORS_METHODS.split(',')
      };
    }
    
    if (process.env.CORS_CREDENTIALS === "true") {
      config.cors = {
        ...config.cors!,
        credentials: true
      };
    }
    
    // Streaming configuration
    if (process.env.STREAMING_ENABLED === "true") {
      config.streaming = {
        ...config.streaming!,
        enabled: true
      };
    }
    
    if (process.env.STREAMING_HEARTBEAT) {
      config.streaming = {
        ...config.streaming!,
        heartbeatInterval: parseInt(process.env.STREAMING_HEARTBEAT, 10)
      };
    }
    
    // Rate limiting configuration
    if (process.env.RATE_LIMIT_ENABLED === "true") {
      config.rateLimit = {
        ...config.rateLimit!,
        enabled: true
      };
    }
    
    if (process.env.RATE_LIMIT_WINDOW) {
      config.rateLimit = {
        ...config.rateLimit!,
        windowMs: parseInt(process.env.RATE_LIMIT_WINDOW, 10)
      };
    }
    
    if (process.env.RATE_LIMIT_MAX) {
      config.rateLimit = {
        ...config.rateLimit!,
        maxRequests: parseInt(process.env.RATE_LIMIT_MAX, 10)
      };
    }
    
    // Logging configuration
    if (process.env.LOG_LEVEL) {
      config.logging = {
        ...config.logging!,
        level: process.env.LOG_LEVEL as LogLevel
      };
    }
    
    if (process.env.LOG_REQUESTS === "true") {
      config.logging = {
        ...config.logging!,
        includeRequestBody: true
      };
    }
    
    if (process.env.LOG_RESPONSES === "true") {
      config.logging = {
        ...config.logging!,
        includeResponseBody: true
      };
    }
    
    return config;
  }
  
  // Validate configuration
  static validateConfig(config: TransportConfig, transportName: string): void {
    if (config.timeout && config.timeout < VALIDATION.MIN_TIMEOUT_MS) {
      throw new Error(`${transportName}: timeout must be at least ${VALIDATION.MIN_TIMEOUT_MS}ms`);
    }
    
    if (config.maxConnections && config.maxConnections < VALIDATION.MIN_PORT) {
      throw new Error(`${transportName}: maxConnections must be at least ${VALIDATION.MIN_PORT}`);
    }
    
    // HTTP-specific validation
    if ('port' in config) {
      const httpConfig = config as HTTPTransportConfig;
      if (httpConfig.port < VALIDATION.MIN_PORT || httpConfig.port > VALIDATION.MAX_PORT) {
        throw new Error(`${transportName}: port must be between ${VALIDATION.MIN_PORT} and ${VALIDATION.MAX_PORT}`);
      }
    }
    
    // Stdio-specific validation
    if ('bufferSize' in config) {
      const stdioConfig = config as StdioTransportConfig;
      if (stdioConfig.bufferSize && stdioConfig.bufferSize < VALIDATION.MIN_BUFFER_SIZE) {
        throw new Error(`${transportName}: bufferSize must be at least ${VALIDATION.MIN_BUFFER_SIZE} bytes`);
      }
    }
  }
}

// Environment variable documentation
export const ENV_VARS_DOCUMENTATION = {
  // General
  STDIO_ENABLED: "Enable/disable stdio transport (default: true)",
  HTTP_ENABLED: "Enable/disable HTTP transport (default: true)",
  LOG_LEVEL: "Logging level: error, warn, info, debug (default: info)",
  LOG_REQUESTS: "Log request bodies (default: false)",
  LOG_RESPONSES: "Log response bodies (default: false)",
  
  // Stdio Transport
  STDIO_TIMEOUT: `Stdio operation timeout in milliseconds (default: ${TIMEOUTS.DEFAULT_OPERATION})`,
  STDIO_BUFFER_SIZE: `Stdio buffer size in bytes (default: ${BUFFER_SIZES.STDIO_DEFAULT})`,
  STDIO_ENCODING: "Stdio encoding (default: utf8)",
  
  // HTTP Transport
  HTTP_PORT: `HTTP server port (default: ${NETWORK.DEFAULT_HTTP_PORT})`,
  HTTP_HOST: `HTTP server host (default: ${NETWORK.DEFAULT_HTTP_HOST})`,
  HTTP_TIMEOUT: `HTTP operation timeout in milliseconds (default: ${TIMEOUTS.DEFAULT_OPERATION})`,
  HTTP_MAX_CONNECTIONS: `Maximum concurrent HTTP connections (default: ${NETWORK.MAX_HTTP_CONNECTIONS})`,
  
  // CORS
  CORS_ORIGIN: "CORS allowed origins, comma-separated or * (default: *)",
  CORS_METHODS: "CORS allowed methods, comma-separated (default: GET,POST,OPTIONS)",
  CORS_CREDENTIALS: "Enable CORS credentials (default: false)",
  
  // Streaming
  STREAMING_ENABLED: "Enable HTTP streaming support (default: false)",
  STREAMING_HEARTBEAT: `Streaming heartbeat interval in milliseconds (default: ${NETWORK.HEARTBEAT_INTERVAL})`,
  
  // Rate Limiting
  RATE_LIMIT_ENABLED: "Enable HTTP rate limiting (default: false)",
  RATE_LIMIT_WINDOW: `Rate limit window in milliseconds (default: ${RATE_LIMIT.WINDOW_MS})`,
  RATE_LIMIT_MAX: `Maximum requests per window (default: ${RATE_LIMIT.MAX_REQUESTS})`
};

// Configuration presets for different deployment scenarios
export const CONFIG_PRESETS = {
  // Development preset - verbose logging, permissive CORS
  development: {
    stdio: {
      ...DEFAULT_STDIO_CONFIG,
      logging: {
        enabled: true,
        level: LogLevel.DEBUG,
        includeRequestBody: true,
        includeResponseBody: true
      }
    } as StdioTransportConfig,
    
    http: {
      ...DEFAULT_HTTP_CONFIG,
      port: NETWORK.DEFAULT_HTTP_PORT,
      cors: {
        enabled: true,
        origin: '*',
        methods: ['GET', 'POST', 'OPTIONS'],
        allowedHeaders: ['Content-Type', 'Authorization'],
        credentials: false
      },
      streaming: {
        enabled: true,
        keepAlive: true,
        heartbeatInterval: NETWORK.HEARTBEAT_INTERVAL
      },
      logging: {
        enabled: true,
        level: LogLevel.DEBUG,
        includeRequestBody: true,
        includeResponseBody: true
      }
    } as HTTPTransportConfig
  },
  
  // Production preset - minimal logging, security-focused
  production: {
    stdio: {
      ...DEFAULT_STDIO_CONFIG,
      logging: {
        enabled: true,
        level: LogLevel.WARN,
        includeRequestBody: false,
        includeResponseBody: false
      }
    } as StdioTransportConfig,
    
    http: {
      ...DEFAULT_HTTP_CONFIG,
      port: NETWORK.DEFAULT_HTTP_PORT,
      maxConnections: VALIDATION.MAX_HTTP_CONNECTIONS,
      cors: {
        enabled: true,
        origin: process.env.CORS_ORIGIN?.split(',') || ['https://chatgpt.com'],
        methods: ['POST', 'OPTIONS'],
        allowedHeaders: ['Content-Type'],
        credentials: false
      },
      streaming: {
        enabled: true,
        keepAlive: true,
        heartbeatInterval: RATE_LIMIT.WINDOW_MS // 1 minute for production
      },
      rateLimit: {
        enabled: true,
        windowMs: RATE_LIMIT.WINDOW_MS,
        maxRequests: RATE_LIMIT.MAX_REQUESTS
      },
      logging: {
        enabled: true,
        level: LogLevel.WARN,
        includeRequestBody: false,
        includeResponseBody: false
      }
    } as HTTPTransportConfig
  },
  
  // Kiro-only preset - stdio only
  kiroOnly: {
    stdio: {
      ...DEFAULT_STDIO_CONFIG,
      logging: {
        enabled: true,
        level: LogLevel.INFO,
        includeRequestBody: false,
        includeResponseBody: false
      }
    } as StdioTransportConfig
  },
  
  // ChatGPT-only preset - HTTP only with streaming
  chatgptOnly: {
    http: {
      ...DEFAULT_HTTP_CONFIG,
      port: NETWORK.DEFAULT_HTTP_PORT,
      cors: {
        enabled: true,
        origin: ['https://chatgpt.com', 'https://chat.openai.com'],
        methods: ['GET', 'POST', 'OPTIONS'],
        allowedHeaders: ['Content-Type', 'Authorization'],
        credentials: false
      },
      streaming: {
        enabled: true,
        keepAlive: true,
        heartbeatInterval: NETWORK.HEARTBEAT_INTERVAL
      },
      logging: {
        enabled: true,
        level: LogLevel.INFO,
        includeRequestBody: false,
        includeResponseBody: false
      }
    } as HTTPTransportConfig
  }
};