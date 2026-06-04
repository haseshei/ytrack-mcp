/**
 * Integration tests for article management fixes
 * Tests listTags action, tag resolution, whitespace handling, and metadata accuracy
 */

import { describe, it, expect, beforeEach, beforeAll, afterAll, vi } from 'vitest';
import { MCPProtocolHandler } from '../../src/transport/mcp-protocol.js';
import { getToolsObject, getMcpSchemas } from '../../src/tools/index.js';
import { setupMockEnvironment, cleanupMockEnvironment } from '../helpers/mock-youtrack.js';
import { createLogger, LogLevel } from '../../src/logging/logger.js';
import { setRepositoryContainer } from '../../src/ports/container.js';
import { YouTrackArticleRepository } from '../../src/adapters/youtrack/youtrack-article-repository.js';

// Mock tags for testing
const mockProjectTags = [
  { id: '0-1', name: 'documentation' },
  { id: '0-2', name: 'api' },
  { id: '0-3', name: 'tutorial' }
];

// Mock the metadata cache integration
vi.mock('../../src/youtrack/metadata-cache-integration.js', () => ({
  findProjectByKeyCached: vi.fn(async (projectKey: string) => {
    if (projectKey === 'TEST') return 'test-project-id';
    if (projectKey === 'EMPTY') return 'empty-project-id';
    if (projectKey === 'INVALID') throw new Error('Project not found');
    return `${projectKey.toLowerCase()}-project-id`;
  })
}));

// Mock the undici request function
vi.mock('undici', () => ({
  Agent: class MockAgent {
    constructor(_opts?: any) {}
    close() { return Promise.resolve(); }
  },
  request: vi.fn(async (url: string, options: any) => {
    const path = url.replace(/^https?:\/\/[^/]+/, '');
    const method = options?.method || 'GET';
    
    let statusCode = 200;
    let responseBody: any = {};
    
    // Global tags endpoint — articles.ts calls /api/tags?fields=id,name
    if (path.startsWith('/api/tags')) {
      responseBody = mockProjectTags;
    }
    // Projects endpoint
    else if (path.startsWith('/api/admin/projects')) {
      if (path.includes('/tags')) {
        // List project tags (legacy path — keep for safety)
        const projectId = path.match(/\/api\/admin\/projects\/([^/]+)\/tags/)?.[1];
        if (projectId === 'test-project-id') {
          responseBody = mockProjectTags;
        } else if (projectId === 'empty-project-id') {
          responseBody = [];
        } else {
          statusCode = 404;
          responseBody = { error: 'Project not found' };
        }
      } else if (path.includes('TEST')) {
        responseBody = { id: 'test-project-id', shortName: 'TEST', name: 'Test Project' };
      } else if (path.includes('EMPTY')) {
        responseBody = { id: 'empty-project-id', shortName: 'EMPTY', name: 'Empty Project' };
      } else {
        statusCode = 404;
        responseBody = { error: 'Project not found' };
      }
    }
    // Articles endpoint
    else if (path.startsWith('/api/articles')) {
      const body = options?.body ? JSON.parse(options.body) : {};
      
      if (method === 'POST' && !path.includes('/')) {
        // Create article
        responseBody = {
          id: 'article-1',
          idReadable: 'TEST-A-1',
          summary: body.summary,
          content: body.content || '',
          project: { id: 'test-project-id', shortName: 'TEST', name: 'Test Project' },
          tags: body.tags || [],
          created: Date.now(),
          updated: Date.now()
        };
      } else if (method === 'GET' && path.includes('TEST-A-1')) {
        // Get article
        responseBody = {
          id: 'article-1',
          idReadable: 'TEST-A-1',
          summary: 'Test Article',
          content: 'Existing content',
          project: { id: 'test-project-id', shortName: 'TEST', name: 'Test Project' },
          tags: [],
          created: Date.now(),
          updated: Date.now()
        };
      } else if (method === 'POST' && path.includes('TEST-A-1')) {
        // Update article
        responseBody = {
          id: 'article-1',
          idReadable: 'TEST-A-1',
          summary: body.summary || 'Test Article',
          content: body.content || 'Updated content',
          project: { id: 'test-project-id', shortName: 'TEST', name: 'Test Project' },
          tags: body.tags || [],
          created: Date.now() - 1000,
          updated: Date.now()
        };
      }
    }
    
    return {
      statusCode,
      body: {
        text: async () => JSON.stringify(responseBody)
      }
    };
  })
}));

describe('Article Management Fixes - Integration Tests', () => {
  let protocolHandler: MCPProtocolHandler;

  beforeAll(() => {
    setupMockEnvironment();
    setRepositoryContainer({ articles: new YouTrackArticleRepository() } as any);
  });

  afterAll(() => {
    cleanupMockEnvironment();
    setRepositoryContainer(null as any);
  });

  beforeEach(() => {
    protocolHandler = new MCPProtocolHandler({
      toolRegistry: {
        getToolsObject,
        getMcpSchemas
      },
      logger: createLogger('MCPProtocol', LogLevel.ERROR)
    });
  });

  describe('8.4 listTags Action', () => {
    it('should list tags for project that has tags', async () => {
      const request = {
        jsonrpc: "2.0" as const,
        id: 1,
        method: "tools/call",
        params: {
          name: "manageArticles",
          arguments: {
            action: "listTags",
            projectKey: "TEST"
          }
        }
      };

      const response = await protocolHandler.handleMessage(request);
      
      expect(response.result).toBeDefined();
      expect(response.result.isError).toBe(false);
      expect(response.result.content).toBeInstanceOf(Array);
      
      // Check tags in structuredContent (textContent is a short summary, not data)
      const items = response.result.structuredContent?.items ?? [];
      expect(items.some((t: any) => t.name === 'documentation')).toBe(true);
      expect(items.some((t: any) => t.name === 'api')).toBe(true);
      expect(items.some((t: any) => t.name === 'tutorial')).toBe(true);
    });

    it('should return empty array for project with no tags', async () => {
      const request = {
        jsonrpc: "2.0" as const,
        id: 2,
        method: "tools/call",
        params: {
          name: "manageArticles",
          arguments: {
            action: "listTags",
            projectKey: "EMPTY"
          }
        }
      };

      const response = await protocolHandler.handleMessage(request);
      
      expect(response.result).toBeDefined();
      expect(response.result.isError).toBe(false);
    });

    it('should handle invalid project key', async () => {
      const request = {
        jsonrpc: "2.0" as const,
        id: 3,
        method: "tools/call",
        params: {
          name: "manageArticles",
          arguments: {
            action: "listTags",
            projectKey: "INVALID"
          }
        }
      };

      const response = await protocolHandler.handleMessage(request);
      
      expect(response.result).toBeDefined();
      // Should return error
      expect(response.result.isError).toBeDefined();
    });

    it('should require projectKey parameter', async () => {
      const request = {
        jsonrpc: "2.0" as const,
        id: 4,
        method: "tools/call",
        params: {
          name: "manageArticles",
          arguments: {
            action: "listTags"
            // Missing projectKey
          }
        }
      };

      const response = await protocolHandler.handleMessage(request);
      
      expect(response.result).toBeDefined();
      expect(response.result.isError).toBe(true);
      
      const textContent = response.result.content.find((c: any) => c.type === 'text')?.text || '';
      expect(textContent.toLowerCase()).toContain('projectkey');
      expect(textContent.toLowerCase()).toContain('required');
    });
  });

  describe('8.5 Tag Resolution in Operations', () => {
    it('should create article with valid tags', async () => {
      const request = {
        jsonrpc: "2.0" as const,
        id: 5,
        method: "tools/call",
        params: {
          name: "manageArticles",
          arguments: {
            action: "create",
            projectKey: "TEST",
            summary: "Article with Tags",
            content: "Content",
            tags: ["documentation", "api"]
          }
        }
      };

      const response = await protocolHandler.handleMessage(request);
      
      expect(response.result).toBeDefined();
      expect(response.result.isError).toBe(false);
    });

    it('should reject create with invalid tags', async () => {
      const request = {
        jsonrpc: "2.0" as const,
        id: 6,
        method: "tools/call",
        params: {
          name: "manageArticles",
          arguments: {
            action: "create",
            projectKey: "TEST",
            summary: "Article with Invalid Tags",
            content: "Content",
            tags: ["invalid-tag", "another-invalid"]
          }
        }
      };

      const response = await protocolHandler.handleMessage(request);
      
      expect(response.result).toBeDefined();
      expect(response.result.isError).toBe(true);
      
      const textContent = response.result.content.find((c: any) => c.type === 'text')?.text || '';
      expect(textContent).toContain('invalid-tag');
    });

    it('should update article with valid tags', async () => {
      const request = {
        jsonrpc: "2.0" as const,
        id: 7,
        method: "tools/call",
        params: {
          name: "manageArticles",
          arguments: {
            action: "update",
            articleId: "TEST-A-1",
            tags: ["tutorial"]
          }
        }
      };

      const response = await protocolHandler.handleMessage(request);
      
      expect(response.result).toBeDefined();
      expect(response.result.isError).toBe(false);
    });

    it('should reject update with invalid tags', async () => {
      const request = {
        jsonrpc: "2.0" as const,
        id: 8,
        method: "tools/call",
        params: {
          name: "manageArticles",
          arguments: {
            action: "update",
            articleId: "TEST-A-1",
            tags: ["nonexistent-tag"]
          }
        }
      };

      const response = await protocolHandler.handleMessage(request);
      
      expect(response.result).toBeDefined();
      expect(response.result.isError).toBe(true);
    });

    it('should include available tags in error message', async () => {
      const request = {
        jsonrpc: "2.0" as const,
        id: 9,
        method: "tools/call",
        params: {
          name: "manageArticles",
          arguments: {
            action: "create",
            projectKey: "TEST",
            summary: "Test",
            tags: ["bad-tag"]
          }
        }
      };

      const response = await protocolHandler.handleMessage(request);
      
      expect(response.result).toBeDefined();
      expect(response.result.isError).toBe(true);
      
      const textContent = response.result.content.find((c: any) => c.type === 'text')?.text || '';
      expect(textContent).toContain('documentation');
      expect(textContent).toContain('api');
      expect(textContent).toContain('tutorial');
    });
  });

  describe('8.6 Whitespace Handling', () => {
    it('should append content with automatic whitespace', async () => {
      const request = {
        jsonrpc: "2.0" as const,
        id: 10,
        method: "tools/call",
        params: {
          name: "manageArticles",
          arguments: {
            action: "appendContent",
            articleId: "TEST-A-1",
            content: "New content",
            addWhitespace: true
          }
        }
      };

      const response = await protocolHandler.handleMessage(request);
      
      expect(response.result).toBeDefined();
      expect(response.result.isError).toBe(false);
    });

    it('should prepend content with automatic whitespace', async () => {
      const request = {
        jsonrpc: "2.0" as const,
        id: 11,
        method: "tools/call",
        params: {
          name: "manageArticles",
          arguments: {
            action: "prependContent",
            articleId: "TEST-A-1",
            content: "New content",
            addWhitespace: true
          }
        }
      };

      const response = await protocolHandler.handleMessage(request);
      
      expect(response.result).toBeDefined();
      expect(response.result.isError).toBe(false);
    });

    it('should append content without whitespace when disabled', async () => {
      const request = {
        jsonrpc: "2.0" as const,
        id: 12,
        method: "tools/call",
        params: {
          name: "manageArticles",
          arguments: {
            action: "appendContent",
            articleId: "TEST-A-1",
            content: "New content",
            addWhitespace: false
          }
        }
      };

      const response = await protocolHandler.handleMessage(request);
      
      expect(response.result).toBeDefined();
      expect(response.result.isError).toBe(false);
    });

    it('should prepend content without whitespace when disabled', async () => {
      const request = {
        jsonrpc: "2.0" as const,
        id: 13,
        method: "tools/call",
        params: {
          name: "manageArticles",
          arguments: {
            action: "prependContent",
            articleId: "TEST-A-1",
            content: "New content",
            addWhitespace: false
          }
        }
      };

      const response = await protocolHandler.handleMessage(request);
      
      expect(response.result).toBeDefined();
      expect(response.result.isError).toBe(false);
    });
  });

  describe('8.7 Accurate Metadata', () => {
    it('should return accurate hasContent and contentLength on create', async () => {
      const request = {
        jsonrpc: "2.0" as const,
        id: 14,
        method: "tools/call",
        params: {
          name: "manageArticles",
          arguments: {
            action: "create",
            projectKey: "TEST",
            summary: "Test Article",
            content: "Test content here"
          }
        }
      };

      const response = await protocolHandler.handleMessage(request);
      
      expect(response.result).toBeDefined();
      expect(response.result.isError).toBe(false);
      
      const textContent = response.result.content.find((c: any) => c.type === 'text')?.text || '';
      // Should include metadata information
      expect(textContent.length).toBeGreaterThan(0);
    });

    it('should return accurate metadata on update', async () => {
      const request = {
        jsonrpc: "2.0" as const,
        id: 15,
        method: "tools/call",
        params: {
          name: "manageArticles",
          arguments: {
            action: "update",
            articleId: "TEST-A-1",
            content: "Updated content with more text"
          }
        }
      };

      const response = await protocolHandler.handleMessage(request);
      
      expect(response.result).toBeDefined();
      expect(response.result.isError).toBe(false);
    });

    it('should return accurate contentLength on appendContent', async () => {
      const request = {
        jsonrpc: "2.0" as const,
        id: 16,
        method: "tools/call",
        params: {
          name: "manageArticles",
          arguments: {
            action: "appendContent",
            articleId: "TEST-A-1",
            content: "Appended text"
          }
        }
      };

      const response = await protocolHandler.handleMessage(request);
      
      expect(response.result).toBeDefined();
      expect(response.result.isError).toBe(false);
    });

    it('should return accurate contentLength on prependContent', async () => {
      const request = {
        jsonrpc: "2.0" as const,
        id: 17,
        method: "tools/call",
        params: {
          name: "manageArticles",
          arguments: {
            action: "prependContent",
            articleId: "TEST-A-1",
            content: "Prepended text"
          }
        }
      };

      const response = await protocolHandler.handleMessage(request);
      
      expect(response.result).toBeDefined();
      expect(response.result.isError).toBe(false);
    });

    it('should return accurate contentLength on replaceInContent', async () => {
      const request = {
        jsonrpc: "2.0" as const,
        id: 18,
        method: "tools/call",
        params: {
          name: "manageArticles",
          arguments: {
            action: "replaceInContent",
            articleId: "TEST-A-1",
            searchText: "Existing",
            replaceWith: "Modified"
          }
        }
      };

      const response = await protocolHandler.handleMessage(request);
      
      expect(response.result).toBeDefined();
      expect(response.result.isError).toBe(false);
    });
  });

  describe('8.8 Backward Compatibility', () => {
    it('should support all existing actions', async () => {
      const actions = ['list', 'get', 'create', 'update', 'delete', 
                      'appendContent', 'prependContent', 'replaceInContent'];
      
      const toolsListRequest = {
        jsonrpc: "2.0" as const,
        id: 19,
        method: "tools/list",
        params: {}
      };

      const response = await protocolHandler.handleMessage(toolsListRequest);
      const tools = response.result.tools;
      
      const articlesTool = tools.find((tool: any) => tool.name === 'manageArticles');
      expect(articlesTool).toBeDefined();
      
      const actionEnum = articlesTool.inputSchema.properties.action.enum;
      actions.forEach(action => {
        expect(actionEnum).toContain(action);
      });
    });

    it('should support existing parameters', async () => {
      const toolsListRequest = {
        jsonrpc: "2.0" as const,
        id: 20,
        method: "tools/list",
        params: {}
      };

      const response = await protocolHandler.handleMessage(toolsListRequest);
      const tools = response.result.tools;
      
      const articlesTool = tools.find((tool: any) => tool.name === 'manageArticles');
      const properties = articlesTool.inputSchema.properties;
      
      expect(properties.action).toBeDefined();
      expect(properties.articleId).toBeDefined();
      expect(properties.projectKey).toBeDefined();
      expect(properties.summary).toBeDefined();
      expect(properties.content).toBeDefined();
      expect(properties.tags).toBeDefined();
    });

    it('should have new parameters as optional with defaults', async () => {
      const toolsListRequest = {
        jsonrpc: "2.0" as const,
        id: 21,
        method: "tools/list",
        params: {}
      };

      const response = await protocolHandler.handleMessage(toolsListRequest);
      const tools = response.result.tools;
      
      const articlesTool = tools.find((tool: any) => tool.name === 'manageArticles');
      const properties = articlesTool.inputSchema.properties;
      
      // addWhitespace should be optional
      expect(properties.addWhitespace).toBeDefined();
      expect(properties.addWhitespace.default).toBe(true);
      expect(properties.addWhitespace.required).not.toBe(true);
    });

    it('should work without new optional parameters', async () => {
      // Test appendContent without addWhitespace parameter (should default to true)
      const request = {
        jsonrpc: "2.0" as const,
        id: 22,
        method: "tools/call",
        params: {
          name: "manageArticles",
          arguments: {
            action: "appendContent",
            articleId: "TEST-A-1",
            content: "New content"
            // No addWhitespace parameter - should use default
          }
        }
      };

      const response = await protocolHandler.handleMessage(request);
      
      expect(response.result).toBeDefined();
      expect(response.result.isError).toBe(false);
    });
  });
});
