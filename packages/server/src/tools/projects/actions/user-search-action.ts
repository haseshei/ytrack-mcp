import { getYouTrackClient } from "../../../youtrack/client.js";
import { MCPError, ErrorType } from "../../../error-handling.js";

export interface UserSearchArgs {
  query: string;
  top?: number;
}

export interface UserSearchResult {
  id: string;
  login: string;
  fullName: string | null;
  email: string | null;
}

const MAX_TOP = 50;
const DEFAULT_TOP = 10;

export class UserSearchAction {
  async execute(args: UserSearchArgs): Promise<{ message: string; users: UserSearchResult[] }> {
    if (!args.query || args.query.trim() === "") {
      throw new MCPError(
        "query is required for 'userSearch' action",
        ErrorType.PARAMETER_ERROR,
        { code: "MISSING_QUERY" }
      );
    }

    const top = Math.min(args.top ?? DEFAULT_TOP, MAX_TOP);
    const client = getYouTrackClient();

    const users: any[] = await client.request(
      `/api/users?query=${encodeURIComponent(args.query)}&fields=id,login,fullName,email,avatarUrl&$top=${top}`
    );

    const userList = Array.isArray(users) ? users : [];

    const message =
      userList.length === 0
        ? `No users found for query "${args.query}"`
        : `Found ${userList.length} user${userList.length === 1 ? "" : "s"}: ` +
          userList
            .map((u) => (u.fullName ? `${u.login} (${u.fullName})` : u.login))
            .join(", ");

    return {
      message,
      users: userList.map((u) => ({
        id: u.id ?? "",
        login: u.login ?? "",
        fullName: u.fullName ?? null,
        email: u.email ?? null,
      })),
    };
  }
}
