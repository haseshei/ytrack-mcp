/**
 * Unit tests for logging module
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  LogLevel,
  StructuredLogger,
  createLogger,
  type LogContext,
} from '../../src/logging/index.js';

describe('StructuredLogger', () => {
  let consoleErrorSpy: any;

  beforeEach(() => {
    consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
  });

  describe('Log Level Filtering', () => {
    it('should log ERROR when level is ERROR', () => {
      const logger = new StructuredLogger(LogLevel.ERROR);
      
      logger.error('error message');
      logger.warn('warn message');
      logger.info('info message');
      logger.debug('debug message');

      expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
      const logEntry = JSON.parse(consoleErrorSpy.mock.calls[0][0]);
      expect(logEntry.level).toBe('ERROR');
      expect(logEntry.message).toBe('error message');
    });

    it('should log ERROR and WARN when level is WARN', () => {
      const logger = new StructuredLogger(LogLevel.WARN);
      
      logger.error('error message');
      logger.warn('warn message');
      logger.info('info message');
      logger.debug('debug message');

      expect(consoleErrorSpy).toHaveBeenCalledTimes(2);
      
      const errorLog = JSON.parse(consoleErrorSpy.mock.calls[0][0]);
      expect(errorLog.level).toBe('ERROR');
      
      const warnLog = JSON.parse(consoleErrorSpy.mock.calls[1][0]);
      expect(warnLog.level).toBe('WARN');
    });

    it('should log ERROR, WARN, and INFO when level is INFO', () => {
      const logger = new StructuredLogger(LogLevel.INFO);
      
      logger.error('error message');
      logger.warn('warn message');
      logger.info('info message');
      logger.debug('debug message');

      expect(consoleErrorSpy).toHaveBeenCalledTimes(3);
      
      const levels = consoleErrorSpy.mock.calls.map((call: any) => 
        JSON.parse(call[0]).level
      );
      expect(levels).toEqual(['ERROR', 'WARN', 'INFO']);
    });

    it('should log all levels when level is DEBUG', () => {
      const logger = new StructuredLogger(LogLevel.DEBUG);
      
      logger.error('error message');
      logger.warn('warn message');
      logger.info('info message');
      logger.debug('debug message');

      expect(consoleErrorSpy).toHaveBeenCalledTimes(4);
      
      const levels = consoleErrorSpy.mock.calls.map((call: any) => 
        JSON.parse(call[0]).level
      );
      expect(levels).toEqual(['ERROR', 'WARN', 'INFO', 'DEBUG']);
    });
  });

  describe('Structured Output', () => {
    it('should output valid JSON', () => {
      const logger = new StructuredLogger(LogLevel.INFO);
      
      logger.info('test message');

      expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
      const output = consoleErrorSpy.mock.calls[0][0];
      
      expect(() => JSON.parse(output)).not.toThrow();
    });

    it('should include timestamp in log entry', () => {
      const logger = new StructuredLogger(LogLevel.INFO);
      
      logger.info('test message');

      const logEntry = JSON.parse(consoleErrorSpy.mock.calls[0][0]);
      expect(logEntry.timestamp).toBeDefined();
      expect(new Date(logEntry.timestamp).getTime()).toBeGreaterThan(0);
    });

    it('should include level in log entry', () => {
      const logger = new StructuredLogger(LogLevel.INFO);
      
      logger.info('test message');

      const logEntry = JSON.parse(consoleErrorSpy.mock.calls[0][0]);
      expect(logEntry.level).toBe('INFO');
    });

    it('should include message in log entry', () => {
      const logger = new StructuredLogger(LogLevel.INFO);
      
      logger.info('test message');

      const logEntry = JSON.parse(consoleErrorSpy.mock.calls[0][0]);
      expect(logEntry.message).toBe('test message');
    });
  });

  describe('Context Handling', () => {
    it('should include default context in all log entries', () => {
      const defaultContext: LogContext = {
        component: 'TestComponent',
        environment: 'test',
      };
      const logger = new StructuredLogger(LogLevel.INFO, defaultContext);
      
      logger.info('test message');

      const logEntry = JSON.parse(consoleErrorSpy.mock.calls[0][0]);
      expect(logEntry.component).toBe('TestComponent');
      expect(logEntry.environment).toBe('test');
    });

    it('should merge per-log context with default context', () => {
      const defaultContext: LogContext = {
        component: 'TestComponent',
      };
      const logger = new StructuredLogger(LogLevel.INFO, defaultContext);
      
      logger.info('test message', { operation: 'testOp' });

      const logEntry = JSON.parse(consoleErrorSpy.mock.calls[0][0]);
      expect(logEntry.component).toBe('TestComponent');
      expect(logEntry.operation).toBe('testOp');
    });

    it('should allow per-log context to override default context', () => {
      const defaultContext: LogContext = {
        component: 'TestComponent',
        value: 'default',
      };
      const logger = new StructuredLogger(LogLevel.INFO, defaultContext);
      
      logger.info('test message', { value: 'override' });

      const logEntry = JSON.parse(consoleErrorSpy.mock.calls[0][0]);
      expect(logEntry.value).toBe('override');
    });

    it('should handle context with various data types', () => {
      const logger = new StructuredLogger(LogLevel.INFO);
      
      logger.info('test message', {
        string: 'text',
        number: 42,
        boolean: true,
        array: [1, 2, 3],
        object: { nested: 'value' },
      });

      const logEntry = JSON.parse(consoleErrorSpy.mock.calls[0][0]);
      expect(logEntry.string).toBe('text');
      expect(logEntry.number).toBe(42);
      expect(logEntry.boolean).toBe(true);
      expect(logEntry.array).toEqual([1, 2, 3]);
      expect(logEntry.object).toEqual({ nested: 'value' });
    });
  });

  describe('Log Methods', () => {
    it('should log error messages', () => {
      const logger = new StructuredLogger(LogLevel.ERROR);
      
      logger.error('error occurred');

      const logEntry = JSON.parse(consoleErrorSpy.mock.calls[0][0]);
      expect(logEntry.level).toBe('ERROR');
      expect(logEntry.message).toBe('error occurred');
    });

    it('should log warning messages', () => {
      const logger = new StructuredLogger(LogLevel.WARN);
      
      logger.warn('warning occurred');

      const logEntry = JSON.parse(consoleErrorSpy.mock.calls[0][0]);
      expect(logEntry.level).toBe('WARN');
      expect(logEntry.message).toBe('warning occurred');
    });

    it('should log info messages', () => {
      const logger = new StructuredLogger(LogLevel.INFO);
      
      logger.info('info message');

      const logEntry = JSON.parse(consoleErrorSpy.mock.calls[0][0]);
      expect(logEntry.level).toBe('INFO');
      expect(logEntry.message).toBe('info message');
    });

    it('should log debug messages', () => {
      const logger = new StructuredLogger(LogLevel.DEBUG);
      
      logger.debug('debug message');

      const logEntry = JSON.parse(consoleErrorSpy.mock.calls[0][0]);
      expect(logEntry.level).toBe('DEBUG');
      expect(logEntry.message).toBe('debug message');
    });
  });

  describe('Output to stderr', () => {
    it('should always use console.error for output', () => {
      const consoleLogSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
      const logger = new StructuredLogger(LogLevel.INFO);
      
      logger.info('test message');

      expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
      expect(consoleLogSpy).not.toHaveBeenCalled();
      
      consoleLogSpy.mockRestore();
    });
  });
});

describe('createLogger', () => {
  let consoleErrorSpy: any;

  beforeEach(() => {
    consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
  });

  it('should create logger with component context', () => {
    const logger = createLogger('TestComponent');
    
    logger.info('test message');

    const logEntry = JSON.parse(consoleErrorSpy.mock.calls[0][0]);
    expect(logEntry.component).toBe('TestComponent');
  });

  it('should create logger with default INFO level', () => {
    const logger = createLogger('TestComponent');
    
    logger.info('info message');
    logger.debug('debug message');

    expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
    const logEntry = JSON.parse(consoleErrorSpy.mock.calls[0][0]);
    expect(logEntry.level).toBe('INFO');
  });

  it('should create logger with custom log level', () => {
    const logger = createLogger('TestComponent', LogLevel.DEBUG);
    
    logger.info('info message');
    logger.debug('debug message');

    expect(consoleErrorSpy).toHaveBeenCalledTimes(2);
  });

  it('should return Logger interface', () => {
    const logger = createLogger('TestComponent');
    
    expect(logger.error).toBeDefined();
    expect(logger.warn).toBeDefined();
    expect(logger.info).toBeDefined();
    expect(logger.debug).toBeDefined();
  });
});
