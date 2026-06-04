import { getRepositoryContainer } from "../../../ports/container.js";
import { MCPError, ErrorType } from "../../../error-handling.js";

export interface DeleteWorkItemArgs {
  issueId: string;
  workItemId?: string;
}

export class DeleteWorkItemAction {
  async execute(args: DeleteWorkItemArgs): Promise<{ success: boolean; message: string }> {
    if (!args.workItemId) throw new MCPError("workItemId is required for 'delete' action", ErrorType.PARAMETER_ERROR, { code: "MISSING_WORK_ITEM_ID" });
    await getRepositoryContainer().workItems.delete(args.issueId, args.workItemId);
    return { success: true, message: "Work item deleted" };
  }
}
