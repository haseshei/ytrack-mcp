import { getRepositoryContainer } from "../../../ports/container.js";
import { YouTrackIssue } from "../../../youtrack/types.js";
import { MCPError, ErrorType } from "../../../error-handling.js";

export interface GetIssueArgs {
  id: string;
}

export class GetIssueAction {
  async execute(args: GetIssueArgs): Promise<YouTrackIssue> {
    if (!args.id) throw new MCPError("id is required for 'get' action", ErrorType.PARAMETER_ERROR, { code: "MISSING_ID" });
    return getRepositoryContainer().issues.get(args.id);
  }
}
