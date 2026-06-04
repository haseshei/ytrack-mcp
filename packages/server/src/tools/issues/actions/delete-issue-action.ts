import { getRepositoryContainer } from "../../../ports/container.js";
import { MCPError, ErrorType } from "../../../error-handling.js";

export interface DeleteIssueArgs {
  id: string;
}

export class DeleteIssueAction {
  async execute(args: DeleteIssueArgs): Promise<string> {
    if (!args.id) throw new MCPError("id is required for 'delete' action", ErrorType.PARAMETER_ERROR, { code: "MISSING_ID" });
    await getRepositoryContainer().issues.delete(args.id);
    return `Deleted issue ${args.id}`;
  }
}
