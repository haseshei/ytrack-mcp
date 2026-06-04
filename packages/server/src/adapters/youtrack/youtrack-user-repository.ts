/**
 * YouTrack HTTP adapter for IUserRepository.
 */

import { IUserRepository } from "../../ports/user-repository.js";
import { User } from "../../youtrack/types.js";
import { getCurrentUser } from "../../youtrack/users.js";

export class YouTrackUserRepository implements IUserRepository {
  async getCurrent(): Promise<User> {
    return getCurrentUser();
  }
}
