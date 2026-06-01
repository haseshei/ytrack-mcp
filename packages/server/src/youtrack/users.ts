// User management operations

import { getYouTrackClient } from "./client.js";
import { User } from "./types.js";
import { LIMITS } from "../config/index.js";

const client = () => getYouTrackClient();

export async function listUsers(): Promise<User[]> {
  const fields = client().getStandardFields('user');
  return client().request(`/api/users?fields=${fields}&top=${LIMITS.DEFAULT_ISSUE_LIMIT}`);
}

export async function getUser(login: string): Promise<User> {
  const fields = client().getStandardFields('user');
  return client().request(`/api/users/${encodeURIComponent(login)}?fields=${fields}`);
}

export async function getCurrentUser(): Promise<User> {
  const fields = client().getStandardFields('user');
  return client().request(`/api/users/me?fields=${fields}`);
}

// User statistics and activity
export async function getUserStats(login: string): Promise<any> {
  const { YouTrackQueryBuilder } = await import("./query-builder.js");
  
  const assignedQuery = new YouTrackQueryBuilder().assignedTo(login).unresolved().build();
  const recentQuery = new YouTrackQueryBuilder()
    .assignedTo(login)
    .updatedWithin(7, 'days')
    .build();
  
  const [assigned, recent] = await Promise.all([
    client().request(`/api/issues?query=${encodeURIComponent(assignedQuery.query)}&top=0`),
    client().request(`/api/issues?query=${encodeURIComponent(recentQuery.query)}&top=0`)
  ]);
  
  return {
    login,
    assignedIssues: assigned.length,
    recentActivity: recent.length
  };
}