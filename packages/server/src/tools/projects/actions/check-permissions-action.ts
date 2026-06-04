import { getYouTrackClient } from "../../../youtrack/client.js";
import { getRepositoryContainer } from "../../../ports/container.js";
import { MCPError, ErrorType } from "../../../error-handling.js";

export interface CheckPermissionsArgs {
  project: string;
}

interface ProjectRole {
  id: string;
  name: string;
  permissions: Array<{ key: string; name: string }>;
}

export class CheckPermissionsAction {
  async execute(args: CheckPermissionsArgs): Promise<unknown> {
    if (!args.project) {
      throw new MCPError(
        "project is required for 'checkPermissions' action",
        ErrorType.PARAMETER_ERROR,
        { code: "MISSING_PROJECT" }
      );
    }

    const client = getYouTrackClient();

    // Resolve current user
    const currentUser = await getRepositoryContainer().users.getCurrent();
    const userLogin = (currentUser as any).login ?? "unknown";

    // Resolve project shortName → id
    const projects: Array<{ id: string; shortName: string; name: string }> =
      await client.request(
        `/api/admin/projects?query=${encodeURIComponent(args.project)}&fields=id,shortName,name`
      );

    const project = Array.isArray(projects)
      ? projects.find(
          (p) => p.shortName?.toLowerCase() === args.project.toLowerCase()
        ) ?? projects[0]
      : undefined;

    if (!project) {
      throw new MCPError(
        `Project not found: ${args.project}`,
        ErrorType.YOUTRACK_API_ERROR,
        {
          code: "PROJECT_NOT_FOUND",
          details: { project: args.project },
          suggestions: [
            "Check the project shortName (e.g. 'CI', 'MYPROJ')",
            "Use manageProjects with action 'list' to see available projects",
          ],
        }
      );
    }

    // Fetch roles with permissions.
    // YouTrack 2026.1+ exposes /api/assignedRoles (canonical). Older instances expose
    // /api/admin/projects/{id}/roles (non-standard sub-resource). Try new path first,
    // fall back to legacy, degrade gracefully if neither is accessible (non-admin).
    let roles: ProjectRole[] = [];
    let adminAccessDenied = false;

    const rolePaths = [
      `/api/assignedRoles?project=${project.id}&fields=id,name,permissions(key,name)`,
      `/api/admin/projects/${project.id}/roles?fields=id,name,permissions(key,name)`,
    ];

    let rolesFound = false;
    for (const path of rolePaths) {
      try {
        const result = await client.request(path);
        if (Array.isArray(result)) {
          roles = result;
          rolesFound = true;
          break;
        }
      } catch {
        // try next path
      }
    }

    if (!rolesFound) {
      adminAccessDenied = true;
    }

    // Build human-readable summary
    if (adminAccessDenied) {
      return {
        content: [
          {
            type: "text",
            text: [
              `Cannot read project roles (requires admin).`,
              `Current user: ${userLogin}.`,
              `Try performing the operation directly.`,
            ].join(" "),
          },
        ],
        structuredContent: {
          project: args.project,
          currentUser: userLogin,
          adminAccessDenied: true,
          roles: [],
        },
      };
    }

    // Collect all unique permission keys across all roles
    const allPermissions = new Map<string, string>();
    for (const role of roles) {
      for (const perm of role.permissions ?? []) {
        allPermissions.set(perm.key, perm.name);
      }
    }

    const rolesSummary =
      roles.length > 0
        ? roles
            .map((r) => {
              const permNames = (r.permissions ?? []).map((p) => p.name);
              return `  • ${r.name}: ${permNames.length > 0 ? permNames.join(", ") : "(no permissions listed)"}`;
            })
            .join("\n")
        : "  (no roles defined on this project)";

    const permissionList =
      allPermissions.size > 0
        ? Array.from(allPermissions.values()).join(", ")
        : "none";

    const summaryLines = [
      `Project: ${project.name} (${project.shortName})`,
      `Current user: ${userLogin}`,
      ``,
      `Roles defined on project (${roles.length}):`,
      rolesSummary,
      ``,
      `All available permissions: ${permissionList}`,
    ];

    return {
      content: [
        {
          type: "text",
          text: summaryLines.join("\n"),
        },
      ],
      structuredContent: {
        project: args.project,
        projectId: project.id,
        projectName: project.name,
        currentUser: userLogin,
        adminAccessDenied: false,
        roles: roles.map((r) => ({
          id: r.id,
          name: r.name,
          permissions: r.permissions ?? [],
        })),
      },
    };
  }
}
