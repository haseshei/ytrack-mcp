import { getRepositoryContainer } from "../../../ports/container.js";
import { MCPError, ErrorType } from "../../../error-handling.js";

export interface DeleteCommentArgs {
  issueId: string;
  commentId: string;
}

export class DeleteCommentAction {
  async execute(args: DeleteCommentArgs): Promise<{ success: boolean; message: string }> {
    if (!args.issueId) throw new MCPError("issueId is required for 'delete' action", ErrorType.PARAMETER_ERROR, { code: "MISSING_ISSUE_ID" });
    if (!args.commentId) throw new MCPError("commentId is required for 'delete' action", ErrorType.PARAMETER_ERROR, { code: "MISSING_COMMENT_ID" });
    await getRepositoryContainer().comments.delete(args.issueId, args.commentId);
    return { success: true, message: `Comment ${args.commentId} deleted successfully` };
  }
}
