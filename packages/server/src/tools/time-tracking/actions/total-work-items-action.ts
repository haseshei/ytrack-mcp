import { getRepositoryContainer } from "../../../ports/container.js";
import { TIME } from "../../../config/index.js";

export interface TotalWorkItemsArgs {
  issueId: string;
  userLogin?: string;
}

export class TotalWorkItemsAction {
  async execute(args: TotalWorkItemsArgs): Promise<Record<string, unknown>> {
    const { issueId, userLogin } = args;
    const workItems = getRepositoryContainer().workItems;

    if (userLogin) {
      const totalMinutes = await workItems.timeByUser(issueId, userLogin);
      return { issueId, userLogin, totalMinutes, totalHours: Math.round(totalMinutes / TIME.MINUTES_PER_HOUR * TIME.HOUR_DECIMAL_PLACES) / TIME.HOUR_DECIMAL_PLACES };
    }

    const totalMinutes = await workItems.totalTime(issueId);
    return { issueId, totalMinutes, totalHours: Math.round(totalMinutes / TIME.MINUTES_PER_HOUR * TIME.HOUR_DECIMAL_PLACES) / TIME.HOUR_DECIMAL_PLACES };
  }
}
