/**
 * YouTrack HTTP adapter for IProjectRepository.
 *
 * Delegates to the existing module-level functions in src/youtrack/projects.ts.
 */

import { IProjectRepository } from "../../ports/project-repository.js";
import { Project, User } from "../../youtrack/types.js";
import {
  ProjectCreationOptions,
  ProjectCreationResult,
  ProjectCapabilities,
  ProjectFieldValues,
  listProjects,
  getProject,
  getProjectStates,
  getProjectMembers,
  getProjectVersions,
  getProjectStats,
  createProject,
  assessProjectCapabilities,
  getProjectFieldValues,
} from "../../youtrack/projects.js";

export class YouTrackProjectRepository implements IProjectRepository {
  async list(): Promise<Project[]> {
    return listProjects();
  }

  async get(projectKey: string): Promise<Project> {
    return getProject(projectKey);
  }

  async getStates(projectKey: string): Promise<unknown[]> {
    return getProjectStates(projectKey);
  }

  async getMembers(projectKey: string): Promise<User[]> {
    return getProjectMembers(projectKey);
  }

  async getVersions(projectKey: string): Promise<unknown[]> {
    return getProjectVersions(projectKey);
  }

  async getStats(projectKey: string): Promise<unknown> {
    return getProjectStats(projectKey);
  }

  async create(options: ProjectCreationOptions): Promise<ProjectCreationResult> {
    return createProject(options);
  }

  async assessCapabilities(projectKey: string): Promise<ProjectCapabilities> {
    return assessProjectCapabilities(projectKey);
  }

  async getFieldValues(projectKey: string): Promise<ProjectFieldValues> {
    return getProjectFieldValues(projectKey);
  }
}
