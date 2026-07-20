# Templates

The "Export Gantt to PPTX" feature injects a rendered Gantt chart into an
existing PowerPoint template (`.potx`), preserving its slide master, layouts
and theme. No template is bundled with this repo — PowerPoint templates are
usually org-branded assets that shouldn't be published.

To use the feature locally:

1. Drop your own template at `Templates/template.potx`, or
2. Point `GANTT_PPTX_TEMPLATE_PATH` (in `.env.local`) at a template elsewhere.

Without a template, the route returns a `501` with instructions instead of
failing silently. Every other feature works without this file.
