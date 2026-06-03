// Comment management operations

import { getYouTrackClient } from "./client.js";
import { Comment } from "./types.js";

const client = () => getYouTrackClient();

export async function getIssueComments(id: string): Promise<Comment[]> {
  const fields = client().getStandardFields('comment');
  return client().request(`/api/issues/${encodeURIComponent(id)}/comments?fields=${fields}`);
}

export async function addComment(id: string, text: string): Promise<Comment> {
  const comment = await client().request(
    `/api/issues/${encodeURIComponent(id)}/comments`, 
    { method: "POST", body: { text } }
  );
  return comment;
}

export async function updateComment(issueId: string, commentId: string, text: string): Promise<Comment> {
  const comment = await client().request(
    `/api/issues/${encodeURIComponent(issueId)}/comments/${encodeURIComponent(commentId)}`,
    { method: "POST", body: { text } }
  );
  return comment;
}

export async function deleteComment(issueId: string, commentId: string): Promise<void> {
  await client().request(
    `/api/issues/${encodeURIComponent(issueId)}/comments/${encodeURIComponent(commentId)}`,
    { method: "DELETE" }
  );
}

// Convenience methods
export async function addWorkflowComment(issueId: string, action: string, details?: string): Promise<Comment> {
  const text = details ? `${action}: ${details}` : action;
  return addComment(issueId, text);
}

export async function addStatusComment(issueId: string, oldState: string, newState: string): Promise<Comment> {
  return addComment(issueId, `Status changed from ${oldState} to ${newState}`);
}