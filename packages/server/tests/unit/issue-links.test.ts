/**
 * Unit tests for issue-links module
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createLink, validateIssueIds, resolveReferences, type LinkDirection } from '../../src/youtrack/issue-links.js';
import { MCPError, ErrorType } from '../../src/error-handling.js';

// Mock the YouTrack client
vi.mock('../../src/youtrack/client.js', () => {
  const mockClient = {
    request: vi.fn()
  };
  
  return {
    getYouTrackClient: vi.fn(() => mockClient)
  };
});

// Mock the logger
vi.mock('../../src/logging/logger.js', () => ({
  createLogger: vi.fn(() => ({
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn()
  })),
  LogLevel: {
    DEBUG: 'DEBUG',
    INFO: 'INFO',
    WARN: 'WARN',
    ERROR: 'ERROR'
  }
}));

describe('issue-links module', () => {
  let mockClient: any;

  beforeEach(async () => {
    // Reset all mocks before each test
    vi.clearAllMocks();
    
    // Get the mocked client
    const { getYouTrackClient } = await import('../../src/youtrack/client.js');
    mockClient = getYouTrackClient();
  });

  describe('createLink', () => {
    it('should create a subtask link using commands API', async () => {
      // Mock issue lookups
      mockClient.request
        .mockResolvedValueOnce({ id: '2-123', idReadable: 'TH-123' }) // from issue
        .mockResolvedValueOnce({ id: '2-456', idReadable: 'TH-456' }) // to issue
        .mockResolvedValueOnce({}); // commands API success

      await createLink('TH-123', 'TH-456', 'Subtask', 'outward');

      expect(mockClient.request).toHaveBeenCalledTimes(3);
      
      // Verify commands API call
      const commandsCall = mockClient.request.mock.calls[2];
      expect(commandsCall[0]).toBe('/api/commands');
      expect(commandsCall[1].method).toBe('POST');
      expect(commandsCall[1].body.query).toBe('subtask of TH-456');
      expect(commandsCall[1].body.issues).toEqual([{ idReadable: 'TH-123' }]);
    });

    it('should create a depends link using commands API', async () => {
      mockClient.request
        .mockResolvedValueOnce({ id: '2-123', idReadable: 'TH-123' })
        .mockResolvedValueOnce({ id: '2-456', idReadable: 'TH-456' })
        .mockResolvedValueOnce({});

      await createLink('TH-123', 'TH-456', 'Depends', 'outward');

      const commandsCall = mockClient.request.mock.calls[2];
      expect(commandsCall[1].body.query).toBe('depends on TH-456');
    });

    it('should create a relates link using commands API', async () => {
      mockClient.request
        .mockResolvedValueOnce({ id: '2-123', idReadable: 'TH-123' })
        .mockResolvedValueOnce({ id: '2-456', idReadable: 'TH-456' })
        .mockResolvedValueOnce({});

      await createLink('TH-123', 'TH-456', 'Relates', 'outward');

      const commandsCall = mockClient.request.mock.calls[2];
      expect(commandsCall[1].body.query).toBe('relates to TH-456');
    });

    it('should create a duplicates link using commands API', async () => {
      mockClient.request
        .mockResolvedValueOnce({ id: '2-123', idReadable: 'TH-123' })
        .mockResolvedValueOnce({ id: '2-456', idReadable: 'TH-456' })
        .mockResolvedValueOnce({});

      await createLink('TH-123', 'TH-456', 'Duplicates', 'outward');

      const commandsCall = mockClient.request.mock.calls[2];
      expect(commandsCall[1].body.query).toBe('duplicates TH-456');
    });

    it('should handle inward direction for subtask links', async () => {
      mockClient.request
        .mockResolvedValueOnce({ id: '2-123', idReadable: 'TH-123' })
        .mockResolvedValueOnce({ id: '2-456', idReadable: 'TH-456' })
        .mockResolvedValueOnce({});

      await createLink('TH-123', 'TH-456', 'Subtask', 'inward');

      const commandsCall = mockClient.request.mock.calls[2];
      expect(commandsCall[1].body.query).toBe('parent for TH-456');
    });

    it('should handle inward direction for depends links', async () => {
      mockClient.request
        .mockResolvedValueOnce({ id: '2-123', idReadable: 'TH-123' })
        .mockResolvedValueOnce({ id: '2-456', idReadable: 'TH-456' })
        .mockResolvedValueOnce({});

      await createLink('TH-123', 'TH-456', 'Depends', 'inward');

      const commandsCall = mockClient.request.mock.calls[2];
      expect(commandsCall[1].body.query).toBe('is required for TH-456');
    });

    it('should fallback to links API when commands API fails', async () => {
      mockClient.request
        .mockResolvedValueOnce({ id: '2-123', idReadable: 'TH-123' })
        .mockResolvedValueOnce({ id: '2-456', idReadable: 'TH-456' })
        .mockRejectedValueOnce(new Error('Commands API failed')) // commands API fails
        .mockResolvedValueOnce({}); // links API succeeds

      await createLink('TH-123', 'TH-456', 'Subtask', 'outward');

      expect(mockClient.request).toHaveBeenCalledTimes(4);
      
      // Verify links API call — body is an array of link objects (Bug 5 fix)
      const linksCall = mockClient.request.mock.calls[3];
      expect(linksCall[0]).toBe('/api/issues/2-123/links');
      expect(linksCall[1].method).toBe('POST');
      expect(linksCall[1].body[0].linkType).toEqual({ name: 'Subtask' });
      expect(linksCall[1].body[0].issues).toEqual([{ id: '2-456' }]);
    });

    it('should use correct issue IDs in links API for outward direction', async () => {
      mockClient.request
        .mockResolvedValueOnce({ id: '2-123', idReadable: 'TH-123' })
        .mockResolvedValueOnce({ id: '2-456', idReadable: 'TH-456' })
        .mockRejectedValueOnce(new Error('Commands API failed'))
        .mockResolvedValueOnce({});

      await createLink('TH-123', 'TH-456', 'Subtask', 'outward');

      // body is an array — access first element
      const linksCall = mockClient.request.mock.calls[3];
      expect(linksCall[0]).toBe('/api/issues/2-123/links');
      expect(linksCall[1].body[0].issues).toEqual([{ id: '2-456' }]);
    });

    it('should use correct issue IDs in links API for inward direction', async () => {
      mockClient.request
        .mockResolvedValueOnce({ id: '2-123', idReadable: 'TH-123' })
        .mockResolvedValueOnce({ id: '2-456', idReadable: 'TH-456' })
        .mockRejectedValueOnce(new Error('Commands API failed'))
        .mockResolvedValueOnce({});

      await createLink('TH-123', 'TH-456', 'Subtask', 'inward');

      // inward: base = toIssueId ('2-456'), linked = fromIssueId ('2-123')
      // body is an array
      const linksCall = mockClient.request.mock.calls[3];
      expect(linksCall[0]).toBe('/api/issues/2-456/links');
      expect(linksCall[1].body[0].issues).toEqual([{ id: '2-123' }]);
    });

    it('should throw MCPError when from issue does not exist', async () => {
      mockClient.request.mockRejectedValueOnce(new Error('Issue not found'));

      await expect(createLink('TH-999', 'TH-456', 'Subtask')).rejects.toThrow(MCPError);
      await expect(createLink('TH-999', 'TH-456', 'Subtask')).rejects.toThrow('Issue not found: TH-999');
    });

    it('should throw MCPError when to issue does not exist', async () => {
      mockClient.request
        .mockResolvedValueOnce({ id: '2-123', idReadable: 'TH-123' })
        .mockRejectedValueOnce(new Error('Issue not found'));

      const error = await createLink('TH-123', 'TH-999', 'Subtask').catch(e => e);
      
      expect(error).toBeInstanceOf(MCPError);
      expect(error.message).toContain('Issue not found: TH-999');
    });

    it('should throw MCPError when both APIs fail', async () => {
      mockClient.request
        .mockResolvedValueOnce({ id: '2-123', idReadable: 'TH-123' })
        .mockResolvedValueOnce({ id: '2-456', idReadable: 'TH-456' })
        .mockRejectedValueOnce(new Error('Commands API failed'))
        .mockRejectedValueOnce(new Error('Links API failed'));

      await expect(createLink('TH-123', 'TH-456', 'Subtask')).rejects.toThrow(MCPError);
    });

    it('should handle custom link types', async () => {
      mockClient.request
        .mockResolvedValueOnce({ id: '2-123', idReadable: 'TH-123' })
        .mockResolvedValueOnce({ id: '2-456', idReadable: 'TH-456' })
        .mockResolvedValueOnce({});

      await createLink('TH-123', 'TH-456', 'CustomLinkType', 'outward');

      const commandsCall = mockClient.request.mock.calls[2];
      expect(commandsCall[1].body.query).toBe('CustomLinkType TH-456');
    });
  });

  describe('validateIssueIds', () => {
    it('should return all valid IDs when all issues exist', async () => {
      mockClient.request
        .mockResolvedValueOnce({ id: '2-123' })
        .mockResolvedValueOnce({ id: '2-456' })
        .mockResolvedValueOnce({ id: '2-789' });

      const result = await validateIssueIds(['TH-123', 'TH-456', 'TH-789']);

      expect(result.valid).toEqual(['TH-123', 'TH-456', 'TH-789']);
      expect(result.invalid).toEqual([]);
      expect(mockClient.request).toHaveBeenCalledTimes(3);
    });

    it('should return invalid IDs when some issues do not exist', async () => {
      mockClient.request
        .mockResolvedValueOnce({ id: '2-123' })
        .mockRejectedValueOnce(new Error('Not found'))
        .mockResolvedValueOnce({ id: '2-789' });

      const result = await validateIssueIds(['TH-123', 'TH-456', 'TH-789']);

      expect(result.valid).toEqual(['TH-123', 'TH-789']);
      expect(result.invalid).toEqual(['TH-456']);
    });

    it('should return all invalid when no issues exist', async () => {
      mockClient.request
        .mockRejectedValueOnce(new Error('Not found'))
        .mockRejectedValueOnce(new Error('Not found'))
        .mockRejectedValueOnce(new Error('Not found'));

      const result = await validateIssueIds(['TH-123', 'TH-456', 'TH-789']);

      expect(result.valid).toEqual([]);
      expect(result.invalid).toEqual(['TH-123', 'TH-456', 'TH-789']);
    });

    it('should handle empty array', async () => {
      const result = await validateIssueIds([]);

      expect(result.valid).toEqual([]);
      expect(result.invalid).toEqual([]);
      expect(mockClient.request).not.toHaveBeenCalled();
    });

    it('should validate issue IDs in parallel', async () => {
      const startTime = Date.now();
      
      mockClient.request
        .mockImplementation(() => new Promise(resolve => setTimeout(() => resolve({ id: '2-123' }), 100)));

      await validateIssueIds(['TH-123', 'TH-456', 'TH-789']);

      const duration = Date.now() - startTime;
      
      // If sequential, would take ~300ms. Parallel should be ~100ms
      expect(duration).toBeLessThan(200);
    });

    it('should encode issue IDs in API requests', async () => {
      mockClient.request.mockResolvedValue({ id: '2-123' });

      await validateIssueIds(['TH-123']);

      expect(mockClient.request).toHaveBeenCalledWith(
        '/api/issues/TH-123?fields=id'
      );
    });
  });

  describe('resolveReferences', () => {
    it('should resolve index-based references', () => {
      const references = new Map<string, string>([
        ['0', 'TH-100'],
        ['1', 'TH-101'],
        ['2', 'TH-102']
      ]);

      expect(resolveReferences(references, '0')).toBe('TH-100');
      expect(resolveReferences(references, '1')).toBe('TH-101');
      expect(resolveReferences(references, '2')).toBe('TH-102');
    });

    it('should resolve summary-based references', () => {
      const references = new Map<string, string>([
        ['Implement authentication', 'TH-100'],
        ['Add user profile', 'TH-101'],
        ['Fix login bug', 'TH-102']
      ]);

      expect(resolveReferences(references, 'Implement authentication')).toBe('TH-100');
      expect(resolveReferences(references, 'Add user profile')).toBe('TH-101');
      expect(resolveReferences(references, 'Fix login bug')).toBe('TH-102');
    });

    it('should return undefined for non-existent references', () => {
      const references = new Map<string, string>([
        ['0', 'TH-100'],
        ['Implement authentication', 'TH-101']
      ]);

      expect(resolveReferences(references, '5')).toBeUndefined();
      expect(resolveReferences(references, 'Non-existent summary')).toBeUndefined();
    });

    it('should handle empty reference map', () => {
      const references = new Map<string, string>();

      expect(resolveReferences(references, '0')).toBeUndefined();
      expect(resolveReferences(references, 'Any summary')).toBeUndefined();
    });

    it('should handle mixed index and summary references', () => {
      const references = new Map<string, string>([
        ['0', 'TH-100'],
        ['1', 'TH-101'],
        ['Implement authentication', 'TH-100'],
        ['Add user profile', 'TH-101']
      ]);

      expect(resolveReferences(references, '0')).toBe('TH-100');
      expect(resolveReferences(references, 'Implement authentication')).toBe('TH-100');
      expect(resolveReferences(references, '1')).toBe('TH-101');
      expect(resolveReferences(references, 'Add user profile')).toBe('TH-101');
    });

    it('should be case-sensitive for summary references', () => {
      const references = new Map<string, string>([
        ['Implement Authentication', 'TH-100']
      ]);

      expect(resolveReferences(references, 'Implement Authentication')).toBe('TH-100');
      expect(resolveReferences(references, 'implement authentication')).toBeUndefined();
    });
  });
});
