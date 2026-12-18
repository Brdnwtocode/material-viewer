# Materials contract

Everything you drop into `materials/` is picked up automatically and rendered by its type
(the shell never needs to understand the file's contents):

| Type | Extensions | How it renders |
| --- | --- | --- |
| HTML | `.html` `.htm` | Sandboxed iframe (its own CSS/JS run in isolation) |
| PDF | `.pdf` | Built-in PDF viewer |
| Markdown | `.md` `.markdown` | Rendered to a styled article |

Metadata is **optional**. A file with no metadata still works — it gets a title from its
`<title>` / first heading (or filename) and a category from its containing sub-folder.

## Fields

| Field | Type | Purpose |
| --- | --- | --- |
| `title` | string | Display name |
| `description` | string | One-line summary shown on the card |
| `category` | string | Single group; drives the dashboard sections. Defaults to the folder name. |
| `tags` | string[] | Multi-label; drives the tag filter (lowercased, de-duplicated, sorted) |
| `order` | number | Sort position within a category (lower first) |
| `hidden` | boolean | `true` hides it from the dashboard (still reachable by direct link) |

## Where metadata can live

Precedence: **defaults → embedded → sidecar** (sidecar wins over embedded, embedded wins over defaults).

### 1. Defaults — from the file / folder

No work required. Title comes from `<title>` (HTML) or the first `#` heading (Markdown),
else the filename. Category comes from the sub-folder, e.g. `materials/Python Module 3/foo.html`
→ category `Python Module 3`.

### 2. Embedded — inside the material

HTML — add `<meta>` tags to `<head>`:

```html
<meta name="material:category" content="Python Module 3">
<meta name="material:tags" content="python, loops, for">
<meta name="material:description" content="For loops lesson.">
<meta name="material:order" content="3">
<meta name="material:hidden" content="false">
```

Markdown — YAML front matter at the very top:

```markdown
---
category: Python Module 3
tags: [python, loops, for]
description: For loops lesson.
order: 3
---
```

### 3. Sidecar — a separate file (never touches the material)

Create `<filename-with-extension>.meta.json` next to the material, e.g.
`materials/Lesson3-For Loop.html.meta.json`:

```json
{
  "category": "Python Module 3",
  "tags": ["python", "loops", "for"],
  "description": "For loops lesson.",
  "order": 3
}
```

Use a sidecar when you can't (or don't want to) edit the exported material — useful for
machine-generated HTML/PDF.

## Publishing

Push to GitHub. The workflow runs `node scripts/build-manifest.js`, regenerates
`manifest.json` from whatever is in `materials/`, and deploys. Locally: `npm run build`.
