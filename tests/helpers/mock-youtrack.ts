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
    tags: [{ name: 'documentation' }, { name: 'guide' }]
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
    tags: [{ name: 'api' }, { name: 'reference' }]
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
