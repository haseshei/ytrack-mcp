/**
 * Unit tests for YouTrack client article extensions
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { YouTrackClient } from '../../src/youtrack/client.js';
import { createLogger, LogLevel } from '../../src/logging/logger.js';

describe('YouTrackClient article extensions', () => {
  let client: YouTrackClient;

  beforeEach(() => {
    // Create client with test configuration
    client = new YouTrackClient(
      'https://test.youtrack.com',
      'test-token',
      createLogger('TestClient', LogLevel.ERROR)
    );
  });

  describe('getStandardFields', () => {
    it('should return article fields without content when includeDescription is false', () => {
      const fields = client.getStandardFields('article', false);
      
      expect(fields).toBeDefined();
      expect(fields).toContain('id');
      expect(fields).toContain('idReadable');
      expect(fields).toContain('summary');
      expect(fields).toContain('project');
      expect(fields).toContain('reporter');
      expect(fields).toContain('created');
      expect(fields).toContain('updated');
      expect(fields).toContain('hasStar');
      expect(fields).toContain('tags');
      expect(fields).not.toContain('content');
    });

    it('should return article fields with content when includeDescription is true', () => {
      const fields = client.getStandardFields('article', true);
      
      expect(fields).toBeDefined();
      expect(fields).toContain('id');
      expect(fields).toContain('idReadable');
      expect(fields).toContain('summary');
      expect(fields).toContain('content');
      expect(fields).toContain('project');
      expect(fields).toContain('reporter');
      expect(fields).toContain('created');
      expect(fields).toContain('updated');
      expect(fields).toContain('updatedBy');
      expect(fields).toContain('hasStar');
      expect(fields).toContain('visibility');
      expect(fields).toContain('tags');
    });

    it('should return comma-separated field list', () => {
      const fields = client.getStandardFields('article', false);
      
      expect(fields).toMatch(/^[a-zA-Z0-9,()]+$/);
      expect(fields.split(',')).toBeInstanceOf(Array);
    });
  });

  describe('transformArticle', () => {
    it('should correctly transform API response to YouTrackArticle', () => {
      const apiResponse = {
        id: '226-0',
        idReadable: 'NP-A-1',
        summary: 'Test Article',
        content: 'Test content',
        project: {
          id: '81-1',
          shortName: 'NP',
          name: 'New Project'
        },
        reporter: {
          login: 'john.doe',
          fullName: 'John Doe'
        },
        created: 1593001508713,
        updated: 1605620052796,
        updatedBy: {
          login: 'jane.smith',
          fullName: 'Jane Smith'
        },
        hasStar: true,
        visibility: null,
        tags: [{ name: 'documentation' }, { name: 'getting-started' }]
      };

      const transformed = client.transformArticle(apiResponse);

      expect(transformed.id).toBe('226-0');
      expect(transformed.idReadable).toBe('NP-A-1');
      expect(transformed.summary).toBe('Test Article');
      expect(transformed.content).toBe('Test content');
      expect(transformed.project).toEqual({
        id: '81-1',
        shortName: 'NP',
        name: 'New Project'
      });
      expect(transformed.reporter).toEqual({
        login: 'john.doe',
        fullName: 'John Doe'
      });
      expect(transformed.created).toBe(1593001508713);
      expect(transformed.updated).toBe(1605620052796);
      expect(transformed.updatedBy).toEqual({
        login: 'jane.smith',
        fullName: 'Jane Smith'
      });
      expect(transformed.hasStar).toBe(true);
      expect(transformed.visibility).toBeNull();
      expect(transformed.tags).toEqual(['documentation', 'getting-started']);
    });

    it('should compute hasContent field correctly', () => {
      const withContent = client.transformArticle({
        id: '226-0',
        idReadable: 'NP-A-1',
        summary: 'Test',
        content: 'Some content',
        project: { id: '81-1', shortName: 'NP', name: 'Project' },
        created: Date.now(),
        updated: Date.now(),
        hasStar: false,
        tags: []
      });

      const withoutContent = client.transformArticle({
        id: '226-1',
        idReadable: 'NP-A-2',
        summary: 'Test',
        content: undefined,
        project: { id: '81-1', shortName: 'NP', name: 'Project' },
        created: Date.now(),
        updated: Date.now(),
        hasStar: false,
        tags: []
      });

      expect(withContent.hasContent).toBe(true);
      expect(withoutContent.hasContent).toBe(false);
    });

    it('should compute contentLength field correctly', () => {
      const shortContent = client.transformArticle({
        id: '226-0',
        idReadable: 'NP-A-1',
        summary: 'Test',
        content: 'Short',
        project: { id: '81-1', shortName: 'NP', name: 'Project' },
        created: Date.now(),
        updated: Date.now(),
        hasStar: false,
        tags: []
      });

      const longContent = client.transformArticle({
        id: '226-1',
        idReadable: 'NP-A-2',
        summary: 'Test',
        content: 'A'.repeat(5000),
        project: { id: '81-1', shortName: 'NP', name: 'Project' },
        created: Date.now(),
        updated: Date.now(),
        hasStar: false,
        tags: []
      });

      const noContent = client.transformArticle({
        id: '226-2',
        idReadable: 'NP-A-3',
        summary: 'Test',
        content: undefined,
        project: { id: '81-1', shortName: 'NP', name: 'Project' },
        created: Date.now(),
        updated: Date.now(),
        hasStar: false,
        tags: []
      });

      expect(shortContent.contentLength).toBe(5);
      expect(longContent.contentLength).toBe(5000);
      expect(noContent.contentLength).toBe(0);
    });

    it('should compute isRecent field correctly for recent articles', () => {
      const now = Date.now();
      const twoDaysAgo = now - (2 * 24 * 60 * 60 * 1000);

      const recentArticle = client.transformArticle({
        id: '226-0',
        idReadable: 'NP-A-1',
        summary: 'Recent Article',
        project: { id: '81-1', shortName: 'NP', name: 'Project' },
        created: twoDaysAgo,
        updated: twoDaysAgo,
        hasStar: false,
        tags: []
      });

      expect(recentArticle.isRecent).toBe(true);
    });

    it('should compute isRecent field correctly for old articles', () => {
      const now = Date.now();
      const tenDaysAgo = now - (10 * 24 * 60 * 60 * 1000);

      const oldArticle = client.transformArticle({
        id: '226-0',
        idReadable: 'NP-A-1',
        summary: 'Old Article',
        project: { id: '81-1', shortName: 'NP', name: 'Project' },
        created: tenDaysAgo,
        updated: tenDaysAgo,
        hasStar: false,
        tags: []
      });

      expect(oldArticle.isRecent).toBe(false);
    });

    it('should handle articles without optional fields', () => {
      const minimal = client.transformArticle({
        id: '226-0',
        idReadable: 'NP-A-1',
        summary: 'Minimal Article',
        project: { id: '81-1', shortName: 'NP', name: 'Project' },
        created: Date.now(),
        updated: Date.now(),
        hasStar: false,
        tags: []
      });

      expect(minimal.reporter).toBeUndefined();
      expect(minimal.updatedBy).toBeUndefined();
      expect(minimal.content).toBeUndefined();
      expect(minimal.visibility).toBeUndefined();
      expect(minimal.tags).toEqual([]);
    });

    it('should handle empty tags array', () => {
      const noTags = client.transformArticle({
        id: '226-0',
        idReadable: 'NP-A-1',
        summary: 'No Tags',
        project: { id: '81-1', shortName: 'NP', name: 'Project' },
        created: Date.now(),
        updated: Date.now(),
        hasStar: false,
        tags: []
      });

      expect(noTags.tags).toEqual([]);
    });

    it('should transform tags from objects to strings', () => {
      const withTags = client.transformArticle({
        id: '226-0',
        idReadable: 'NP-A-1',
        summary: 'Tagged Article',
        project: { id: '81-1', shortName: 'NP', name: 'Project' },
        created: Date.now(),
        updated: Date.now(),
        hasStar: false,
        tags: [
          { name: 'tag1' },
          { name: 'tag2' },
          { name: 'tag3' }
        ]
      });

      expect(withTags.tags).toEqual(['tag1', 'tag2', 'tag3']);
    });
  });
});
