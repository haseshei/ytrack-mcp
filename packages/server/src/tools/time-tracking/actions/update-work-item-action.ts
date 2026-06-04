import { getRepositoryContainer } from "../../../ports/container.js";
import { MCPError, ErrorType } from "../../../error-handling.js";

export interface UpdateWorkItemArgs {
  issueId: string;
  workItemId?: string;
  minutes?: number;
  description?: string;
}

export class UpdateWorkItemAction {
  async execute(args: UpdateWorkItemArgs): Promise<unknown> {
    const { issueId, workItemId, minutes, description } = args;
    if (!workItemId) throw new MCPError("workItemId is required for 'update' action", ErrorType.PARAMETER_ERROR, { code: "MISSING_WORK_ITEM_ID" });
    if (minutes === undefined) throw new MCPError("minutes is required for 'update' action", ErrorType.PARAMETER_ERROR, { code: "MISSING_MINUTES" });
    return getRepositoryContainer().workItems.update(issueId, workItemId, minutes, description);
  }
}
