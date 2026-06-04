import { getRepositoryContainer } from "../../../ports/container.js";

export interface GetWorkItemsArgs {
  issueId: string;
}

export class GetWorkItemsAction {
  async execute(args: GetWorkItemsArgs): Promise<{ workItems: unknown[]; returned: number }> {
    const items = await getRepositoryContainer().workItems.list(args.issueId);
    return { workItems: items, returned: items.length };
  }
}
