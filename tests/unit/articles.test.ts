/**
 * Unit tests for article operations
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { MCPError, ErrorType } from '../../src/error-handling.js';

// Mock the YouTrack client
vi.mock('../../src/youtrack/client.js', () => ({
  getYouTrackClient: vi.fn(() => ({
    request: vi.fn(),
    getStandardFields: vi.fn(),
    transformArticle: vi.fn()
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
  let clientMock: any;
  let findProjectByKeyCachedMock: any;

  beforeEach(async () => {
    // Clear all mocks
    vi.clearAllMocks();

    // Get mocked functions
    const clientModule = await import('../../src/youtrack/client.js');
    clientMock = (clientModule.getYouTrackClient as any)();

    const cacheModule = await import('../../src/youtrack/metadata-cache-integration.js');
    findProjectByKeyCachedMock = cacheModule.findProjectByKeyCached as any;

    // Set up default mock behavior
    clientMock.getStandardFields.mockReturnValue('id,idReadable,summary,project,created,updated');
    clientMock.transformArticle.mockImplementation((article: any) => ({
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

      clientMock.request.mockResolvedValue(mockArticles);

      const { listArticles } = await import('../../src/youtrack/articles.js');
      const result = await listArticles(0, 10);

      expect(clientMock.request).toHaveBeenCalledWith(
        expect.stringContaining('/api/articles?fields=')
      );
      expect(clientMock.request).toHaveBeenCalledWith(
        expect.stringContaining('$skip=0&$top=10')
      );
      expect(clientMock.getStandardFields).toHaveBeenCalledWith('article', false);
      expect(clientMock.transformArticle).toHaveBeenCalledTimes(2);
      expect(result).toHaveLength(2);
    });

    it('should use default pagination parameters', async () => {
      clientMock.request.mockResolvedValue([]);

      const { listArticles } = await import('../../src/youtrack/articles.js');
      await listArticles();

      expect(clientMock.request).toHaveBeenCalledWith(
        expect.stringContaining('$skip=0')
      );
      expect(clientMock.request).toHaveBeenCalledWith(
        expect.stringContaining('$top=42')
      );
    });

    it('should handle errors and transform them', async () => {
      clientMock.request.mockRejectedValue(new Error('Network error'));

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

      clientMock.request.mockResolvedValue(mockArticle);

      const { getArticle } = await import('../../src/youtrack/articles.js');
      const result = await getArticle('NP-A-1');

      expect(clientMock.request).toHaveBeenCalledWith(
        expect.stringContaining('/api/articles/NP-A-1')
      );
      expect(clientMock.getStandardFields).toHaveBeenCalledWith('article', true);
      expect(clientMock.transformArticle).toHaveBeenCalledWith(mockArticle);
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

      clientMock.request.mockResolvedValue(mockArticle);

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
      clientMock.request.mockResolvedValue({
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

      expect(clientMock.request).toHaveBeenCalledWith(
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

      clientMock.request.mockResolvedValue(mockCreatedArticle);

      const { createArticle } = await import('../../src/youtrack/articles.js');
      const result = await createArticle({
        projectKey: 'NP',
        summary: 'New Article',
        content: 'Article content',
        tags: ['tag1', 'tag2']
      });

      expect(findProjectByKeyCachedMock).toHaveBeenCalledWith('NP');
      expect(clientMock.request).toHaveBeenCalledWith(
        expect.stringContaining('/api/articles'),
        expect.objectContaining({
          method: 'POST',
          body: expect.objectContaining({
            project: { id: '81-1' },
            summary: 'New Article',
            content: 'Article content',
            tags: [{ name: 'tag1' }, { name: 'tag2' }]
          })
        })
      );
      expect(clientMock.getStandardFields).toHaveBeenCalledWith('article', false);
    });

    it('should create article without optional fields', async () => {
      clientMock.request.mockResolvedValue({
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

      expect(clientMock.request).toHaveBeenCalledWith(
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
      clientMock.request.mockResolvedValue({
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
      const mockUpdatedArticle = {
        id: '226-0',
        idReadable: 'NP-A-1',
        summary: 'Updated Article',
        project: { id: '81-1', shortName: 'NP', name: 'Project' },
        created: Date.now(),
        updated: Date.now(),
        hasStar: false,
        tags: []
      };

      clientMock.request.mockResolvedValue(mockUpdatedArticle);

      const { updateArticle } = await import('../../src/youtrack/articles.js');
      const result = await updateArticle('NP-A-1', {
        summary: 'Updated Article',
        content: 'Updated content',
        tags: ['updated']
      });

      expect(clientMock.request).toHaveBeenCalledWith(
        expect.stringContaining('/api/articles/NP-A-1'),
        expect.objectContaining({
          method: 'POST',
          body: expect.objectContaining({
            summary: 'Updated Article',
            content: 'Updated content',
            tags: [{ name: 'updated' }]
          })
        })
      );
      expect(clientMock.getStandardFields).toHaveBeenCalledWith('article', false);
    });

    it('should update only provided fields', async () => {
      clientMock.request.mockResolvedValue({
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

      const callArgs = clientMock.request.mock.calls[0][1];
      expect(callArgs.body.summary).toBe('Updated Title');
      expect(callArgs.body.content).toBeUndefined();
      expect(callArgs.body.tags).toBeUndefined();
    });
  });

  describe('deleteArticle', () => {
    it('should delete article successfully', async () => {
      clientMock.request.mockResolvedValue(undefined);

      const { deleteArticle } = await import('../../src/youtrack/articles.js');
      await deleteArticle('NP-A-1');

      expect(clientMock.request).toHaveBeenCalledWith(
        expect.stringContaining('/api/articles/NP-A-1'),
        expect.objectContaining({
          method: 'DELETE'
        })
      );
    });

    it('should encode article ID in URL', async () => {
      clientMock.request.mockResolvedValue(undefined);

      const { deleteArticle } = await import('../../src/youtrack/articles.js');
      await deleteArticle('NP-A-1');

      expect(clientMock.request).toHaveBeenCalledWith(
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

      clientMock.request
        .mockResolvedValueOnce(existingArticle) // getArticle
        .mockResolvedValueOnce({ ...existingArticle, content: 'Existing content\nNew content' }); // updateArticle

      const { appendContent } = await import('../../src/youtrack/articles.js');
      await appendContent('NP-A-1', '\nNew content');

      expect(clientMock.request).toHaveBeenCalledTimes(2);
      const updateCall = clientMock.request.mock.calls[1];
      expect(updateCall[1].body.content).toBe('Existing content\nNew content');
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

      clientMock.request
        .mockResolvedValueOnce(existingArticle)
        .mockResolvedValueOnce({ ...existingArticle, content: 'New content' });

      const { appendContent } = await import('../../src/youtrack/articles.js');
      await appendContent('NP-A-1', 'New content');

      const updateCall = clientMock.request.mock.calls[1];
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

      clientMock.request
        .mockResolvedValueOnce(existingArticle)
        .mockResolvedValueOnce({ ...existingArticle, content: 'New content\nExisting content' });

      const { prependContent } = await import('../../src/youtrack/articles.js');
      await prependContent('NP-A-1', 'New content\n');

      const updateCall = clientMock.request.mock.calls[1];
      expect(updateCall[1].body.content).toBe('New content\nExisting content');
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

      clientMock.request
        .mockResolvedValueOnce(existingArticle)
        .mockResolvedValueOnce({ ...existingArticle, content: 'Hi world, Hi universe' });

      const { replaceInContent } = await import('../../src/youtrack/articles.js');
      await replaceInContent('NP-A-1', 'Hello', 'Hi');

      const updateCall = clientMock.request.mock.calls[1];
      expect(updateCall[1].body.content).toBe('Hi world, Hi universe');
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

      clientMock.request.mockResolvedValueOnce(existingArticle);

      const { replaceInContent } = await import('../../src/youtrack/articles.js');
      
      await expect(replaceInContent('NP-A-1', 'old', 'new')).rejects.toThrow(MCPError);
    });
  });
});
