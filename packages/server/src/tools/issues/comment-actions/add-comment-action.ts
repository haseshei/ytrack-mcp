import { getRepositoryContainer } from "../../../ports/container.js";
import { MCPError, ErrorType } from "../../../error-handling.js";

export interface AddCommentArgs {
  issueId: string;
  text: string;
}

export class AddCommentAction {
  async execute(args: AddCommentArgs): Promise<unknown> {
    if (!args.issueId) throw new MCPError("issueId is required for 'add' action", ErrorType.PARAMETER_ERROR, { code: "MISSING_ISSUE_ID" });
    if (!args.text) throw new MCPError("text is required for 'add' action", ErrorType.PARAMETER_ERROR, { code: "MISSING_TEXT" });
    return getRepositoryContainer().comments.add(args.issueId, args.text);
  }
}
