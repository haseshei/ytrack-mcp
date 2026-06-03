// Query builder for YouTrack search operations

/**
 * Escape backslashes and double-quotes in a YouTrack query string value.
 * Without this, a search like withText('say "hello"') produces an invalid query.
 */
function escapeQueryString(text: string): string {
  return text.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

export class YouTrackQueryBuilder {
  private conditions: string[] = [];
  private sortField?: string;
  private sortDirection: 'asc' | 'desc' = 'desc';
  private limitValue?: number;

  // Project filters
  inProject(projectKey: string): this {
    this.conditions.push(`project: {${projectKey}}`);
    return this;
  }

  // State filters
  withState(state: string): this {
    // Quote state names that contain spaces or special characters
    if (state.includes(' ') || state.includes(',') || state.includes('/')) {
      this.conditions.push(`state: {${state}}`);
    } else {
      this.conditions.push(`state: ${state}`);
    }
    return this;
  }

  unresolved(): this {
    this.conditions.push('#Unresolved');
    return this;
  }

  resolved(): this {
    this.conditions.push('#Resolved');
    return this;
  }

  // Assignment filters
  assignedTo(user: string): this {
    this.conditions.push(`assignee: "${escapeQueryString(user)}"`);
    return this;
  }

  assignedToMe(): this {
    this.conditions.push('assignee: me');
    return this;
  }

  unassigned(): this {
    this.conditions.push('assignee: Unassigned');
    return this;
  }

  // Time-based filters
  updatedWithin(amount: number, unit: 'days' | 'weeks' | 'months'): this {
    this.conditions.push(`updated: {last ${amount} ${unit}}`);
    return this;
  }

  createdWithin(amount: number, unit: 'days' | 'weeks' | 'months'): this {
    this.conditions.push(`created: {last ${amount} ${unit}}`);
    return this;
  }

  dueBefore(date: string): this {
    this.conditions.push(`due date: {before ${date}}`);
    return this;
  }

  overdue(): this {
    this.conditions.push('due date: {before today}');
    return this;
  }

  // Text search
  withText(text: string): this {
    this.conditions.push(`"${escapeQueryString(text)}"`);
    return this;
  }

  inSummary(text: string): this {
    this.conditions.push(`summary: "${escapeQueryString(text)}"`);
    return this;
  }

  inDescription(text: string): this {
    this.conditions.push(`description: "${escapeQueryString(text)}"`);
    return this;
  }

  // Custom field filters
  withCustomField(fieldName: string, value: string): this {
    const escapedName = fieldName.includes(' ') ? `{${fieldName}}` : fieldName;
    this.conditions.push(`${escapedName}: "${escapeQueryString(value)}"`);
    return this;
  }

  // Sorting
  orderBy(field: 'updated' | 'created' | 'summary' | 'state', direction: 'asc' | 'desc' = 'desc'): this {
    this.sortField = field;
    this.sortDirection = direction;
    return this;
  }

  // Limiting
  limit(count: number): this {
    this.limitValue = count;
    return this;
  }

  // Build the final query
  build(): { query: string; orderBy?: string; top?: number } {
    const result: any = {
      query: this.conditions.join(' ')
    };

    if (this.sortField) {
      result.orderBy = `${this.sortField} ${this.sortDirection}`;
    }

    if (this.limitValue) {
      result.top = this.limitValue;
    }

    return result;
  }

  // Static factory methods for common queries
  static recent(days: number = 7): YouTrackQueryBuilder {
    return new YouTrackQueryBuilder().updatedWithin(days, 'days').orderBy('updated');
  }

  static myIssues(): YouTrackQueryBuilder {
    return new YouTrackQueryBuilder().assignedToMe().unresolved().orderBy('updated');
  }

  static projectIssues(projectKey: string): YouTrackQueryBuilder {
    return new YouTrackQueryBuilder().inProject(projectKey).orderBy('updated');
  }

  static overdueIssues(projectKey?: string): YouTrackQueryBuilder {
    const builder = new YouTrackQueryBuilder().overdue().orderBy('updated');
    if (projectKey) {
      builder.inProject(projectKey);
    }
    return builder;
  }
}