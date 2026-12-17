# Submission notes for Canvas Right-Click Drag

## Important: the submission process has changed

As of the current Obsidian developer docs ("Submit your plugin"), new plugins are **no longer submitted by pull request** to `obsidianmd/obsidian-releases`. They are submitted through the Obsidian Community directory:

1. Push this repository to a public GitHub repo (default branch `main`).
2. Create the release `1.0.0` (tag `1.0.0`, no "v"): either push the tag and let `.github/workflows/release.yml` build a draft release, then publish it, or upload `release-assets/main.js` and `release-assets/manifest.json` manually. There is no `styles.css`.
3. Sign in at https://community.obsidian.md with an Obsidian account and connect the GitHub account (**Profile → GitHub → Connect**).
4. Go to **Plugins → New plugin**, enter the GitHub repository URL, choose the owner, agree to the developer policies, and submit.
5. Fix anything the automated review reports by updating the repo and publishing a new release with a bumped version.

## Legacy PR format (kept for reference only)

Entry that would have been appended to `community-plugins.json` (repo `W-PY/obsidian-canvas-right-drag`): see `community-plugins-entry.json`.

Legacy PR description checklist (from the old plugin PR template; the template files are no longer in the repo, only a chooser remains):

- [ ] I have read the tips in https://docs.obsidian.md/Plugins/Releasing/Plugin+guidelines
- [ ] The plugin ID in `manifest.json` matches the ID in `community-plugins.json`.
- [ ] My GitHub release contains `main.js` and `manifest.json` (and `styles.css`, if used).
- [ ] I have read and followed the developer policies.
- [ ] The plugin is not already listed.
- [ ] I have tested the plugin on the platforms it supports (macOS, verified by the author).
