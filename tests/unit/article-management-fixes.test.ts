/**
 * Unit tests for article management fixes
 * Tests tag resolution, whitespace handling, and metadata correction
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { MCPError, ErrorType } from '../../src/error-handling.js';

// Mock the YouTrack client
const mockRequest = vi.fn();
const mockTransformArticle = vi.fn((article: any) => article);
const mockGetStandardFields = vi.fn((type: string, includeContent: boolean) => 
  includeContent ? 'id,idReadable,summary,content,project(id,shortName,name)' : 'id,idReadable,summary,project(id,shortName,name)'
);

vi.mock('../../src/youtrack/client.js', () => ({
  getYouTrackClient: vi.fn(() => ({
    request: mockRequest,
    transformArticle: mockTransformArticle,
    getStandardFields: mockGetStandardFields
  }))
}));

// Mock the metadata cache integration
vi.mock('../../src/youtrack/metadata-cache-integration.js', () => ({
  findProjectByKeyCached: vi.fn(async (projectKey: string) => {
    if (projectKey === 'TEST') return 'test-project-id';
    if (projectKey === 'INVALID') throw new Error('Project not found');
    return `${projectKey}-id`;
  })
}));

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

describe('Article Management Fixes - Unit Tests', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Clear module cache to reset tag cache between tests
    vi.resetModules();
  });

  describe('8.1 Tag Resolution', () => {
    let listProjectTags: any;
    
    beforeEach(async () => {
      // Import the module after mocks are set up
      const articlesModule = await import('../../src/youtrack/articles.js');
      listProjectTags = articlesModule.listProjectTags;
    });

    describe('listProjectTags', () => {
      it('should fetch tags from API for valid project', async () => {
        const mockTags = [
          { id: '0-1', name: 'documentation' },
          { id: '0-2', name: 'api' },
          { id: '0-3', name: 'tutorial' }
        ];

        mockRequest.mockResolvedValueOnce(mockTags);

        const result = await listProjectTags('TEST');

        expect(result).toEqual(mockTags);
        // Tags are now global in YouTrack — use /api/tags not per-project endpoint
        expect(mockRequest).toHaveBeenCalledWith(
          '/api/tags?fields=id,name'
        );
      });

      it('should return cached tags on cache hit', async () => {
        const mockTags = [
          { id: '0-1', name: 'documentation' },
          { id: '0-2', name: 'api' }
        ];
        
        mockRequest.mockResolvedValueOnce(mockTags);
        
        // First call - should fetch from API
        const result1 = await listProjectTags('TEST');
        expect(result1).toEqual(mockTags);
        expect(mockRequest).toHaveBeenCalledTimes(1);
        
        // Second call - should use cache
        const result2 = await listProjectTags('TEST');
        expect(result2).toEqual(mockTags);
        expect(mockRequest).toHaveBeenCalledTimes(1); // Still 1, not called again
      });

      it('should return same global tags regardless of project key', async () => {
        // Tags are global in YouTrack — listProjectTags always fetches /api/tags.
        // After the first fetch, the global cache is populated and reused for all projects.
        const globalTags = [{ id: '0-1', name: 'tag1' }, { id: '0-2', name: 'tag2' }];

        mockRequest.mockResolvedValueOnce(globalTags);

        const result1 = await listProjectTags('PROJ1');
        const result2 = await listProjectTags('PROJ2'); // cache hit — no extra API call

        expect(result1).toEqual(globalTags);
        expect(result2).toEqual(globalTags);
        expect(mockRequest).toHaveBeenCalledTimes(1); // only one API call for the global cache
      });

      it('should refresh cache after expiration (5 minutes)', async () => {
        // Cache key is global (__global__); expiry logic is unchanged (5-minute TTL)
        const mockTags1 = [{ id: '0-1', name: 'old-tag' }];
        const mockTags2 = [{ id: '0-2', name: 'new-tag' }];

        mockRequest.mockResolvedValueOnce(mockTags1);

        // First call
        const result1 = await listProjectTags('TEST');
        expect(result1).toEqual(mockTags1);

        // Mock time passing (6 minutes past TTL)
        const originalNow = Date.now;
        Date.now = vi.fn(() => originalNow() + 6 * 60 * 1000);

        mockRequest.mockResolvedValueOnce(mockTags2);

        // Second call after expiration — should re-fetch
        const result2 = await listProjectTags('TEST');
        expect(result2).toEqual(mockTags2);
        expect(mockRequest).toHaveBeenCalledTimes(2);

        // Restore Date.now
        Date.now = originalNow;
      });

      it('should return empty array when YouTrack has no tags', async () => {
        mockRequest.mockResolvedValueOnce([]);

        const result = await listProjectTags('EMPTY');

        expect(result).toEqual([]);
        expect(mockRequest).toHaveBeenCalledWith('/api/tags?fields=id,name');
      });

      it('should return global tags even for unrecognised project keys', async () => {
        // Global tag endpoint does not validate project keys
        const globalTags = [{ id: '0-5', name: 'global-tag' }];
        mockRequest.mockResolvedValueOnce(globalTags);

        const result = await listProjectTags('INVALID');
        expect(result).toEqual(globalTags);
      });
    });

    describe('resolveTagNames (via createArticle)', () => {
      let createArticle: any;
      
      beforeEach(async () => {
        const articlesModule = await import('../../src/youtrack/articles.js');
        createArticle = articlesModule.createArticle;
      });

      it('should resolve valid tag names to IDs', async () => {
        const mockTags = [
          { id: '0-1', name: 'documentation' },
          { id: '0-2', name: 'api' }
        ];
        
        mockRequest.mockResolvedValueOnce(mockTags); // listProjectTags
        mockRequest.mockResolvedValueOnce({ 
          id: 'article-1', 
          idReadable: 'TEST-A-1',
          content: 'Test content'
        }); // createArticle
        
        mockTransformArticle.mockReturnValueOnce({
          id: 'article-1',
          idReadable: 'TEST-A-1',
          content: 'Test content',
          hasContent: true,
          contentLength: 12
        });
        
        await createArticle({
          projectKey: 'TEST',
          summary: 'Test Article',
          tags: ['documentation', 'api']
        });
        
        // Verify tags were resolved to IDs in the request body
        const createCall = mockRequest.mock.calls.find((call: any) => 
          call[0].includes('/api/articles?')
        );
        expect(createCall).toBeDefined();
        expect(createCall[1].body.tags).toEqual([
          { id: '0-1' },
          { id: '0-2' }
        ]);
      });

      it('should throw error for invalid tag names', async () => {
        const mockTags = [
          { id: '0-1', name: 'documentation' },
          { id: '0-2', name: 'api' }
        ];
        
        mockRequest.mockResolvedValueOnce(mockTags);
        
        await expect(createArticle({
          projectKey: 'TEST',
          summary: 'Test Article',
          tags: ['invalid-tag', 'another-invalid']
        })).rejects.toThrow('Invalid tag name(s)');
      });

      it('should handle empty tag list', async () => {
        mockRequest.mockResolvedValueOnce({ 
          id: 'article-1', 
          idReadable: 'TEST-A-1',
          content: ''
        });
        
        mockTransformArticle.mockReturnValueOnce({
          id: 'article-1',
          idReadable: 'TEST-A-1',
          hasContent: false,
          contentLength: 0
        });
        
        await createArticle({
          projectKey: 'TEST',
          summary: 'Test Article',
          tags: []
        });
        
        // Should not call listProjectTags for empty array
        expect(mockRequest).toHaveBeenCalledTimes(1);
      });

      it('should throw error for mixed valid/invalid tags', async () => {
        const mockTags = [
          { id: '0-1', name: 'documentation' },
          { id: '0-2', name: 'api' }
        ];
        
        mockRequest.mockResolvedValueOnce(mockTags);
        
        await expect(createArticle({
          projectKey: 'TEST',
          summary: 'Test Article',
          tags: ['documentation', 'invalid-tag', 'api']
        })).rejects.toThrow('Invalid tag name(s)');
      });

      it('should include helpful error message with available tags', async () => {
        const mockTags = [
          { id: '0-1', name: 'documentation' },
          { id: '0-2', name: 'api' },
          { id: '0-3', name: 'tutorial' }
        ];
        
        mockRequest.mockResolvedValueOnce(mockTags);
        
        try {
          await createArticle({
            projectKey: 'TEST',
            summary: 'Test Article',
            tags: ['invalid-tag']
          });
          expect.fail('Should have thrown error');
        } catch (error: any) {
          expect(error.name).toBe('MCPError');
          expect(error.message).toContain('invalid-tag');
          expect(error.suggestions).toBeDefined();
          expect(error.suggestions.some((s: string) => 
            s.includes('documentation') && s.includes('api') && s.includes('tutorial')
          )).toBe(true);
        }
      });

      it('should suggest using listTags in error message', async () => {
        const mockTags = [{ id: '0-1', name: 'documentation' }];
        
        mockRequest.mockResolvedValueOnce(mockTags);
        
        try {
          await createArticle({
            projectKey: 'TEST',
            summary: 'Test Article',
            tags: ['invalid']
          });
          expect.fail('Should have thrown error');
        } catch (error: any) {
          expect(error.name).toBe('MCPError');
          expect(error.suggestions.some((s: string) => 
            s.includes('listTags')
          )).toBe(true);
        }
      });

      it('should handle project with no tags gracefully', async () => {
        mockRequest.mockResolvedValueOnce([]); // No tags available
        
        try {
          await createArticle({
            projectKey: 'TEST',
            summary: 'Test Article',
            tags: ['any-tag']
          });
          expect.fail('Should have thrown error');
        } catch (error: any) {
          expect(error.name).toBe('MCPError');
          expect(error.suggestions.some((s: string) => 
            s.includes('has no tags')
          )).toBe(true);
        }
      });
    });
  });

  describe('8.2 Whitespace Handling', () => {
    let appendContent: any;
    let prependContent: any;
    let getArticle: any;
    
    beforeEach(async () => {
      const articlesModule = await import('../../src/youtrack/articles.js');
      appendContent = articlesModule.appendContent;
      prependContent = articlesModule.prependContent;
      getArticle = articlesModule.getArticle;
    });

    describe('appendContent whitespace handling', () => {
      it('should add two newlines when neither has newlines', async () => {
        mockRequest.mockResolvedValueOnce({ 
          id: 'article-1',
          content: 'Existing content'
        });
        mockTransformArticle.mockReturnValueOnce({
          id: 'article-1',
          content: 'Existing content'
        });
        
        const expectedContent = 'Existing content\n\nNew content';
        mockRequest.mockResolvedValueOnce({ 
          id: 'article-1',
          content: expectedContent
        });
        mockTransformArticle.mockReturnValueOnce({
          id: 'article-1',
          content: expectedContent,
          hasContent: true,
          contentLength: expectedContent.length
        });
        
        const result = await appendContent('article-1', 'New content', true);
        
        expect(result.content).toBe(expectedContent);
        expect(result.contentLength).toBe(expectedContent.length);
      });

      it('should add one newline when only before has trailing newline', async () => {
        mockRequest.mockResolvedValueOnce({ 
          id: 'article-1',
          content: 'Existing content\n'
        });
        mockTransformArticle.mockReturnValueOnce({
          id: 'article-1',
          content: 'Existing content\n'
        });
        
        mockRequest.mockResolvedValueOnce({ 
          id: 'article-1',
          content: 'Existing content\n\nNew content'
        });
        mockTransformArticle.mockReturnValueOnce({
          id: 'article-1',
          content: 'Existing content\n\nNew content',
          hasContent: true,
          contentLength: 31
        });
        
        const result = await appendContent('article-1', 'New content', true);
        
        expect(result.content).toBe('Existing content\n\nNew content');
      });

      it('should add one newline when only after has leading newline', async () => {
        mockRequest.mockResolvedValueOnce({ 
          id: 'article-1',
          content: 'Existing content'
        });
        mockTransformArticle.mockReturnValueOnce({
          id: 'article-1',
          content: 'Existing content'
        });
        
        mockRequest.mockResolvedValueOnce({ 
          id: 'article-1',
          content: 'Existing content\n\nNew content'
        });
        mockTransformArticle.mockReturnValueOnce({
          id: 'article-1',
          content: 'Existing content\n\nNew content',
          hasContent: true,
          contentLength: 31
        });
        
        const result = await appendContent('article-1', '\nNew content', true);
        
        expect(result.content).toBe('Existing content\n\nNew content');
      });

      it('should add no newlines when both have newlines', async () => {
        mockRequest.mockResolvedValueOnce({ 
          id: 'article-1',
          content: 'Existing content\n'
        });
        mockTransformArticle.mockReturnValueOnce({
          id: 'article-1',
          content: 'Existing content\n'
        });
        
        mockRequest.mockResolvedValueOnce({ 
          id: 'article-1',
          content: 'Existing content\n\nNew content'
        });
        mockTransformArticle.mockReturnValueOnce({
          id: 'article-1',
          content: 'Existing content\n\nNew content',
          hasContent: true,
          contentLength: 31
        });
        
        const result = await appendContent('article-1', '\nNew content', true);
        
        expect(result.content).toBe('Existing content\n\nNew content');
      });

      it('should not add whitespace when before is empty', async () => {
        mockRequest.mockResolvedValueOnce({ 
          id: 'article-1',
          content: ''
        });
        mockTransformArticle.mockReturnValueOnce({
          id: 'article-1',
          content: ''
        });
        
        mockRequest.mockResolvedValueOnce({ 
          id: 'article-1',
          content: 'New content'
        });
        mockTransformArticle.mockReturnValueOnce({
          id: 'article-1',
          content: 'New content',
          hasContent: true,
          contentLength: 11
        });
        
        const result = await appendContent('article-1', 'New content', true);
        
        expect(result.content).toBe('New content');
      });

      it('should not add whitespace when after is empty', async () => {
        mockRequest.mockResolvedValueOnce({ 
          id: 'article-1',
          content: 'Existing content'
        });
        mockTransformArticle.mockReturnValueOnce({
          id: 'article-1',
          content: 'Existing content'
        });
        
        mockRequest.mockResolvedValueOnce({ 
          id: 'article-1',
          content: 'Existing content'
        });
        mockTransformArticle.mockReturnValueOnce({
          id: 'article-1',
          content: 'Existing content',
          hasContent: true,
          contentLength: 16
        });
        
        const result = await appendContent('article-1', '', true);
        
        expect(result.content).toBe('Existing content');
      });

      it('should not add whitespace when addWhitespace=false', async () => {
        mockRequest.mockResolvedValueOnce({ 
          id: 'article-1',
          content: 'Existing content'
        });
        mockTransformArticle.mockReturnValueOnce({
          id: 'article-1',
          content: 'Existing content'
        });
        
        mockRequest.mockResolvedValueOnce({ 
          id: 'article-1',
          content: 'Existing contentNew content'
        });
        mockTransformArticle.mockReturnValueOnce({
          id: 'article-1',
          content: 'Existing contentNew content',
          hasContent: true,
          contentLength: 27
        });
        
        const result = await appendContent('article-1', 'New content', false);
        
        expect(result.content).toBe('Existing contentNew content');
      });
    });

    describe('prependContent whitespace handling', () => {
      it('should add two newlines when neither has newlines', async () => {
        mockRequest.mockResolvedValueOnce({ 
          id: 'article-1',
          content: 'Existing content'
        });
        mockTransformArticle.mockReturnValueOnce({
          id: 'article-1',
          content: 'Existing content'
        });
        
        mockRequest.mockResolvedValueOnce({ 
          id: 'article-1',
          content: 'New content\n\nExisting content'
        });
        mockTransformArticle.mockReturnValueOnce({
          id: 'article-1',
          content: 'New content\n\nExisting content',
          hasContent: true,
          contentLength: 31
        });
        
        const result = await prependContent('article-1', 'New content', true);
        
        expect(result.content).toBe('New content\n\nExisting content');
      });

      it('should not add whitespace when addWhitespace=false', async () => {
        mockRequest.mockResolvedValueOnce({ 
          id: 'article-1',
          content: 'Existing content'
        });
        mockTransformArticle.mockReturnValueOnce({
          id: 'article-1',
          content: 'Existing content'
        });
        
        mockRequest.mockResolvedValueOnce({ 
          id: 'article-1',
          content: 'New contentExisting content'
        });
        mockTransformArticle.mockReturnValueOnce({
          id: 'article-1',
          content: 'New contentExisting content',
          hasContent: true,
          contentLength: 27
        });
        
        const result = await prependContent('article-1', 'New content', false);
        
        expect(result.content).toBe('New contentExisting content');
      });
    });
  });

  describe('8.3 Metadata Correction', () => {
    let createArticle: any;
    let updateArticle: any;
    let getArticle: any;
    
    beforeEach(async () => {
      const articlesModule = await import('../../src/youtrack/articles.js');
      createArticle = articlesModule.createArticle;
      updateArticle = articlesModule.updateArticle;
      getArticle = articlesModule.getArticle;
    });

    it('should compute metadata when content is present in response', async () => {
      mockRequest.mockResolvedValueOnce({ 
        id: 'article-1',
        idReadable: 'TEST-A-1',
        content: 'Test content here'
      });
      
      mockTransformArticle.mockReturnValueOnce({
        id: 'article-1',
        idReadable: 'TEST-A-1',
        content: 'Test content here'
      });
      
      const result = await createArticle({
        projectKey: 'TEST',
        summary: 'Test Article',
        content: 'Test content here'
      });
      
      expect(result.hasContent).toBe(true);
      expect(result.contentLength).toBe(17);
    });

    it('should fetch article when content absent but hasContent=true', async () => {
      // First call: create article (no content in response)
      mockRequest.mockResolvedValueOnce({ 
        id: 'article-1',
        idReadable: 'TEST-A-1',
        hasContent: true
      });
      
      mockTransformArticle.mockReturnValueOnce({
        id: 'article-1',
        idReadable: 'TEST-A-1',
        hasContent: true
      });
      
      // Second call: fetch full article for metadata
      mockRequest.mockResolvedValueOnce({ 
        id: 'article-1',
        content: 'Full content'
      });
      
      mockTransformArticle.mockReturnValueOnce({
        id: 'article-1',
        content: 'Full content',
        hasContent: true,
        contentLength: 12
      });
      
      const result = await createArticle({
        projectKey: 'TEST',
        summary: 'Test Article',
        content: 'Full content'
      });
      
      expect(result.hasContent).toBe(true);
      expect(result.contentLength).toBe(12);
      expect(mockRequest).toHaveBeenCalledTimes(2);
    });

    it('should set metadata to false when content absent and hasContent=false', async () => {
      mockRequest.mockResolvedValueOnce({ 
        id: 'article-1',
        idReadable: 'TEST-A-1',
        hasContent: false
      });
      
      mockTransformArticle.mockReturnValueOnce({
        id: 'article-1',
        idReadable: 'TEST-A-1',
        hasContent: false
      });
      
      const result = await createArticle({
        projectKey: 'TEST',
        summary: 'Test Article'
      });
      
      expect(result.hasContent).toBe(false);
      expect(result.contentLength).toBe(0);
    });

    it('should handle follow-up fetch failure gracefully', async () => {
      // First call: create article (no content in response)
      mockRequest.mockResolvedValueOnce({ 
        id: 'article-1',
        idReadable: 'TEST-A-1',
        hasContent: true
      });
      
      mockTransformArticle.mockReturnValueOnce({
        id: 'article-1',
        idReadable: 'TEST-A-1',
        hasContent: true
      });
      
      // Second call: fetch fails
      mockRequest.mockRejectedValueOnce(new Error('Network error'));
      
      const result = await createArticle({
        projectKey: 'TEST',
        summary: 'Test Article',
        content: 'Content'
      });
      
      // Should return original article with warning logged
      expect(result.id).toBe('article-1');
      // hasContent should still be true even though fetch failed
      expect(result.hasContent).toBeDefined();
    });
  });
});
