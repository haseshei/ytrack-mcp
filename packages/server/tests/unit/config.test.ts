/**
 * Unit tests for configuration module
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  loadConfig,
  validateConfig,
  ConfigurationError,
  LogLevel,
  getConfigValue,
  getNumericConfigValue,
  getBooleanConfigValue,
  TIMEOUTS,
  BUFFER_SIZES,
  LIMITS,
  NETWORK,
  RETRY,
  JSONRPC_ERRORS,
} from '../../src/config/index.js';

describe('Configuration Constants', () => {
  it('should export TIMEOUTS constants', () => {
    expect(TIMEOUTS.DEFAULT_OPERATION).toBe(30000);
    expect(TIMEOUTS.SHUTDOWN).toBe(10000);
    expect(TIMEOUTS.HTTP_SERVER_START).toBe(10000);
    expect(TIMEOUTS.STDOUT_DRAIN).toBe(5000);
    expect(TIMEOUTS.YOUTRACK_API).toBe(30000);
  });

  it('should export BUFFER_SIZES constants', () => {
    expect(BUFFER_SIZES.STDIO_DEFAULT).toBe(1024 * 1024);
    expect(BUFFER_SIZES.STDIO_MAX).toBe(10 * 1024 * 1024);
    expect(BUFFER_SIZES.HTTP_BODY).toBe(2 * 1024 * 1024);
  });

  it('should export LIMITS constants', () => {
    expect(LIMITS.DEFAULT_ISSUE_LIMIT).toBe(50);
    expect(LIMITS.MAX_ISSUE_LIMIT).toBe(200);
    expect(LIMITS.MIN_ISSUE_LIMIT).toBe(1);
    expect(LIMITS.DEFAULT_RECENT_DAYS).toBe(7);
    expect(LIMITS.MAX_RECENT_DAYS).toBe(365);
    expect(LIMITS.TOOLS_LIST_PAGE_SIZE).toBe(100);
  });

  it('should export NETWORK constants', () => {
    expect(NETWORK.DEFAULT_HTTP_PORT).toBe(3000);
    expect(NETWORK.DEFAULT_HTTP_HOST).toBe('0.0.0.0');
    expect(NETWORK.MAX_HTTP_CONNECTIONS).toBe(100);
    expect(NETWORK.HEARTBEAT_INTERVAL).toBe(30000);
  });

  it('should export RETRY constants', () => {
    expect(RETRY.MAX_ATTEMPTS).toBe(3);
    expect(RETRY.INITIAL_DELAY).toBe(1000);
    expect(RETRY.MAX_DELAY).toBe(10000);
    expect(RETRY.BACKOFF_MULTIPLIER).toBe(2);
    expect(RETRY.JITTER_FACTOR).toBe(0.1);
  });

  it('should export JSONRPC_ERRORS constants', () => {
    expect(JSONRPC_ERRORS.PARSE_ERROR).toBe(-32700);
    expect(JSONRPC_ERRORS.INVALID_REQUEST).toBe(-32600);
    expect(JSONRPC_ERRORS.METHOD_NOT_FOUND).toBe(-32601);
    expect(JSONRPC_ERRORS.INVALID_PARAMS).toBe(-32602);
    expect(JSONRPC_ERRORS.INTERNAL_ERROR).toBe(-32603);
    expect(JSONRPC_ERRORS.SERVER_ERROR).toBe(-32000);
  });
});

describe('Configuration Loading', () => {
  let originalEnv: NodeJS.ProcessEnv;

  beforeEach(() => {
    originalEnv = { ...process.env };
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  it('should load configuration with required environment variables', () => {
    process.env.YT_BASE = 'https://youtrack.example.com';
    process.env.YT_TOKEN = 'test-token-123';

    const config = loadConfig();

    expect(config.youtrack.baseUrl).toBe('https://youtrack.example.com');
    expect(config.youtrack.token).toBe('test-token-123');
    expect(config.transports.stdio.enabled).toBe(true);
    expect(config.transports.http.enabled).toBe(false);
    expect(config.logging.level).toBe(LogLevel.INFO);
  });

  it('should remove trailing slash from base URL', () => {
    process.env.YT_BASE = 'https://youtrack.example.com/';
    process.env.YT_TOKEN = 'test-token';

    const config = loadConfig();

    expect(config.youtrack.baseUrl).toBe('https://youtrack.example.com');
  });

  it('should throw error when base URL is missing', () => {
    process.env.YT_TOKEN = 'test-token';
    delete process.env.YT_BASE;
    delete process.env.YOUTRACK_BASE_URL;

    expect(() => loadConfig()).toThrow(ConfigurationError);
    expect(() => loadConfig()).toThrow('YouTrack base URL is required');
  });

  it('should throw error when token is missing', () => {
    process.env.YT_BASE = 'https://youtrack.example.com';
    delete process.env.YT_TOKEN;
    delete process.env.YOUTRACK_TOKEN;

    expect(() => loadConfig()).toThrow(ConfigurationError);
    expect(() => loadConfig()).toThrow('YouTrack token is required');
  });

  it('should configure transports based on MCP_MODE', () => {
    process.env.YT_BASE = 'https://youtrack.example.com';
    process.env.YT_TOKEN = 'test-token';
    process.env.MCP_MODE = 'http';

    const config = loadConfig();

    expect(config.transports.stdio.enabled).toBe(false);
    expect(config.transports.http.enabled).toBe(true);
  });

  it('should enable both transports when MCP_MODE is both', () => {
    process.env.YT_BASE = 'https://youtrack.example.com';
    process.env.YT_TOKEN = 'test-token';
    process.env.MCP_MODE = 'both';

    const config = loadConfig();

    expect(config.transports.stdio.enabled).toBe(true);
    expect(config.transports.http.enabled).toBe(true);
  });

  it('should parse HTTP port from environment', () => {
    process.env.YT_BASE = 'https://youtrack.example.com';
    process.env.YT_TOKEN = 'test-token';
    process.env.HTTP_PORT = '8080';

    const config = loadConfig();

    expect(config.transports.http.port).toBe(8080);
  });

  it('should use default HTTP port when not specified', () => {
    process.env.YT_BASE = 'https://youtrack.example.com';
    process.env.YT_TOKEN = 'test-token';
    delete process.env.HTTP_PORT;

    const config = loadConfig();

    expect(config.transports.http.port).toBe(NETWORK.DEFAULT_HTTP_PORT);
  });

  it('should parse log level from environment', () => {
    process.env.YT_BASE = 'https://youtrack.example.com';
    process.env.YT_TOKEN = 'test-token';
    process.env.LOG_LEVEL = 'DEBUG';

    const config = loadConfig();

    expect(config.logging.level).toBe(LogLevel.DEBUG);
  });

  it('should default to INFO log level for invalid values', () => {
    process.env.YT_BASE = 'https://youtrack.example.com';
    process.env.YT_TOKEN = 'test-token';
    process.env.LOG_LEVEL = 'INVALID';

    const config = loadConfig();

    expect(config.logging.level).toBe(LogLevel.INFO);
  });
});

describe('Configuration Validation', () => {
  it('should validate valid configuration', () => {
    const config = {
      youtrack: {
        baseUrl: 'https://youtrack.example.com',
        token: 'test-token',
      },
      transports: {
        stdio: {
          enabled: true,
          timeout: 30000,
          bufferSize: 1024 * 1024,
        },
        http: {
          enabled: false,
          port: 3000,
          host: '0.0.0.0',
        },
      },
      logging: {
        level: LogLevel.INFO,
      },
      resources: {
        repoRoot: '/path/to/repo',
        docsRoot: '/path/to/docs',
      },
    };

    expect(() => validateConfig(config)).not.toThrow();
  });

  it('should reject invalid YouTrack URL', () => {
    const config = {
      youtrack: {
        baseUrl: 'not-a-valid-url',
        token: 'test-token',
      },
      transports: {
        stdio: { enabled: true, timeout: 30000, bufferSize: 1024 * 1024 },
        http: { enabled: false, port: 3000, host: '0.0.0.0' },
      },
      logging: { level: LogLevel.INFO },
      resources: { repoRoot: '/path', docsRoot: '/path/docs' },
    };

    expect(() => validateConfig(config)).toThrow(ConfigurationError);
    expect(() => validateConfig(config)).toThrow('Invalid YouTrack base URL');
  });

  it('should reject empty token', () => {
    const config = {
      youtrack: {
        baseUrl: 'https://youtrack.example.com',
        token: '   ',
      },
      transports: {
        stdio: { enabled: true, timeout: 30000, bufferSize: 1024 * 1024 },
        http: { enabled: false, port: 3000, host: '0.0.0.0' },
      },
      logging: { level: LogLevel.INFO },
      resources: { repoRoot: '/path', docsRoot: '/path/docs' },
    };

    expect(() => validateConfig(config)).toThrow(ConfigurationError);
    expect(() => validateConfig(config)).toThrow('token cannot be empty');
  });

  it('should reject configuration with no transports enabled', () => {
    const config = {
      youtrack: {
        baseUrl: 'https://youtrack.example.com',
        token: 'test-token',
      },
      transports: {
        stdio: { enabled: false, timeout: 30000, bufferSize: 1024 * 1024 },
        http: { enabled: false, port: 3000, host: '0.0.0.0' },
      },
      logging: { level: LogLevel.INFO },
      resources: { repoRoot: '/path', docsRoot: '/path/docs' },
    };

    expect(() => validateConfig(config)).toThrow(ConfigurationError);
    expect(() => validateConfig(config)).toThrow('At least one transport must be enabled');
  });

  it('should reject invalid HTTP port', () => {
    const config = {
      youtrack: {
        baseUrl: 'https://youtrack.example.com',
        token: 'test-token',
      },
      transports: {
        stdio: { enabled: false, timeout: 30000, bufferSize: 1024 * 1024 },
        http: { enabled: true, port: 70000, host: '0.0.0.0' },
      },
      logging: { level: LogLevel.INFO },
      resources: { repoRoot: '/path', docsRoot: '/path/docs' },
    };

    expect(() => validateConfig(config)).toThrow(ConfigurationError);
    expect(() => validateConfig(config)).toThrow('Invalid HTTP port');
  });

  it('should reject buffer size below minimum', () => {
    const config = {
      youtrack: {
        baseUrl: 'https://youtrack.example.com',
        token: 'test-token',
      },
      transports: {
        stdio: { enabled: true, timeout: 30000, bufferSize: 512 },
        http: { enabled: false, port: 3000, host: '0.0.0.0' },
      },
      logging: { level: LogLevel.INFO },
      resources: { repoRoot: '/path', docsRoot: '/path/docs' },
    };

    expect(() => validateConfig(config)).toThrow(ConfigurationError);
    expect(() => validateConfig(config)).toThrow('Invalid buffer size');
  });

  it('should reject buffer size above maximum', () => {
    const config = {
      youtrack: {
        baseUrl: 'https://youtrack.example.com',
        token: 'test-token',
      },
      transports: {
        stdio: { enabled: true, timeout: 30000, bufferSize: 20 * 1024 * 1024 },
        http: { enabled: false, port: 3000, host: '0.0.0.0' },
      },
      logging: { level: LogLevel.INFO },
      resources: { repoRoot: '/path', docsRoot: '/path/docs' },
    };

    expect(() => validateConfig(config)).toThrow(ConfigurationError);
    expect(() => validateConfig(config)).toThrow('Invalid buffer size');
  });

  it('should reject timeout below minimum', () => {
    const config = {
      youtrack: {
        baseUrl: 'https://youtrack.example.com',
        token: 'test-token',
      },
      transports: {
        stdio: { enabled: true, timeout: 500, bufferSize: 1024 * 1024 },
        http: { enabled: false, port: 3000, host: '0.0.0.0' },
      },
      logging: { level: LogLevel.INFO },
      resources: { repoRoot: '/path', docsRoot: '/path/docs' },
    };

    expect(() => validateConfig(config)).toThrow(ConfigurationError);
    expect(() => validateConfig(config)).toThrow('Invalid timeout');
  });
});

describe('Configuration Helpers', () => {
  let originalEnv: NodeJS.ProcessEnv;

  beforeEach(() => {
    originalEnv = { ...process.env };
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  describe('getConfigValue', () => {
    it('should return environment variable value', () => {
      process.env.TEST_KEY = 'test-value';
      expect(getConfigValue('TEST_KEY', 'default')).toBe('test-value');
    });

    it('should return default when environment variable is not set', () => {
      delete process.env.TEST_KEY;
      expect(getConfigValue('TEST_KEY', 'default')).toBe('default');
    });
  });

  describe('getNumericConfigValue', () => {
    it('should parse numeric environment variable', () => {
      process.env.TEST_NUM = '42';
      expect(getNumericConfigValue('TEST_NUM', 10)).toBe(42);
    });

    it('should return default when environment variable is not set', () => {
      delete process.env.TEST_NUM;
      expect(getNumericConfigValue('TEST_NUM', 10)).toBe(10);
    });

    it('should throw error for invalid numeric value', () => {
      process.env.TEST_NUM = 'not-a-number';
      expect(() => getNumericConfigValue('TEST_NUM', 10)).toThrow(ConfigurationError);
    });

    it('should validate minimum value', () => {
      process.env.TEST_NUM = '5';
      expect(() => getNumericConfigValue('TEST_NUM', 10, 10, 100)).toThrow(ConfigurationError);
    });

    it('should validate maximum value', () => {
      process.env.TEST_NUM = '150';
      expect(() => getNumericConfigValue('TEST_NUM', 10, 1, 100)).toThrow(ConfigurationError);
    });

    it('should accept value within range', () => {
      process.env.TEST_NUM = '50';
      expect(getNumericConfigValue('TEST_NUM', 10, 1, 100)).toBe(50);
    });
  });

  describe('getBooleanConfigValue', () => {
    it('should parse "true" as true', () => {
      process.env.TEST_BOOL = 'true';
      expect(getBooleanConfigValue('TEST_BOOL', false)).toBe(true);
    });

    it('should parse "1" as true', () => {
      process.env.TEST_BOOL = '1';
      expect(getBooleanConfigValue('TEST_BOOL', false)).toBe(true);
    });

    it('should parse "yes" as true', () => {
      process.env.TEST_BOOL = 'yes';
      expect(getBooleanConfigValue('TEST_BOOL', false)).toBe(true);
    });

    it('should parse "false" as false', () => {
      process.env.TEST_BOOL = 'false';
      expect(getBooleanConfigValue('TEST_BOOL', true)).toBe(false);
    });

    it('should parse "0" as false', () => {
      process.env.TEST_BOOL = '0';
      expect(getBooleanConfigValue('TEST_BOOL', true)).toBe(false);
    });

    it('should parse "no" as false', () => {
      process.env.TEST_BOOL = 'no';
      expect(getBooleanConfigValue('TEST_BOOL', true)).toBe(false);
    });

    it('should return default for unrecognized values', () => {
      process.env.TEST_BOOL = 'maybe';
      expect(getBooleanConfigValue('TEST_BOOL', true)).toBe(true);
    });

    it('should return default when environment variable is not set', () => {
      delete process.env.TEST_BOOL;
      expect(getBooleanConfigValue('TEST_BOOL', true)).toBe(true);
    });
  });
});
