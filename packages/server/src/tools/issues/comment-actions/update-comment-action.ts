import { getRepositoryContainer } from "../../../ports/container.js";
import { MCPError, ErrorType } from "../../../error-handling.js";

export interface UpdateCommentArgs {
  issueId: string;
  commentId: string;
  text: string;
}

export class UpdateCommentAction {
  async execute(args: UpdateCommentArgs): Promise<unknown> {
    if (!args.issueId) throw new MCPError("issueId is required for 'update' action", ErrorType.PARAMETER_ERROR, { code: "MISSING_ISSUE_ID" });
    if (!args.commentId) throw new MCPError("commentId is required for 'update' action", ErrorType.PARAMETER_ERROR, { code: "MISSING_COMMENT_ID" });
    if (!args.text) throw new MCPError("text is required for 'update' action", ErrorType.PARAMETER_ERROR, { code: "MISSING_TEXT" });
    return getRepositoryContainer().comments.update(args.issueId, args.commentId, args.text);
  }
}
