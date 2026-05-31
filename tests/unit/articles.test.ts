/**
 * Unit tests for article operations
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { MCPError, ErrorType } from '../../src/error-handling.js';

// Shared client mock — must be a singleton so articles.ts and the test see the same object.
// Using module-level vi.fn references and a factory that always returns the same instance.
const mockRequest = vi.fn();
const mockGetStandardFields = vi.fn();
const mockTransformArticle = vi.fn();

vi.mock('../../src/youtrack/client.js', () => ({
  getYouTrackClient: vi.fn(() => ({
    request: mockRequest,
    getStandardFields: mockGetStandardFields,
    transformArticle: mockTransformArticle
  }))
}));

// Mock the metadata cache
vi.mock('../../src/youtrack/metadata-cache-integration.js', () => ({
  findProjectByKeyCached: vi.fn()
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

describe('Article operations', () => {
  // clientMock is now the shared module-level mock — articles.ts always gets the same instance.
  let findProjectByKeyCachedMock: any;

  beforeEach(async () => {
    // Clear all mocks (resets return values set via mockReturnValue/mockImplementation)
    vi.clearAllMocks();
    // Reset modules to flush articles.ts's module-level tagCache between tests
    vi.resetModules();

    const cacheModule = await import('../../src/youtrack/metadata-cache-integration.js');
    findProjectByKeyCachedMock = cacheModule.findProjectByKeyCached as any;

    // Set up default mock behavior on the shared singleton instances
    mockGetStandardFields.mockReturnValue('id,idReadable,summary,project,created,updated');
    mockTransformArticle.mockImplementation((article: any) => ({
      ...article,
      hasContent: !!article.content,
      contentLength: article.content?.length || 0,
      isRecent: false,
      tags: article.tags?.map((t: any) => t.name) || []
    }));
    findProjectByKeyCachedMock.mockResolvedValue('81-1');
  });

  describe('listArticles', () => {
    it('should list articles successfully', async () => {
      const mockArticles = [
        {
          id: '226-0',
          idReadable: 'NP-A-1',
          summary: 'Article 1',
          project: { id: '81-1', shortName: 'NP', name: 'Project' },
          created: Date.now(),
          updated: Date.now(),
          hasStar: false,
          tags: []
        },
        {
          id: '226-1',
          idReadable: 'NP-A-2',
          summary: 'Article 2',
          project: { id: '81-1', shortName: 'NP', name: 'Project' },
          created: Date.now(),
          updated: Date.now(),
          hasStar: false,
          tags: []
        }
      ];

      mockRequest.mockResolvedValue(mockArticles);

      const { listArticles } = await import('../../src/youtrack/articles.js');
      const result = await listArticles(0, 10);

      expect(mockRequest).toHaveBeenCalledWith(
        expect.stringContaining('/api/articles?fields=')
      );
      expect(mockRequest).toHaveBeenCalledWith(
        expect.stringContaining('$skip=0&$top=10')
      );
      expect(mockGetStandardFields).toHaveBeenCalledWith('article', false);
      expect(mockTransformArticle).toHaveBeenCalledTimes(2);
      expect(result).toHaveLength(2);
    });

    it('should use default pagination parameters', async () => {
      mockRequest.mockResolvedValue([]);

      const { listArticles } = await import('../../src/youtrack/articles.js');
      await listArticles();

      expect(mockRequest).toHaveBeenCalledWith(
        expect.stringContaining('$skip=0')
      );
      expect(mockRequest).toHaveBeenCalledWith(
        expect.stringContaining('$top=42')
      );
    });

    it('should handle errors and transform them', async () => {
      mockRequest.mockRejectedValue(new Error('Network error'));

      const { listArticles } = await import('../../src/youtrack/articles.js');
      
      await expect(listArticles()).rejects.toThrow();
    });
  });

  describe('getArticle', () => {
    it('should get article with content successfully', async () => {
      const mockArticle = {
        id: '226-0',
        idReadable: 'NP-A-1',
        summary: 'Test Article',
        content: 'Article content',
        project: { id: '81-1', shortName: 'NP', name: 'Project' },
        created: Date.now(),
        updated: Date.now(),
        hasStar: false,
        tags: []
      };

      mockRequest.mockResolvedValue(mockArticle);

      const { getArticle } = await import('../../src/youtrack/articles.js');
      const result = await getArticle('NP-A-1');

      expect(mockRequest).toHaveBeenCalledWith(
        expect.stringContaining('/api/articles/NP-A-1')
      );
      expect(mockGetStandardFields).toHaveBeenCalledWith('article', true);
      expect(mockTransformArticle).toHaveBeenCalledWith(mockArticle);
      expect(result.content).toBe('Article content');
    });

    it('should handle content pagination', async () => {
      const mockArticle = {
        id: '226-0',
        idReadable: 'NP-A-1',
        summary: 'Test Article',
        content: 'A'.repeat(10000),
        project: { id: '81-1', shortName: 'NP', name: 'Project' },
        created: Date.now(),
        updated: Date.now(),
        hasStar: false,
        tags: []
      };

      mockRequest.mockResolvedValue(mockArticle);

      const { getArticle } = await import('../../src/youtrack/articles.js');
      const result = await getArticle('NP-A-1', {
        contentStart: 0,
        contentLength: 5000
      });

      expect(result.content).toHaveLength(5000);
      expect((result as any).contentPagination).toBeDefined();
      expect((result as any).contentPagination.totalLength).toBe(10000);
      expect((result as any).contentPagination.start).toBe(0);
      expect((result as any).contentPagination.end).toBe(5000);
      expect((result as any).contentPagination.hasMore).toBe(true);
    });

    it('should encode article ID in URL', async () => {
      mockRequest.mockResolvedValue({
        id: '226-0',
        idReadable: 'NP-A-1',
        summary: 'Test',
        project: { id: '81-1', shortName: 'NP', name: 'Project' },
        created: Date.now(),
        updated: Date.now(),
        hasStar: false,
        tags: []
      });

      const { getArticle } = await import('../../src/youtrack/articles.js');
      await getArticle('NP-A-1');

      expect(mockRequest).toHaveBeenCalledWith(
        expect.stringContaining('NP-A-1')
      );
    });
  });

  describe('createArticle', () => {
    it('should create article successfully', async () => {
      const mockCreatedArticle = {
        id: '226-0',
        idReadable: 'NP-A-1',
        summary: 'New Article',
        project: { id: '81-1', shortName: 'NP', name: 'Project' },
        created: Date.now(),
        updated: Date.now(),
        hasStar: false,
        tags: []
      };

      // Tag resolution calls /api/tags first, then the article POST
      mockRequest
        .mockResolvedValueOnce([{ id: 'tag-1', name: 'tag1' }, { id: 'tag-2', name: 'tag2' }]) // listProjectTags
        .mockResolvedValueOnce(mockCreatedArticle); // POST /api/articles

      const { createArticle } = await import('../../src/youtrack/articles.js');
      const result = await createArticle({
        projectKey: 'NP',
        summary: 'New Article',
        content: 'Article content',
        tags: ['tag1', 'tag2']
      });

      expect(findProjectByKeyCachedMock).toHaveBeenCalledWith('NP');
      // Tags are resolved to IDs via /api/tags (global endpoint)
      expect(mockRequest).toHaveBeenCalledWith(
        expect.stringContaining('/api/articles'),
        expect.objectContaining({
          method: 'POST',
          body: expect.objectContaining({
            project: { id: '81-1' },
            summary: 'New Article',
            content: 'Article content',
            tags: [{ id: 'tag-1' }, { id: 'tag-2' }]
          })
        })
      );
      // createArticle now requests content fields for accurate metadata
      expect(mockGetStandardFields).toHaveBeenCalledWith('article', true);
    });

    it('should create article without optional fields', async () => {
      mockRequest.mockResolvedValue({
        id: '226-0',
        idReadable: 'NP-A-1',
        summary: 'Minimal Article',
        project: { id: '81-1', shortName: 'NP', name: 'Project' },
        created: Date.now(),
        updated: Date.now(),
        hasStar: false,
        tags: []
      });

      const { createArticle } = await import('../../src/youtrack/articles.js');
      await createArticle({
        projectKey: 'NP',
        summary: 'Minimal Article'
      });

      expect(mockRequest).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          body: expect.objectContaining({
            project: { id: '81-1' },
            summary: 'Minimal Article'
          })
        })
      );
    });

    it('should use project cache for project resolution', async () => {
      mockRequest.mockResolvedValue({
        id: '226-0',
        idReadable: 'NP-A-1',
        summary: 'Test',
        project: { id: '81-1', shortName: 'NP', name: 'Project' },
        created: Date.now(),
        updated: Date.now(),
        hasStar: false,
        tags: []
      });

      const { createArticle } = await import('../../src/youtrack/articles.js');
      await createArticle({
        projectKey: 'NP',
        summary: 'Test'
      });

      expect(findProjectByKeyCachedMock).toHaveBeenCalledWith('NP');
    });
  });

  describe('updateArticle', () => {
    it('should update article successfully', async () => {
      const currentArticle = {
        id: '226-0',
        idReadable: 'NP-A-1',
        summary: 'Original Article',
        project: { id: '81-1', shortName: 'NP', name: 'Project' },
        created: Date.now(),
        updated: Date.now(),
        hasStar: false,
        tags: [],
        content: undefined
      };
      const mockUpdatedArticle = {
        ...currentArticle,
        summary: 'Updated Article',
        content: 'Updated content'
      };

      // updateArticle with tags: (1) getArticle for current, (2) /api/tags for tag resolution,
      // (3) GET current article fields via getStandardFields, (4) POST to update
      mockRequest
        .mockResolvedValueOnce(currentArticle)           // getArticle to fetch current (for project key)
        .mockResolvedValueOnce([{ id: 'tag-upd', name: 'updated' }]) // /api/tags global endpoint
        .mockResolvedValueOnce(mockUpdatedArticle);      // POST update

      const { updateArticle } = await import('../../src/youtrack/articles.js');
      await updateArticle('NP-A-1', {
        summary: 'Updated Article',
        content: 'Updated content',
        tags: ['updated']
      });

      // Tags are resolved to IDs
      expect(mockRequest).toHaveBeenCalledWith(
        expect.stringContaining('/api/articles/NP-A-1'),
        expect.objectContaining({
          method: 'POST',
          body: expect.objectContaining({
            summary: 'Updated Article',
            content: 'Updated content',
            tags: [{ id: 'tag-upd' }]
          })
        })
      );
      // updateArticle now requests content fields for accurate metadata
      expect(mockGetStandardFields).toHaveBeenCalledWith('article', true);
    });

    it('should update only provided fields', async () => {
      mockRequest.mockResolvedValue({
        id: '226-0',
        idReadable: 'NP-A-1',
        summary: 'Updated Title',
        project: { id: '81-1', shortName: 'NP', name: 'Project' },
        created: Date.now(),
        updated: Date.now(),
        hasStar: false,
        tags: []
      });

      const { updateArticle } = await import('../../src/youtrack/articles.js');
      await updateArticle('NP-A-1', {
        summary: 'Updated Title'
      });

      const callArgs = mockRequest.mock.calls[0][1];
      expect(callArgs.body.summary).toBe('Updated Title');
      expect(callArgs.body.content).toBeUndefined();
      expect(callArgs.body.tags).toBeUndefined();
    });
  });

  describe('deleteArticle', () => {
    it('should delete article successfully', async () => {
      mockRequest.mockResolvedValue(undefined);

      const { deleteArticle } = await import('../../src/youtrack/articles.js');
      await deleteArticle('NP-A-1');

      expect(mockRequest).toHaveBeenCalledWith(
        expect.stringContaining('/api/articles/NP-A-1'),
        expect.objectContaining({
          method: 'DELETE'
        })
      );
    });

    it('should encode article ID in URL', async () => {
      mockRequest.mockResolvedValue(undefined);

      const { deleteArticle } = await import('../../src/youtrack/articles.js');
      await deleteArticle('NP-A-1');

      expect(mockRequest).toHaveBeenCalledWith(
        expect.stringContaining('NP-A-1'),
        expect.anything()
      );
    });
  });

  describe('appendContent', () => {
    it('should append content to article', async () => {
      const existingArticle = {
        id: '226-0',
        idReadable: 'NP-A-1',
        summary: 'Test',
        content: 'Existing content',
        project: { id: '81-1', shortName: 'NP', name: 'Project' },
        created: Date.now(),
        updated: Date.now(),
        hasStar: false,
        tags: []
      };

      // Whitespace handling: 'Existing content' (no trailing \n) + '\nNew content' (leading \n)
      // → ensureProperWhitespace adds one extra \n → 'Existing content\n\nNew content'
      mockRequest
        .mockResolvedValueOnce(existingArticle) // getArticle
        .mockResolvedValueOnce({ ...existingArticle, content: 'Existing content\n\nNew content' }); // updateArticle

      const { appendContent } = await import('../../src/youtrack/articles.js');
      await appendContent('NP-A-1', '\nNew content');

      expect(mockRequest).toHaveBeenCalledTimes(2);
      const updateCall = mockRequest.mock.calls[1];
      expect(updateCall[1].body.content).toBe('Existing content\n\nNew content');
    });

    it('should handle articles without existing content', async () => {
      const existingArticle = {
        id: '226-0',
        idReadable: 'NP-A-1',
        summary: 'Test',
        content: undefined,
        project: { id: '81-1', shortName: 'NP', name: 'Project' },
        created: Date.now(),
        updated: Date.now(),
        hasStar: false,
        tags: []
      };

      mockRequest
        .mockResolvedValueOnce(existingArticle)
        .mockResolvedValueOnce({ ...existingArticle, content: 'New content' });

      const { appendContent } = await import('../../src/youtrack/articles.js');
      await appendContent('NP-A-1', 'New content');

      const updateCall = mockRequest.mock.calls[1];
      expect(updateCall[1].body.content).toBe('New content');
    });
  });

  describe('prependContent', () => {
    it('should prepend content to article', async () => {
      const existingArticle = {
        id: '226-0',
        idReadable: 'NP-A-1',
        summary: 'Test',
        content: 'Existing content',
        project: { id: '81-1', shortName: 'NP', name: 'Project' },
        created: Date.now(),
        updated: Date.now(),
        hasStar: false,
        tags: []
      };

      // Whitespace handling: 'New content\n' (trailing \n) + 'Existing content' (no leading \n)
      // → ensureProperWhitespace adds one extra \n → 'New content\n\nExisting content'
      mockRequest
        .mockResolvedValueOnce(existingArticle)
        .mockResolvedValueOnce({ ...existingArticle, content: 'New content\n\nExisting content' });

      const { prependContent } = await import('../../src/youtrack/articles.js');
      await prependContent('NP-A-1', 'New content\n');

      const updateCall = mockRequest.mock.calls[1];
      expect(updateCall[1].body.content).toBe('New content\n\nExisting content');
    });
  });

  describe('replaceInContent', () => {
    it('should replace text in article content', async () => {
      const existingArticle = {
        id: '226-0',
        idReadable: 'NP-A-1',
        summary: 'Test',
        content: 'Hello world, hello universe',
        project: { id: '81-1', shortName: 'NP', name: 'Project' },
        created: Date.now(),
        updated: Date.now(),
        hasStar: false,
        tags: []
      };

      // replaceAll is case-sensitive: 'Hello' matches capital H only, not 'hello'
      mockRequest
        .mockResolvedValueOnce(existingArticle)
        .mockResolvedValueOnce({ ...existingArticle, content: 'Hi world, hello universe' });

      const { replaceInContent } = await import('../../src/youtrack/articles.js');
      await replaceInContent('NP-A-1', 'Hello', 'Hi');

      const updateCall = mockRequest.mock.calls[1];
      expect(updateCall[1].body.content).toBe('Hi world, hello universe');
    });

    it('should throw error when article has no content', async () => {
      const existingArticle = {
        id: '226-0',
        idReadable: 'NP-A-1',
        summary: 'Test',
        content: undefined,
        project: { id: '81-1', shortName: 'NP', name: 'Project' },
        created: Date.now(),
        updated: Date.now(),
        hasStar: false,
        tags: []
      };

      mockRequest.mockResolvedValueOnce(existingArticle);

      const { replaceInContent } = await import('../../src/youtrack/articles.js');
      
      await expect(replaceInContent('NP-A-1', 'old', 'new')).rejects.toThrow('has no content to replace');
    });
  });
});
