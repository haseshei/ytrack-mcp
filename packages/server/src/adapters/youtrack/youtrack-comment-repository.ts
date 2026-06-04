/**
 * YouTrack HTTP adapter for ICommentRepository.
 */

import { ICommentRepository } from "../../ports/comment-repository.js";
import { Comment } from "../../youtrack/types.js";
import {
  getIssueComments,
  addComment,
  updateComment,
  deleteComment,
} from "../../youtrack/comments.js";

export class YouTrackCommentRepository implements ICommentRepository {
  async list(issueId: string): Promise<Comment[]> {
    return getIssueComments(issueId);
  }

  async add(issueId: string, text: string): Promise<Comment> {
    return addComment(issueId, text);
  }

  async update(issueId: string, commentId: string, text: string): Promise<Comment> {
    return updateComment(issueId, commentId, text);
  }

  async delete(issueId: string, commentId: string): Promise<void> {
    return deleteComment(issueId, commentId);
  }
}
