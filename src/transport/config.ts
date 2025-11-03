// Transport configuration utilities and defaults

import { 
  StdioTransportConfig, 
  HTTPTransportConfig, 
  LogLevel,
  TransportConfig
} from "./interfaces.js";

// Default configurations for different transport types
export const DEFAULT_STDIO_CONFIG: StdioTransportConfig = {
  enabled: true,
  timeout: 30000, // 30 seconds
  encoding: 'utf8',
  bufferSize: 1024 * 1024, // 1MB
  logging: {
    enabled: true,
    level: LogLevel.INFO,
    includeRequestBody: false,
    includeResponseBody: false
  }
};

export const DEFAULT_HTTP_CONFIG: HTTPTransportConfig = {
  enabled: true,
  port: 3000,
  host: "0.0.0.0",
  timeout: 30000, // 30 seconds
  maxConnections: 100,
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
    heartbeatInterval: 30000 // 30 seconds
  },
  rateLimit: {
    enabled: false,
    windowMs: 60000, // 1 minute
    maxRequests: 100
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
    if (config.timeout && config.timeout < 1000) {
      throw new Error(`${transportName}: timeout must be at least 1000ms`);
    }
    
    if (config.maxConnections && config.maxConnections < 1) {
      throw new Error(`${transportName}: maxConnections must be at least 1`);
    }
    
    // HTTP-specific validation
    if ('port' in config) {
      const httpConfig = config as HTTPTransportConfig;
      if (httpConfig.port < 1 || httpConfig.port > 65535) {
        throw new Error(`${transportName}: port must be between 1 and 65535`);
      }
    }
    
    // Stdio-specific validation
    if ('bufferSize' in config) {
      const stdioConfig = config as StdioTransportConfig;
      if (stdioConfig.bufferSize && stdioConfig.bufferSize < 1024) {
        throw new Error(`${transportName}: bufferSize must be at least 1024 bytes`);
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
  STDIO_TIMEOUT: "Stdio operation timeout in milliseconds (default: 30000)",
  STDIO_BUFFER_SIZE: "Stdio buffer size in bytes (default: 1048576)",
  STDIO_ENCODING: "Stdio encoding (default: utf8)",
  
  // HTTP Transport
  HTTP_PORT: "HTTP server port (default: 3000)",
  HTTP_HOST: "HTTP server host (default: 0.0.0.0)",
  HTTP_TIMEOUT: "HTTP operation timeout in milliseconds (default: 30000)",
  HTTP_MAX_CONNECTIONS: "Maximum concurrent HTTP connections (default: 100)",
  
  // CORS
  CORS_ORIGIN: "CORS allowed origins, comma-separated or * (default: *)",
  CORS_METHODS: "CORS allowed methods, comma-separated (default: GET,POST,OPTIONS)",
  CORS_CREDENTIALS: "Enable CORS credentials (default: false)",
  
  // Streaming
  STREAMING_ENABLED: "Enable HTTP streaming support (default: false)",
  STREAMING_HEARTBEAT: "Streaming heartbeat interval in milliseconds (default: 30000)",
  
  // Rate Limiting
  RATE_LIMIT_ENABLED: "Enable HTTP rate limiting (default: false)",
  RATE_LIMIT_WINDOW: "Rate limit window in milliseconds (default: 60000)",
  RATE_LIMIT_MAX: "Maximum requests per window (default: 100)"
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
      port: 3000,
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
        heartbeatInterval: 30000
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
      port: 3000,
      maxConnections: 200,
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
        heartbeatInterval: 60000
      },
      rateLimit: {
        enabled: true,
        windowMs: 60000,
        maxRequests: 100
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
      port: 3000,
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
        heartbeatInterval: 30000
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