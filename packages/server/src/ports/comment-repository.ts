/**
 * Outbound port for YouTrack comment operations.
 */

import { Comment } from "../youtrack/types.js";

export interface ICommentRepository {
  list(issueId: string): Promise<Comment[]>;
  add(issueId: string, text: string): Promise<Comment>;
  update(issueId: string, commentId: string, text: string): Promise<Comment>;
  delete(issueId: string, commentId: string): Promise<void>;
}
