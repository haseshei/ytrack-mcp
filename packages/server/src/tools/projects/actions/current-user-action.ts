import { getRepositoryContainer } from "../../../ports/container.js";

export class CurrentUserAction {
  async execute(_args: Record<string, unknown>): Promise<unknown> {
    return getRepositoryContainer().users.getCurrent();
  }
}
