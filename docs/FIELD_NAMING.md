# YouTrack Field Naming Guide

## Understanding Summary vs Description

YouTrack uses specific field names that may be counterintuitive:

### Summary = Title/Headline
The `summary` field is the **issue title** or **headline** - the short text that appears in issue lists.

**Examples:**
- "Fix login bug"
- "Implement user authentication"
- "Update documentation"

**API Field Name:** `summary`  
**Max Length:** 255 characters  
**Required:** Yes

### Description = Detailed Body Text
The `description` field is the **detailed body text** - the full explanation, requirements, steps to reproduce, etc.

**Examples:**
- "The login form doesn't validate email addresses properly. Steps to reproduce: 1. Go to /login..."
- "We need to implement JWT-based authentication with refresh tokens. Requirements: ..."
- "Update the README with installation instructions and API examples."

**API Field Name:** `description`  
**Max Length:** 32,768 characters  
**Required:** No (optional)

## Why This Naming?

This naming convention comes from YouTrack's API design (and is similar to Jira). While it may seem odd that the "title" is called "summary", this is the official YouTrack terminology and we follow it exactly to maintain API compatibility.

## In Our Tools

### createIssue
```json
{
  "project": "PROJ",
  "summary": "This is the issue title",
  "description": "This is the detailed body text with all the details..."
}
```

### createTaskHierarchy
```json
{
  "project": "PROJ",
  "tasks": [
    {
      "summary": "Parent task title",
      "description": "Detailed explanation of the parent task",
      "type": "Epic"
    },
    {
      "summary": "Child task title",
      "description": "Detailed explanation of the child task",
      "type": "Task",
      "parent": "0"
    }
  ]
}
```

### updateIssue
```json
{
  "id": "PROJ-123",
  "fields": [
    {
      "name": "Summary",
      "value": "New issue title"
    },
    {
      "name": "Description",
      "value": "New detailed body text"
    }
  ]
}
```

## Quick Reference

| What You Want | YouTrack Field Name | Our Parameter Name |
|---------------|---------------------|-------------------|
| Issue title/headline | `summary` | `summary` |
| Detailed body text | `description` | `description` |
| Issue ID | `idReadable` | `id` |
| Project code | `shortName` | `project` |

## For AI Assistants

When creating or updating YouTrack issues:
- Use `summary` for the **title/headline** (what you see in lists)
- Use `description` for the **detailed body text** (the full explanation)
- Don't confuse these - `summary` is NOT a summary of the description, it's the title!
