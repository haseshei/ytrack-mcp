// Project management operations

import { getYouTrackClient } from "./client.js";
import { Project, User } from "./types.js";

const client = () => getYouTrackClient();

export async function listProjects(): Promise<Project[]> {
  const fields = client().getStandardFields('project');
  return client().request(`/api/admin/projects?fields=${fields}`);
}

export async function getProject(projectKey: string): Promise<Project> {
  const projects = await listProjects();
  const project = projects.find(p => p.shortName === projectKey);
  if (!project) throw new Error(`Project not found: ${projectKey}`);
  return project;
}

export async function getProjectStates(projectKey: string): Promise<any[]> {
  const project = await getProject(projectKey);
  return client().request(
    `/api/admin/projects/${project.id}/customFields?fields=field(name,fieldType(valueType)),bundle(values(name))`
  );
}

export async function getProjectMembers(projectKey: string): Promise<User[]> {
  const project = await getProject(projectKey);
  const result = await client().request(
    `/api/admin/projects/${project.id}/team?fields=users(login,fullName,email)`
  );
  return result.users || [];
}

export async function getProjectVersions(projectKey: string): Promise<any[]> {
  const project = await getProject(projectKey);
  return client().request(
    `/api/admin/projects/${project.id}/versions?fields=name,description,released,releaseDate`
  );
}

// Project statistics
export async function getProjectStats(projectKey: string): Promise<any> {
  const { YouTrackQueryBuilder } = await import("./query-builder.js");
  
  // Get various counts
  const totalQuery = YouTrackQueryBuilder.projectIssues(projectKey).build();
  const openQuery = new YouTrackQueryBuilder().inProject(projectKey).unresolved().build();
  const overdueQuery = YouTrackQueryBuilder.overdueIssues(projectKey).build();
  
  const [total, open, overdue] = await Promise.all([
    client().request(`/api/issues?query=${encodeURIComponent(totalQuery.query)}&top=0`),
    client().request(`/api/issues?query=${encodeURIComponent(openQuery.query)}&top=0`),
    client().request(`/api/issues?query=${encodeURIComponent(overdueQuery.query)}&top=0`)
  ]);
  
  return {
    projectKey,
    totalIssues: total.length,
    openIssues: open.length,
    overdueIssues: overdue.length,
    completedIssues: total.length - open.length
  };
}