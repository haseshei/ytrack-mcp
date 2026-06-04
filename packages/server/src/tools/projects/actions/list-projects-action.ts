import { getRepositoryContainer } from "../../../ports/container.js";
import { Project } from "../../../youtrack/types.js";

export class ListProjectsAction {
  async execute(_args: Record<string, unknown>): Promise<{ projects: Project[]; returned: number }> {
    const projectList = await getRepositoryContainer().projects.list();
    return { projects: projectList, returned: projectList.length };
  }
}
