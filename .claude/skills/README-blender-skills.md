# Blender skills

Copied from https://github.com/arjun988/blender-skills (commit 7b6c2b1, Dec 10 2026), MIT license: see `LICENSE-blender-skills`.

All skills are plain Markdown guidance. Left out on purpose:

- `meshy-3d`: sends prompts and images to the paid Meshy API and needs a `MESHY_API_KEY`.

Most skills drive Blender through the Blender MCP server (https://github.com/ahujasid/blender-mcp) when it is connected. Without it they fall back to plans and `bpy` scripts you run in Blender yourself.

# Blender skills, second pack (blender-* folders)

Copied from https://github.com/EL4CTEO/blender-skills (commit 6a3a46f, release 1.4.3, Dec 11 2026), MIT license: see `LICENSE-el4cteo-blender-skills`.

All 28 skills in its `skills/` folder are here, unchanged. Each has bpy scripts that only run when an agent calls them, work on local files, and make no network calls. `blender-core/scripts/run_in_blender.py` starts a local Blender binary; in cloud sessions without one, `pip install bpy` and import a script's `run()` instead.

Left out on purpose: the repo's npm installer (`cli/`, `install/`), plugin manifests, tests, tools and CI. None are needed for the skills to work.

The two packs overlap in topic (rigging, geometry nodes, export, ...). This pack is the hands-on one: Blender 5.x specific, with tested scripts. The first pack is shorter checklist guidance. `blender-core` routes to the rest of this pack.
