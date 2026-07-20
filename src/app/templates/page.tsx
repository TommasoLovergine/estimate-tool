"use client";

import { useEffect, useState } from "react";

type Template = { id: string; name: string; description?: string; createdAt: string };

export default function TemplatesPage() {
  const [templates, setTemplates] = useState<Template[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/templates")
      .then((r) => r.json())
      .then((data) => { setTemplates(data); setLoading(false); });
  }, []);

  if (loading) return <p className="text-gray-500">Loading…</p>;

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold">Templates</h1>
      </div>

      <p className="text-sm text-gray-500 mb-6">
        Templates are created from existing estimates. Open an estimate and click <strong>Save as Template</strong> to capture its milestone and activity structure for reuse.
      </p>

      {templates.length === 0 ? (
        <div className="text-center py-16 text-gray-400">
          <p className="text-lg">No templates yet.</p>
          <p className="text-sm mt-1">Save an estimate as a template to reuse its structure in future tenders.</p>
        </div>
      ) : (
        <div className="grid gap-4">
          {templates.map((tpl) => (
            <div key={tpl.id} className="bg-white border border-gray-200 rounded-xl p-5">
              <p className="font-semibold text-gray-900">{tpl.name}</p>
              {tpl.description && <p className="text-sm text-gray-500 mt-1">{tpl.description}</p>}
              <p className="text-xs text-gray-400 mt-2">
                Created {new Date(tpl.createdAt).toLocaleDateString("it-IT")}
              </p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
