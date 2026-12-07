# ac Admin Panel

A lightweight, AI-free admin dashboard scaffold for managing the Prompt Gallery source files in the separate `anmol-creation/promptoengine` repository.

## What this starter includes

- Admin password check handled by a Vercel serverless API.
- GitHub repository connection using a server-side token.
- Lists Prompt Gallery JavaScript files under `pages/prompt_gallery`.
- Reads source files from the configured branch.
- Structured prompt inventory for supported JavaScript array files.
- Add, edit and delete prompt records in the existing category data files.
- Preview changes before publishing.
- Publishes only after an explicit confirmation.
- No Supabase, no separate prompt database, and no AI API.

## Important compatibility note

The existing Prompt Gallery data files must be inspected against the parser before the first live publish. This starter supports JavaScript files that contain a top-level or exported array of plain object records, such as `export const prompts = [{...}]` or `export default [{...}]`.

It deliberately refuses to publish if it cannot safely identify a record array. It does not guess at the source format. Category creation/renaming and the exact `database.js` registration logic are not automated in this first scaffold; configure and test those transformations after confirming the target repository's exact source syntax.

## Deploy to Vercel

1. Import this project into the `anmol-creation/ap` GitHub repository.
2. In Vercel, import the `ap` repository as a new project.
3. Add the environment variables from `.env.example` in Vercel Project Settings → Environment Variables.
4. Set `PROMPT_REPO_BRANCH` to the actual default branch of `promptoengine` (the audited branch may not be `main`).
5. Deploy.
6. Open the deployed site and enter `ADMIN_PASSWORD`.

For local development:
```bash
npm install
cp .env.example .env
# Fill in real values in .env
npm run dev
```

## GitHub token permissions

Create a fine-grained GitHub token restricted to the `anmol-creation/promptoengine` repository. Grant **Contents: Read and write**. Do not paste the token into the dashboard or commit it to Git. Store it only as the Vercel environment variable `GITHUB_TOKEN`.

The GitHub App/integration previously returned a 403 for the `ap` repo. This app uses a server-side token for the target PromptoEngine repository, so ensure the token itself has access to `promptoengine`.

## Safe publishing

- The dashboard loads source files from GitHub.
- Edits remain in browser state until Publish is pressed.
- Before publishing, the dashboard displays the exact file names being changed.
- Publishing uses GitHub's Contents API and the current file SHA.
- If the file changes on GitHub after it was loaded, GitHub rejects the stale update rather than silently overwriting it.

## Current limitations

- No automatic archive workflow yet. Do not use Delete for archival; delete removes the selected record from the source file.
- No automatic category creation/rename/delete yet.
- Existing duplicate IDs are shown as warnings; new records must have unique IDs within the selected file.
- The parser supports plain object records in a JavaScript array. Files using custom runtime expressions, function calls, or multiple competing record arrays require a dedicated adapter before publishing.
- Add/edit/delete updates existing data files only; it does not change Gallery rendering logic.
