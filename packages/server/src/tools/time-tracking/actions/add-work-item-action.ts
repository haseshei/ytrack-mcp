import { getRepositoryContainer } from "../../../ports/container.js";
import { MCPError, ErrorType } from "../../../error-handling.js";

export interface AddWorkItemArgs {
  issueId: string;
  minutes: number;
  description?: string;
  date?: string;
  workType?: string;
}

export class AddWorkItemAction {
  async execute(args: AddWorkItemArgs): Promise<unknown> {
    const { issueId, minutes, description, date, workType = "Development" } = args;
    if (!minutes) throw new MCPError("minutes is required for 'add' action", ErrorType.PARAMETER_ERROR, { code: "MISSING_MINUTES" });
    return getRepositoryContainer().workItems.add(issueId, minutes, description, date, workType);
  }
}
