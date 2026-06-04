/**
 * Outbound port for YouTrack user operations.
 */

import { User } from "../youtrack/types.js";

export interface IUserRepository {
  getCurrent(): Promise<User>;
}
