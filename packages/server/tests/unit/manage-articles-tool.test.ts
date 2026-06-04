/**
 * Unit tests for manageArticles tool interface
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';

// Mock the articles module
vi.mock('../../src/youtrack/articles.js', () => ({
  listArticles: vi.fn(),
  getArticle: vi.fn(),
  createArticle: vi.fn(),
  updateArticle: vi.fn(),
  deleteArticle: vi.fn(),
  appendContent: vi.fn(),
  prependContent: vi.fn(),
  replaceInContent: vi.fn()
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

// Mock the registry
vi.mock('../../src/tools/registry.js', () => ({
  registerTool: vi.fn((name, description, category, schema, handler) => {
    // Store the handler for testing
    (global as any).__manageArticlesHandler = handler;
  })
}));

// Mock the repository container — delegate to the youtrack/articles.js mocks so
// existing call-site assertions continue to work after the Phase 3 port migration.
vi.mock('../../src/ports/container.js', () => ({
  getRepositoryContainer: vi.fn(),
  setRepositoryContainer: vi.fn()
}));

describe('manageArticles tool', () => {
  let listArticlesMock: any;
  let getArticleMock: any;
  let createArticleMock: any;
  let updateArticleMock: any;
  let deleteArticleMock: any;
  let appendContentMock: any;
  let prependContentMock: any;
  let replaceInContentMock: any;
  let handler: any;

  beforeEach(async () => {
    // Clear all mocks
    vi.clearAllMocks();

    // Get mocked functions
    const articlesModule = await import('../../src/youtrack/articles.js');
    listArticlesMock = articlesModule.listArticles as any;
    getArticleMock = articlesModule.getArticle as any;
    createArticleMock = articlesModule.createArticle as any;
    updateArticleMock = articlesModule.updateArticle as any;
    deleteArticleMock = articlesModule.deleteArticle as any;
    appendContentMock = articlesModule.appendContent as any;
    prependContentMock = articlesModule.prependContent as any;
    replaceInContentMock = articlesModule.replaceInContent as any;

    // Import the tool to register it
    await import('../../src/tools/articles/manage-articles.ts');

    // Get the handler
    handler = (global as any).__manageArticlesHandler;

    // Set up default mock behavior
    const mockArticle = {
      id: '226-0',
      idReadable: 'NP-A-1',
      summary: 'Test Article',
      content: 'Test content',
      project: { id: '81-1', shortName: 'NP', name: 'Project' },
      reporter: { login: 'john.doe', fullName: 'John Doe' },
      created: Date.now(),
      updated: Date.now(),
      hasStar: false,
      tags: [],
      hasContent: true,
      contentLength: 12,
      isRecent: true
    };

    listArticlesMock.mockResolvedValue([mockArticle]);
    getArticleMock.mockResolvedValue(mockArticle);
    createArticleMock.mockResolvedValue(mockArticle);
    updateArticleMock.mockResolvedValue(mockArticle);
    deleteArticleMock.mockResolvedValue(undefined);
    appendContentMock.mockResolvedValue(mockArticle);
    prependContentMock.mockResolvedValue(mockArticle);
    replaceInContentMock.mockResolvedValue(mockArticle);

    // Wire the container mock to delegate to the youtrack/articles.js mocks above.
    // This keeps the existing call-site assertions valid after the Phase 3 migration.
    //
    // Key delegation notes:
    //   - list: pass skip/top as-is (undefined when not provided) so tests can assert on undefined
    //   - get: port interface is get(id) — no pagination arg; content pagination is client-side in the tool
    //   - appendContent/prependContent: pass addWhitespace through so tests can assert on it
    const containerModule = await import('../../src/ports/container.js');
    (containerModule.getRepositoryContainer as ReturnType<typeof vi.fn>).mockReturnValue({
      articles: {
        list: (opts?: { skip?: number; top?: number }) =>
          listArticlesMock(opts?.skip, opts?.top),
        get: (id: string) => getArticleMock(id),
        create: (input: any) => createArticleMock(input),
        update: (id: string, updates: any) => updateArticleMock(id, updates),
        delete: (id: string) => deleteArticleMock(id),
        appendContent: (id: string, content: string, addWhitespace?: boolean) =>
          appendContentMock(id, content, addWhitespace),
        prependContent: (id: string, content: string, addWhitespace?: boolean) =>
          prependContentMock(id, content, addWhitespace),
        replaceInContent: (id: string, searchText: string, replaceWith: string) =>
          replaceInContentMock(id, searchText, replaceWith),
        listProjectTags: vi.fn().mockResolvedValue([]),
        setParent: vi.fn().mockResolvedValue(mockArticle),
        removeParent: vi.fn().mockResolvedValue(mockArticle),
        getChildren: vi.fn().mockResolvedValue([]),
        getParent: vi.fn().mockResolvedValue(null),
      }
    });
  });

  describe('action routing', () => {
    it('should route "list" action to listArticles', async () => {
      const input = {
        action: 'list',
        skip: 0,
        top: 10
      };

      await handler(input);

      expect(listArticlesMock).toHaveBeenCalledWith(0, 11); // top+1 for hasMore detection
      expect(getArticleMock).not.toHaveBeenCalled();
      expect(createArticleMock).not.toHaveBeenCalled();
    });

    it('should route "get" action to getArticle', async () => {
      const input = {
        action: 'get',
        articleId: 'NP-A-1'
      };

      await handler(input);

      // Port interface: get(id) — no pagination arg; content pagination is applied client-side
      expect(getArticleMock).toHaveBeenCalledWith('NP-A-1');
      expect(listArticlesMock).not.toHaveBeenCalled();
      expect(createArticleMock).not.toHaveBeenCalled();
    });

    it('should route "create" action to createArticle', async () => {
      const input = {
        action: 'create',
        projectKey: 'NP',
        summary: 'New Article',
        content: 'Article content',
        tags: ['tag1', 'tag2']
      };

      await handler(input);

      expect(createArticleMock).toHaveBeenCalledWith({
        projectKey: 'NP',
        summary: 'New Article',
        content: 'Article content',
        tags: ['tag1', 'tag2']
      });
      expect(listArticlesMock).not.toHaveBeenCalled();
      expect(updateArticleMock).not.toHaveBeenCalled();
    });

    it('should route "update" action to updateArticle', async () => {
      const input = {
        action: 'update',
        articleId: 'NP-A-1',
        summary: 'Updated Title',
        content: 'Updated content'
      };

      await handler(input);

      expect(updateArticleMock).toHaveBeenCalledWith('NP-A-1', {
        summary: 'Updated Title',
        content: 'Updated content'
      });
      expect(createArticleMock).not.toHaveBeenCalled();
      expect(deleteArticleMock).not.toHaveBeenCalled();
    });

    it('should route "appendContent" action to appendContent', async () => {
      const input = {
        action: 'appendContent',
        articleId: 'NP-A-1',
        content: '\nNew content'
      };

      await handler(input);

      // addWhitespace defaults to true when not provided in input
      expect(appendContentMock).toHaveBeenCalledWith('NP-A-1', '\nNew content', true);
      expect(updateArticleMock).not.toHaveBeenCalled();
      expect(prependContentMock).not.toHaveBeenCalled();
    });

    it('should route "prependContent" action to prependContent', async () => {
      const input = {
        action: 'prependContent',
        articleId: 'NP-A-1',
        content: 'New content\n'
      };

      await handler(input);

      // addWhitespace defaults to true when not provided in input
      expect(prependContentMock).toHaveBeenCalledWith('NP-A-1', 'New content\n', true);
      expect(updateArticleMock).not.toHaveBeenCalled();
      expect(appendContentMock).not.toHaveBeenCalled();
    });

    it('should route "replaceInContent" action to replaceInContent', async () => {
      const input = {
        action: 'replaceInContent',
        articleId: 'NP-A-1',
        searchText: 'old text',
        replaceWith: 'new text'
      };

      await handler(input);

      expect(replaceInContentMock).toHaveBeenCalledWith('NP-A-1', 'old text', 'new text');
      expect(updateArticleMock).not.toHaveBeenCalled();
      expect(appendContentMock).not.toHaveBeenCalled();
    });

    it('should route "delete" action to deleteArticle', async () => {
      const input = {
        action: 'delete',
        articleId: 'NP-A-1'
      };

      const result = await handler(input);

      expect(deleteArticleMock).toHaveBeenCalledWith('NP-A-1');
      expect(result.success).toBe(true);
      expect(result.message).toContain('NP-A-1');
      expect(result.message).toContain('deleted successfully');
      expect(updateArticleMock).not.toHaveBeenCalled();
    });
  });

  describe('parameter validation', () => {
    describe('list action', () => {
      it('should use default pagination when skip and top not provided', async () => {
        const input = {
          action: 'list'
        };

        await handler(input);

        expect(listArticlesMock).toHaveBeenCalledWith(undefined, 43); // DEFAULT_ARTICLE_LIMIT+1
      });

      it('should pass skip and top parameters', async () => {
        const input = {
          action: 'list',
          skip: 20,
          top: 50
        };

        await handler(input);

        expect(listArticlesMock).toHaveBeenCalledWith(20, 51); // top+1 for hasMore detection
      });
    });

    describe('get action', () => {
      it('should throw error when articleId is missing', async () => {
        const input = {
          action: 'get'
        };

        await expect(handler(input)).rejects.toThrow("articleId is required for 'get' action");
      });

      it('should pass articleId without pagination', async () => {
        const input = {
          action: 'get',
          articleId: 'NP-A-1'
        };

        await handler(input);

        // Port interface: get(id) — content pagination is client-side in the tool handler
        expect(getArticleMock).toHaveBeenCalledWith('NP-A-1');
      });

      it('should pass pagination options when provided', async () => {
        // Content pagination is applied client-side after fetching the full article.
        // Verify: repository still called with just articleId, result has contentPagination shape.
        const longContent = 'x'.repeat(10000);
        getArticleMock.mockResolvedValue({
          ...((global as any).__defaultMockArticle ?? {}),
          id: '226-0',
          idReadable: 'NP-A-1',
          summary: 'Test Article',
          content: longContent,
          project: { id: '81-1', shortName: 'NP', name: 'Project' },
          created: Date.now(),
          updated: Date.now(),
          hasStar: false,
          tags: [],
          hasContent: true,
          contentLength: longContent.length,
          isRecent: true
        });

        const input = {
          action: 'get',
          articleId: 'NP-A-1',
          contentStart: 0,
          contentLength: 5000
        };

        const result = await handler(input);

        expect(getArticleMock).toHaveBeenCalledWith('NP-A-1');
        expect(result.content).toHaveLength(5000);
        expect(result.contentPagination).toBeDefined();
        expect(result.contentPagination.totalLength).toBe(longContent.length);
      });

      it('should pass pagination options when only contentStart provided', async () => {
        const longContent = 'a'.repeat(3000) + 'b'.repeat(3000);
        getArticleMock.mockResolvedValue({
          id: '226-0',
          idReadable: 'NP-A-1',
          summary: 'Test Article',
          content: longContent,
          project: { id: '81-1', shortName: 'NP', name: 'Project' },
          created: Date.now(),
          updated: Date.now(),
          hasStar: false,
          tags: [],
          hasContent: true,
          contentLength: longContent.length,
          isRecent: true
        });

        const input = {
          action: 'get',
          articleId: 'NP-A-1',
          contentStart: 3000
        };

        const result = await handler(input);

        expect(getArticleMock).toHaveBeenCalledWith('NP-A-1');
        expect(result.content).toMatch(/^b+$/);
        expect(result.contentPagination.start).toBe(3000);
      });

      it('should pass pagination options when only contentLength provided', async () => {
        const longContent = 'z'.repeat(5000);
        getArticleMock.mockResolvedValue({
          id: '226-0',
          idReadable: 'NP-A-1',
          summary: 'Test Article',
          content: longContent,
          project: { id: '81-1', shortName: 'NP', name: 'Project' },
          created: Date.now(),
          updated: Date.now(),
          hasStar: false,
          tags: [],
          hasContent: true,
          contentLength: longContent.length,
          isRecent: true
        });

        const input = {
          action: 'get',
          articleId: 'NP-A-1',
          contentLength: 3000
        };

        const result = await handler(input);

        expect(getArticleMock).toHaveBeenCalledWith('NP-A-1');
        expect(result.content).toHaveLength(3000);
        expect(result.contentPagination.end).toBe(3000);
      });
    });

    describe('create action', () => {
      it('should throw error when projectKey is missing', async () => {
        const input = {
          action: 'create',
          summary: 'Test Article'
        };

        await expect(handler(input)).rejects.toThrow("projectKey and summary are required for 'create' action");
      });

      it('should throw error when summary is missing', async () => {
        const input = {
          action: 'create',
          projectKey: 'NP'
        };

        await expect(handler(input)).rejects.toThrow("projectKey and summary are required for 'create' action");
      });

      it('should create article with required fields only', async () => {
        const input = {
          action: 'create',
          projectKey: 'NP',
          summary: 'Test Article'
        };

        await handler(input);

        expect(createArticleMock).toHaveBeenCalledWith({
          projectKey: 'NP',
          summary: 'Test Article',
          content: undefined,
          tags: undefined
        });
      });

      it('should create article with all fields', async () => {
        const input = {
          action: 'create',
          projectKey: 'NP',
          summary: 'Test Article',
          content: 'Article content',
          tags: ['tag1', 'tag2']
        };

        await handler(input);

        expect(createArticleMock).toHaveBeenCalledWith({
          projectKey: 'NP',
          summary: 'Test Article',
          content: 'Article content',
          tags: ['tag1', 'tag2']
        });
      });
    });

    describe('update action', () => {
      it('should throw error when articleId is missing', async () => {
        const input = {
          action: 'update',
          summary: 'Updated Title'
        };

        await expect(handler(input)).rejects.toThrow("articleId is required for 'update' action");
      });

      it('should throw error when no fields provided', async () => {
        const input = {
          action: 'update',
          articleId: 'NP-A-1'
        };

        await expect(handler(input)).rejects.toThrow("At least one field (summary, content, tags, or parentArticleId) must be provided for 'update' action");
      });

      it('should update only summary', async () => {
        const input = {
          action: 'update',
          articleId: 'NP-A-1',
          summary: 'Updated Title'
        };

        await handler(input);

        expect(updateArticleMock).toHaveBeenCalledWith('NP-A-1', {
          summary: 'Updated Title'
        });
      });

      it('should update only content', async () => {
        const input = {
          action: 'update',
          articleId: 'NP-A-1',
          content: 'Updated content'
        };

        await handler(input);

        expect(updateArticleMock).toHaveBeenCalledWith('NP-A-1', {
          content: 'Updated content'
        });
      });

      it('should update only tags', async () => {
        const input = {
          action: 'update',
          articleId: 'NP-A-1',
          tags: ['new-tag']
        };

        await handler(input);

        expect(updateArticleMock).toHaveBeenCalledWith('NP-A-1', {
          tags: ['new-tag']
        });
      });

      it('should update multiple fields', async () => {
        const input = {
          action: 'update',
          articleId: 'NP-A-1',
          summary: 'Updated Title',
          content: 'Updated content',
          tags: ['tag1', 'tag2']
        };

        await handler(input);

        expect(updateArticleMock).toHaveBeenCalledWith('NP-A-1', {
          summary: 'Updated Title',
          content: 'Updated content',
          tags: ['tag1', 'tag2']
        });
      });
    });

    describe('appendContent action', () => {
      it('should throw error when articleId is missing', async () => {
        const input = {
          action: 'appendContent',
          content: 'New content'
        };

        await expect(handler(input)).rejects.toThrow("articleId is required for 'appendContent' action");
      });

      it('should throw error when content is missing', async () => {
        const input = {
          action: 'appendContent',
          articleId: 'NP-A-1'
        };

        await expect(handler(input)).rejects.toThrow("content is required for 'appendContent' action");
      });

      it('should append content with both parameters', async () => {
        const input = {
          action: 'appendContent',
          articleId: 'NP-A-1',
          content: '\nNew content'
        };

        await handler(input);

        // addWhitespace defaults to true
        expect(appendContentMock).toHaveBeenCalledWith('NP-A-1', '\nNew content', true);
      });
    });

    describe('prependContent action', () => {
      it('should throw error when articleId is missing', async () => {
        const input = {
          action: 'prependContent',
          content: 'New content'
        };

        await expect(handler(input)).rejects.toThrow("articleId is required for 'prependContent' action");
      });

      it('should throw error when content is missing', async () => {
        const input = {
          action: 'prependContent',
          articleId: 'NP-A-1'
        };

        await expect(handler(input)).rejects.toThrow("content is required for 'prependContent' action");
      });

      it('should prepend content with both parameters', async () => {
        const input = {
          action: 'prependContent',
          articleId: 'NP-A-1',
          content: 'New content\n'
        };

        await handler(input);

        // addWhitespace defaults to true
        expect(prependContentMock).toHaveBeenCalledWith('NP-A-1', 'New content\n', true);
      });
    });

    describe('replaceInContent action', () => {
      it('should throw error when articleId is missing', async () => {
        const input = {
          action: 'replaceInContent',
          searchText: 'old',
          replaceWith: 'new'
        };

        await expect(handler(input)).rejects.toThrow("articleId is required for 'replaceInContent' action");
      });

      it('should throw error when searchText is missing', async () => {
        const input = {
          action: 'replaceInContent',
          articleId: 'NP-A-1',
          replaceWith: 'new'
        };

        await expect(handler(input)).rejects.toThrow("searchText and replaceWith are required for 'replaceInContent' action");
      });

      it('should throw error when replaceWith is missing', async () => {
        const input = {
          action: 'replaceInContent',
          articleId: 'NP-A-1',
          searchText: 'old'
        };

        await expect(handler(input)).rejects.toThrow("searchText and replaceWith are required for 'replaceInContent' action");
      });

      it('should replace content with all parameters', async () => {
        const input = {
          action: 'replaceInContent',
          articleId: 'NP-A-1',
          searchText: 'old text',
          replaceWith: 'new text'
        };

        await handler(input);

        expect(replaceInContentMock).toHaveBeenCalledWith('NP-A-1', 'old text', 'new text');
      });
    });

    describe('delete action', () => {
      it('should throw error when articleId is missing', async () => {
        const input = {
          action: 'delete'
        };

        await expect(handler(input)).rejects.toThrow("articleId is required for 'delete' action");
      });

      it('should delete article with articleId', async () => {
        const input = {
          action: 'delete',
          articleId: 'NP-A-1'
        };

        await handler(input);

        expect(deleteArticleMock).toHaveBeenCalledWith('NP-A-1');
      });

      it('should return success message after deletion', async () => {
        const input = {
          action: 'delete',
          articleId: 'NP-A-1'
        };

        const result = await handler(input);

        expect(result.success).toBe(true);
        expect(result.message).toContain('NP-A-1');
        expect(result.message).toContain('cannot be undone');
      });
    });

    describe('invalid action', () => {
      it('should throw error for invalid action', async () => {
        const input = {
          action: 'invalid'
        };

        await expect(handler(input)).rejects.toThrow('Invalid action: invalid');
      });

      it('should list valid actions in error message', async () => {
        const input = {
          action: 'badAction'
        };

        try {
          await handler(input);
          expect.fail('Should have thrown error');
        } catch (error: any) {
          expect(error.message).toContain('list');
          expect(error.message).toContain('get');
          expect(error.message).toContain('create');
          expect(error.message).toContain('update');
          expect(error.message).toContain('appendContent');
          expect(error.message).toContain('prependContent');
          expect(error.message).toContain('replaceInContent');
          expect(error.message).toContain('delete');
        }
      });
    });
  });

  describe('response transformation', () => {
    it('should return article list from listArticles', async () => {
      const mockArticles = [
        {
          id: '226-0',
          idReadable: 'NP-A-1',
          summary: 'Article 1',
          project: { id: '81-1', shortName: 'NP', name: 'Project' },
          created: Date.now(),
          updated: Date.now(),
          hasStar: false,
          tags: [],
          hasContent: true,
          contentLength: 100,
          isRecent: true
        },
        {
          id: '226-1',
          idReadable: 'NP-A-2',
          summary: 'Article 2',
          project: { id: '81-1', shortName: 'NP', name: 'Project' },
          created: Date.now(),
          updated: Date.now(),
          hasStar: false,
          tags: [],
          hasContent: false,
          contentLength: 0,
          isRecent: false
        }
      ];

      listArticlesMock.mockResolvedValue(mockArticles);

      const input = {
        action: 'list'
      };

      const result = await handler(input);

      // list returns { articles, returned, hasMore, pagination, note } — not raw array
      expect(result.articles).toEqual(mockArticles);
      expect(result.articles).toHaveLength(2);
      expect(result.returned).toBe(2);
    });

    it('should return single article from getArticle', async () => {
      const mockArticle = {
        id: '226-0',
        idReadable: 'NP-A-1',
        summary: 'Test Article',
        content: 'Full article content',
        project: { id: '81-1', shortName: 'NP', name: 'Project' },
        created: Date.now(),
        updated: Date.now(),
        hasStar: true,
        tags: ['tag1'],
        hasContent: true,
        contentLength: 20,
        isRecent: true
      };

      getArticleMock.mockResolvedValue(mockArticle);

      const input = {
        action: 'get',
        articleId: 'NP-A-1'
      };

      const result = await handler(input);

      expect(result).toEqual(mockArticle);
      expect(result.content).toBe('Full article content');
    });

    it('should return created article from createArticle', async () => {
      const mockArticle = {
        id: '226-0',
        idReadable: 'NP-A-1',
        summary: 'New Article',
        project: { id: '81-1', shortName: 'NP', name: 'Project' },
        created: Date.now(),
        updated: Date.now(),
        hasStar: false,
        tags: ['tag1'],
        hasContent: true,
        contentLength: 15,
        isRecent: true
      };

      createArticleMock.mockResolvedValue(mockArticle);

      const input = {
        action: 'create',
        projectKey: 'NP',
        summary: 'New Article',
        content: 'Article content',
        tags: ['tag1']
      };

      const result = await handler(input);

      // create returns { article, success, message, metadata, note } — not raw article
      expect(result.article).toEqual(mockArticle);
      expect(result.success).toBe(true);
      expect(result.article.idReadable).toBe('NP-A-1');
    });

    it('should return updated article from updateArticle', async () => {
      const mockArticle = {
        id: '226-0',
        idReadable: 'NP-A-1',
        summary: 'Updated Article',
        project: { id: '81-1', shortName: 'NP', name: 'Project' },
        created: Date.now() - 10000,
        updated: Date.now(),
        hasStar: false,
        tags: [],
        hasContent: true,
        contentLength: 16,
        isRecent: true
      };

      updateArticleMock.mockResolvedValue(mockArticle);

      const input = {
        action: 'update',
        articleId: 'NP-A-1',
        summary: 'Updated Article'
      };

      const result = await handler(input);

      // update returns { article, success, message, metadata, note } — not raw article
      expect(result.article).toEqual(mockArticle);
      expect(result.success).toBe(true);
      expect(result.article.summary).toBe('Updated Article');
    });

    it('should return success message from deleteArticle', async () => {
      const input = {
        action: 'delete',
        articleId: 'NP-A-1'
      };

      const result = await handler(input);

      expect(result).toHaveProperty('success');
      expect(result).toHaveProperty('message');
      expect(result.success).toBe(true);
      expect(typeof result.message).toBe('string');
    });

    it('should return updated article from appendContent', async () => {
      const mockArticle = {
        id: '226-0',
        idReadable: 'NP-A-1',
        summary: 'Test Article',
        content: 'Original content\nAppended content',
        project: { id: '81-1', shortName: 'NP', name: 'Project' },
        created: Date.now(),
        updated: Date.now(),
        hasStar: false,
        tags: [],
        hasContent: true,
        contentLength: 33,
        isRecent: true
      };

      appendContentMock.mockResolvedValue(mockArticle);

      const input = {
        action: 'appendContent',
        articleId: 'NP-A-1',
        content: '\nAppended content'
      };

      const result = await handler(input);

      // appendContent returns { article, success, message, metadata, note } — not raw article
      expect(result.article).toEqual(mockArticle);
      expect(result.success).toBe(true);
      expect(result.article.contentLength).toBe(33);
    });

    it('should return updated article from prependContent', async () => {
      const mockArticle = {
        id: '226-0',
        idReadable: 'NP-A-1',
        summary: 'Test Article',
        content: 'Prepended content\nOriginal content',
        project: { id: '81-1', shortName: 'NP', name: 'Project' },
        created: Date.now(),
        updated: Date.now(),
        hasStar: false,
        tags: [],
        hasContent: true,
        contentLength: 35,
        isRecent: true
      };

      prependContentMock.mockResolvedValue(mockArticle);

      const input = {
        action: 'prependContent',
        articleId: 'NP-A-1',
        content: 'Prepended content\n'
      };

      const result = await handler(input);

      // prependContent returns { article, success, message, metadata, note } — not raw article
      expect(result.article).toEqual(mockArticle);
      expect(result.success).toBe(true);
      expect(result.article.contentLength).toBe(35);
    });

    it('should return updated article from replaceInContent', async () => {
      const mockArticle = {
        id: '226-0',
        idReadable: 'NP-A-1',
        summary: 'Test Article',
        content: 'Content with new text',
        project: { id: '81-1', shortName: 'NP', name: 'Project' },
        created: Date.now(),
        updated: Date.now(),
        hasStar: false,
        tags: [],
        hasContent: true,
        contentLength: 21,
        isRecent: true
      };

      replaceInContentMock.mockResolvedValue(mockArticle);

      const input = {
        action: 'replaceInContent',
        articleId: 'NP-A-1',
        searchText: 'old',
        replaceWith: 'new'
      };

      const result = await handler(input);

      // replaceInContent returns { article, success, message, metadata, note } — not raw article
      expect(result.article).toEqual(mockArticle);
      expect(result.success).toBe(true);
      expect(result.article.content).toContain('new');
    });
  });
});
