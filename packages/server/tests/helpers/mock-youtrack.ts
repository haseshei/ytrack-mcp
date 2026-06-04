/**
 * Mock YouTrack API for integration tests
 * 
 * This module provides a mock implementation of the YouTrack API
 * to allow integration tests to run without a live YouTrack instance.
 */

import { vi } from 'vitest';

// Mock data for tests
export const mockProjects = [
  {
    id: 'test-project-id',
    shortName: 'TEST',
    name: 'Test Project',
    description: 'A test project for integration tests'
  }
];

export const mockIssues = [
  {
    id: 'test-issue-1',
    idReadable: 'TEST-1',
    summary: 'Test Issue 1',
    description: 'Test issue description',
    project: { shortName: 'TEST' },
    customFields: []
  },
  {
    id: 'test-issue-2',
    idReadable: 'TEST-2',
    summary: 'Test Issue 2',
    description: 'Another test issue',
    project: { shortName: 'TEST' },
    customFields: []
  }
];

export const mockUser = {
  id: 'test-user-id',
  login: 'testuser',
  fullName: 'Test User',
  email: 'test@example.com'
};

export const mockWorkItems = [
  {
    id: 'work-item-1',
    duration: { minutes: 60 },
    date: Date.now(),
    text: 'Development work',
    author: mockUser
  }
];

export const mockComments = [
  {
    id: 'comment-1',
    text: 'Test comment',
    author: mockUser,
    created: Date.now()
  }
];

// Test hierarchy structure:
// Parent Article (TEST-A-1)
// ├── Child 1 (TEST-A-2)
// │   └── Grandchild (TEST-A-4)
// └── Child 2 (TEST-A-3)

export const mockArticles = [
  {
    id: 'article-1',
    idReadable: 'TEST-A-1',
    summary: 'Getting Started Guide',
    content: 'This is a comprehensive guide to getting started with our platform.',
    project: { id: 'test-project-id', shortName: 'TEST', name: 'Test Project' },
    reporter: { login: 'testuser', fullName: 'Test User' },
    created: Date.now() - 86400000 * 10,
    updated: Date.now() - 86400000 * 2,
    updatedBy: { login: 'testuser', fullName: 'Test User' },
    hasStar: false,
    tags: [{ name: 'documentation' }, { name: 'guide' }],
    // Hierarchy fields
    parentArticle: null,
    childArticles: [
      {
        id: 'article-2',
        idReadable: 'TEST-A-2',
        summary: 'API Reference',
        hasChildren: true
      },
      {
        id: 'article-3',
        idReadable: 'TEST-A-3',
        summary: 'Troubleshooting',
        hasChildren: false
      }
    ],
    hasChildren: true,
    ordinal: 0
  },
  {
    id: 'article-2',
    idReadable: 'TEST-A-2',
    summary: 'API Reference',
    content: 'Complete API reference documentation with examples.',
    project: { id: 'test-project-id', shortName: 'TEST', name: 'Test Project' },
    reporter: { login: 'testuser', fullName: 'Test User' },
    created: Date.now() - 86400000 * 5,
    updated: Date.now() - 86400000 * 1,
    updatedBy: { login: 'testuser', fullName: 'Test User' },
    hasStar: true,
    tags: [{ name: 'api' }, { name: 'reference' }],
    // Hierarchy fields
    parentArticle: {
      id: 'article-1',
      idReadable: 'TEST-A-1',
      summary: 'Getting Started Guide'
    },
    childArticles: [
      {
        id: 'article-4',
        idReadable: 'TEST-A-4',
        summary: 'REST API Endpoints',
        hasChildren: false
      }
    ],
    hasChildren: true,
    ordinal: 0
  },
  {
    id: 'article-3',
    idReadable: 'TEST-A-3',
    summary: 'Troubleshooting',
    content: 'Common issues and their solutions.',
    project: { id: 'test-project-id', shortName: 'TEST', name: 'Test Project' },
    reporter: { login: 'testuser', fullName: 'Test User' },
    created: Date.now() - 86400000 * 4,
    updated: Date.now() - 86400000 * 1,
    updatedBy: { login: 'testuser', fullName: 'Test User' },
    hasStar: false,
    tags: [{ name: 'troubleshooting' }],
    // Hierarchy fields
    parentArticle: {
      id: 'article-1',
      idReadable: 'TEST-A-1',
      summary: 'Getting Started Guide'
    },
    childArticles: [],
    hasChildren: false,
    ordinal: 1
  },
  {
    id: 'article-4',
    idReadable: 'TEST-A-4',
    summary: 'REST API Endpoints',
    content: 'Detailed documentation of all REST API endpoints.',
    project: { id: 'test-project-id', shortName: 'TEST', name: 'Test Project' },
    reporter: { login: 'testuser', fullName: 'Test User' },
    created: Date.now() - 86400000 * 3,
    updated: Date.now() - 86400000 * 1,
    updatedBy: { login: 'testuser', fullName: 'Test User' },
    hasStar: false,
    tags: [{ name: 'api' }, { name: 'endpoints' }],
    // Hierarchy fields
    parentArticle: {
      id: 'article-2',
      idReadable: 'TEST-A-2',
      summary: 'API Reference'
    },
    childArticles: [],
    hasChildren: false,
    ordinal: 0
  }
];

/**
 * Mock the undici request function used by YouTrack client
 */
export function mockYouTrackAPI() {
  // Mock the undici request module
  vi.mock('undici', () => ({
    request: vi.fn(async (url: string, options: any) => {
      const path = url.replace(/^https?:\/\/[^/]+/, '');
      const method = options?.method || 'GET';
      
      // Mock responses based on path and method
      let statusCode = 200;
      let responseBody: any = {};
      
      // Projects endpoints
      if (path.startsWith('/api/admin/projects')) {
        if (method === 'GET') {
          if (path.includes('?')) {
            // List projects
            responseBody = mockProjects;
          } else {
            // Get single project
            const projectKey = path.split('/').pop();
            responseBody = mockProjects.find(p => p.shortName === projectKey) || null;
            if (!responseBody) statusCode = 404;
          }
        } else if (method === 'POST') {
          // Create project
          responseBody = { ...mockProjects[0], id: 'new-project-id' };
        }
      }
      
      // Issues endpoints
      else if (path.startsWith('/api/issues')) {
        if (method === 'GET') {
          if (path.includes('?')) {
            // Search issues
            responseBody = mockIssues;
          } else {
            // Get single issue
            const issueId = path.split('/').pop()?.split('?')[0];
            responseBody = mockIssues.find(i => i.idReadable === issueId) || null;
            if (!responseBody) statusCode = 404;
          }
        } else if (method === 'POST') {
          // Create issue
          responseBody = { ...mockIssues[0], id: 'new-issue-id', idReadable: 'TEST-999' };
        }
      }
      
      // Work items endpoints
      else if (path.includes('/timeTracking/workItems')) {
        if (method === 'GET') {
          responseBody = mockWorkItems;
        } else if (method === 'POST') {
          responseBody = { ...mockWorkItems[0], id: 'new-work-item-id' };
        }
      }
      
      // Comments endpoints
      else if (path.includes('/comments')) {
        if (method === 'GET') {
          responseBody = mockComments;
        } else if (method === 'POST') {
          responseBody = { ...mockComments[0], id: 'new-comment-id' };
        }
      }
      
      // User endpoints
      else if (path.startsWith('/api/admin/users/me')) {
        responseBody = mockUser;
      }
      
      // Articles endpoints
      else if (path.startsWith('/api/articles')) {
        const articleIdMatch = path.match(/\/api\/articles\/([^/]+)/);
        const articleId = articleIdMatch ? articleIdMatch[1].split('?')[0] : null;
        
        // Get child articles
        if (path.includes('/childArticles')) {
          const parentArticle = mockArticles.find(a => a.idReadable === articleId || a.id === articleId);
          if (!parentArticle) {
            statusCode = 404;
            responseBody = { error: 'Article not found' };
          } else {
            responseBody = parentArticle.childArticles || [];
          }
        }
        // Get parent article
        else if (path.includes('/parentArticle') && method === 'GET') {
          const childArticle = mockArticles.find(a => a.idReadable === articleId || a.id === articleId);
          if (!childArticle) {
            statusCode = 404;
            responseBody = { error: 'Article not found' };
          } else {
            responseBody = childArticle.parentArticle || null;
          }
        }
        // Set parent article
        else if (path.includes('/parentArticle') && method === 'POST') {
          const childArticle = mockArticles.find(a => a.idReadable === articleId || a.id === articleId);
          if (!childArticle) {
            statusCode = 404;
            responseBody = { error: 'Article not found' };
          } else {
            const body = options?.body ? JSON.parse(options.body) : {};
            const parentId = body.id;
            const parentArticle = mockArticles.find(a => a.id === parentId);
            
            if (!parentArticle) {
              statusCode = 404;
              responseBody = { error: 'Parent article not found' };
            } else {
              // Return updated child article with new parent
              responseBody = {
                ...childArticle,
                parentArticle: {
                  id: parentArticle.id,
                  idReadable: parentArticle.idReadable,
                  summary: parentArticle.summary
                }
              };
            }
          }
        }
        // Remove parent article
        else if (path.includes('/parentArticle') && method === 'DELETE') {
          const childArticle = mockArticles.find(a => a.idReadable === articleId || a.id === articleId);
          if (!childArticle) {
            statusCode = 404;
            responseBody = { error: 'Article not found' };
          } else {
            // Return updated child article without parent
            responseBody = {
              ...childArticle,
              parentArticle: null
            };
          }
        }
        // Get single article
        else if (articleId && method === 'GET') {
          const article = mockArticles.find(a => a.idReadable === articleId || a.id === articleId);
          if (!article) {
            statusCode = 404;
            responseBody = { error: 'Article not found' };
          } else {
            responseBody = article;
          }
        }
        // List articles
        else if (method === 'GET') {
          responseBody = mockArticles;
        }
        // Create article
        else if (method === 'POST') {
          const body = options?.body ? JSON.parse(options.body) : {};
          const parentId = body.parentArticle?.id;
          let parentArticle: { id: string; idReadable: string; summary: string } | null = null;
          
          if (parentId) {
            const parent = mockArticles.find(a => a.id === parentId);
            if (!parent) {
              statusCode = 404;
              responseBody = { error: 'Parent article not found' };
            } else {
              parentArticle = {
                id: parent.id,
                idReadable: parent.idReadable,
                summary: parent.summary
              };
            }
          }
          
          if (statusCode === 200) {
            responseBody = {
              ...mockArticles[0],
              id: 'new-article-id',
              idReadable: 'TEST-A-999',
              summary: body.summary || 'New Article',
              content: body.content || '',
              parentArticle,
              childArticles: [],
              hasChildren: false
            };
          }
        }
        // Update article
        else if (method === 'POST' && articleId) {
          const article = mockArticles.find(a => a.idReadable === articleId || a.id === articleId);
          if (!article) {
            statusCode = 404;
            responseBody = { error: 'Article not found' };
          } else {
            const body = options?.body ? JSON.parse(options.body) : {};
            responseBody = {
              ...article,
              ...body
            };
          }
        }
      }
      
      // Tags endpoint
      else if (path.startsWith('/api/tags')) {
        responseBody = [
          { id: 'tag-1', name: 'documentation' },
          { id: 'tag-2', name: 'api' },
          { id: 'tag-3', name: 'tutorial' },
          { id: 'tag-4', name: 'guide' },
          { id: 'tag-5', name: 'reference' },
          { id: 'tag-6', name: 'troubleshooting' },
          { id: 'tag-7', name: 'endpoints' },
        ];
      }

      // Default 404 for unknown endpoints
      else {
        statusCode = 404;
        responseBody = { error: 'Not found' };
      }
      
      // Return mock response
      return {
        statusCode,
        body: {
          text: async () => JSON.stringify(responseBody)
        }
      };
    })
  }));
}

/**
 * Setup mock environment variables for tests
 */
export function setupMockEnvironment() {
  process.env.YT_BASE = 'https://test.youtrack.cloud';
  process.env.YT_TOKEN = 'test-token-12345';
}

/**
 * Clean up mock environment
 */
export function cleanupMockEnvironment() {
  delete process.env.YT_BASE;
  delete process.env.YT_TOKEN;
}
