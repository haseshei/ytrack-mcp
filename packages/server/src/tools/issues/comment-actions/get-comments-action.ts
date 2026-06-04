import { getRepositoryContainer } from "../../../ports/container.js";
import { MCPError, ErrorType } from "../../../error-handling.js";
import { Comment } from "../../../youtrack/types.js";

export interface GetCommentsArgs {
  issueId: string;
}

export class GetCommentsAction {
  async execute(args: GetCommentsArgs): Promise<{ comments: Comment[]; returned: number }> {
    if (!args.issueId) throw new MCPError("issueId is required for 'get' action", ErrorType.PARAMETER_ERROR, { code: "MISSING_ISSUE_ID" });
    const comments = await getRepositoryContainer().comments.list(args.issueId);
    return { comments, returned: comments.length };
  }
}
