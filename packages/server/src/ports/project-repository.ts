/**
 * Outbound port for YouTrack project operations.
 */

import { Project, User } from "../youtrack/types.js";
import { ProjectCreationOptions, ProjectCreationResult, ProjectCapabilities, ProjectFieldValues } from "../youtrack/projects.js";

export interface IProjectRepository {
  list(): Promise<Project[]>;
  get(projectKey: string): Promise<Project>;
  getStates(projectKey: string): Promise<unknown[]>;
  getMembers(projectKey: string): Promise<User[]>;
  getVersions(projectKey: string): Promise<unknown[]>;
  getStats(projectKey: string): Promise<unknown>;
  create(options: ProjectCreationOptions): Promise<ProjectCreationResult>;
  assessCapabilities(projectKey: string): Promise<ProjectCapabilities>;
  getFieldValues(projectKey: string): Promise<ProjectFieldValues>;
}
