// Get current user tool

import { registerTool } from "../registry.js";

registerTool(
  "getCurrentUser",
  "Get details for the current authenticated user including login name, full name, email, and permissions. Use this to identify who is making requests or to get the current user's login for assignment operations.",
  "users",
  {},
  async () => {
    const { getCurrentUser } = await import("../../youtrack/users.js");
    return getCurrentUser();
  },
  {
    title: "Get Current User",
    annotations: { readOnlyHint: true }
  }
);
