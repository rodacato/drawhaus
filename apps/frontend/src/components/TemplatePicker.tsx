import { useCallback, useEffect, useRef, useState, type ReactElement } from "react";
import { Dialog } from "@/components/Dialog";
import { LoadError } from "@/components/LoadError";
import { useToast } from "@/components/Toast";
import { useAuth } from "@/contexts/AuthContext";
import { templatesApi, type TemplateDTO } from "@/api/templates";
import { builtInTemplates, type BuiltInTemplate } from "@/data/templates";
import { explainFailure } from "@/lib/api-error";
import { ui } from "@/lib/ui";

type TemplatePickerProps = {
  open: boolean;
  workspaceId?: string | null;
  workspaces?: { id: string; name: string; isPersonal: boolean }[];
  /** The name is missing when its list did not load. */
  folder?: { name?: string };
  onWorkspaceChange?: (workspaceId: string) => void;
  onClose: () => void;
  onUseTemplate: (templateId: string, title: string) => Promise<void>;
  onUseBuiltIn: (template: BuiltInTemplate) => Promise<void>;
  onBlank: () => void;
};

/** SVG icons for built-in templates (fallback-safe, no emoji rendering issues) */
const TEMPLATE_ICONS: Record<string, ReactElement> = {
  "🏗": (
    <svg
      width="28"
      height="28"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <rect x="4" y="2" width="16" height="20" rx="2" />
      <line x1="12" y1="6" x2="12" y2="18" />
      <line x1="8" y1="6" x2="8" y2="18" />
      <line x1="16" y1="6" x2="16" y2="18" />
      <line x1="4" y1="10" x2="20" y2="10" />
      <line x1="4" y1="14" x2="20" y2="14" />
    </svg>
  ),
  "🗄": (
    <svg
      width="28"
      height="28"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <rect x="3" y="3" width="18" height="18" rx="2" />
      <line x1="3" y1="9" x2="21" y2="9" />
      <line x1="3" y1="15" x2="21" y2="15" />
      <circle cx="17" cy="6" r="1" fill="currentColor" />
      <circle cx="17" cy="12" r="1" fill="currentColor" />
      <circle cx="17" cy="18" r="1" fill="currentColor" />
    </svg>
  ),
  "🔀": (
    <svg
      width="28"
      height="28"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <line x1="6" y1="3" x2="6" y2="21" />
      <line x1="12" y1="3" x2="12" y2="21" />
      <line x1="18" y1="3" x2="18" y2="21" />
      <path d="M6 8h6" />
      <path d="M12 14h6" />
      <path d="M18 8h-6" />
    </svg>
  ),
  "🔄": (
    <svg
      width="28"
      height="28"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <rect x="2" y="3" width="6" height="18" rx="1" />
      <rect x="9" y="3" width="6" height="18" rx="1" />
      <rect x="16" y="3" width="6" height="18" rx="1" />
    </svg>
  ),
  "📋": (
    <svg
      width="28"
      height="28"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
      <rect x="8" y="2" width="8" height="4" rx="1" />
      <line x1="8" y1="10" x2="16" y2="10" />
      <line x1="8" y1="14" x2="16" y2="14" />
      <line x1="8" y1="18" x2="12" y2="18" />
    </svg>
  ),
  "🌐": (
    <svg
      width="28"
      height="28"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <circle cx="12" cy="12" r="10" />
      <line x1="2" y1="12" x2="22" y2="12" />
      <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
    </svg>
  ),
  "👤": (
    <svg
      width="28"
      height="28"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
      <circle cx="12" cy="7" r="4" />
    </svg>
  ),
};

const CATEGORIES = [
  { value: "all", label: "All" },
  { value: "architecture", label: "Architecture" },
  { value: "database", label: "Database" },
  { value: "agile", label: "Agile" },
  { value: "process", label: "Process" },
  { value: "workspace", label: "Workspace" },
  { value: "custom", label: "My Templates" },
];

export function TemplatePicker({
  open,
  workspaceId,
  workspaces = [],
  folder,
  onWorkspaceChange,
  onClose,
  onUseTemplate,
  onUseBuiltIn,
  onBlank,
}: TemplatePickerProps) {
  const [customTemplates, setCustomTemplates] = useState<TemplateDTO[]>([]);
  const [loading, setLoading] = useState(false);
  const [activeCategory, setActiveCategory] = useState("all");
  const [pending, setPending] = useState(false);

  const [loadError, setLoadError] = useState(false);
  const { user } = useAuth();
  const toast = useToast();

  // The picker stays mounted, so an older load can end after the one of another workspace.
  const latest = useRef<object | null>(null);

  const load = useCallback(() => {
    if (!open) return;
    const request = {};
    latest.current = request;
    const isLatest = () => latest.current === request;
    setLoading(true);
    setLoadError(false);
    templatesApi
      .list(workspaceId ?? undefined)
      .then((res) => {
        if (isLatest()) setCustomTemplates(res.templates ?? []);
      })
      .catch(() => {
        if (!isLatest()) return;
        // What is left can belong to another workspace.
        setCustomTemplates([]);
        setLoadError(true);
      })
      .finally(() => {
        if (isLatest()) setLoading(false);
      });
  }, [open, workspaceId]);

  useEffect(load, [load]);

  if (!open) return null;

  const personalTemplates = customTemplates.filter((t) => !t.workspaceId);
  const workspaceTemplates = customTemplates.filter((t) => !!t.workspaceId);

  const filteredBuiltIn = filterBuiltIn(builtInTemplates, activeCategory);
  const filteredPersonal = filterByCategory(personalTemplates, activeCategory, "custom");
  const filteredWorkspace = filterByCategory(workspaceTemplates, activeCategory, "workspace");

  async function handleUseBuiltIn(template: BuiltInTemplate) {
    if (pending) return;
    setPending(true);
    try {
      await onUseBuiltIn(template);
    } finally {
      setPending(false);
    }
  }

  async function handleUseCustom(template: TemplateDTO) {
    if (pending) return;
    setPending(true);
    try {
      await onUseTemplate(template.id, template.title);
    } finally {
      setPending(false);
    }
  }

  async function handleDelete(e: React.MouseEvent, template: TemplateDTO) {
    e.stopPropagation();
    if (!confirm(`Delete template "${template.title}"?`)) return;
    try {
      await templatesApi.delete(template.id);
      setCustomTemplates((prev) => prev.filter((t) => t.id !== template.id));
    } catch (err) {
      toast(explainFailure(err, "Could not delete the template."), "error");
    }
  }

  function CustomTemplateCard({ template }: { readonly template: TemplateDTO }) {
    return (
      <div className="group relative flex min-h-[140px] flex-col rounded-xl border border-border bg-surface text-left transition hover:border-primary/30 hover:shadow-md">
        <button
          type="button"
          onClick={() => handleUseCustom(template)}
          disabled={pending}
          className="flex flex-1 flex-col p-4 disabled:opacity-50"
        >
          {template.thumbnail ? (
            <div className="mb-2 aspect-video w-full overflow-hidden rounded-lg bg-surface-raised">
              <img
                src={template.thumbnail}
                alt={template.title}
                className="h-full w-full object-contain"
              />
            </div>
          ) : (
            <span className="text-2xl">{template.workspaceId ? "🏢" : "📄"}</span>
          )}
          <span className="mt-2 text-sm font-semibold text-text-primary group-hover:text-primary">
            {template.title}
          </span>
          <span className="mt-1 text-xs text-text-muted line-clamp-2">
            {template.description || "Custom template"}
          </span>
          <span className="mt-auto flex items-center gap-2 pt-2">
            <span className="inline-block rounded-full bg-surface-raised px-2 py-0.5 text-xs font-medium text-text-muted">
              {template.category}
            </span>
            {template.workspaceId && (
              <span className="inline-block rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
                workspace
              </span>
            )}
            <span className="text-xs text-text-muted">Used {template.usageCount}x</span>
          </span>
        </button>
        {/* Delete button: the server lets only the creator delete a template */}
        {template.creatorId === user?.id && (
          <button
            type="button"
            onClick={(e) => handleDelete(e, template)}
            className="absolute right-2 top-2 rounded-lg p-1 text-text-muted opacity-0 transition hover:bg-error/10 hover:text-error group-hover:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100"
            title="Delete template"
          >
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M3 6h18M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6M8 6V4a2 2 0 012-2h4a2 2 0 012 2v2" />
            </svg>
          </button>
        )}
      </div>
    );
  }

  const hasResults =
    filteredBuiltIn.length > 0 || filteredPersonal.length > 0 || filteredWorkspace.length > 0;

  return (
    <Dialog
      label="New Diagram"
      onClose={onClose}
      className="flex max-h-[80vh] max-w-3xl flex-col rounded-2xl border border-border bg-surface-raised shadow-2xl"
    >
      <>
        {/* Header */}
        <div className="flex items-center justify-between border-b border-border px-6 py-4">
          <div>
            <h2 className={ui.h2}>New Diagram</h2>
            <p className="mt-0.5 text-sm text-text-secondary">
              Start from a template or blank canvas
            </p>
            {workspaces.some((w) => w.id === workspaceId) && (
              <div className="mt-3 flex flex-wrap items-center gap-2 text-sm text-text-secondary">
                <label className="flex items-center gap-2">
                  Save in
                  <select
                    value={workspaceId ?? undefined}
                    onChange={(e) => onWorkspaceChange?.(e.target.value)}
                    disabled={pending}
                    className={`${ui.select} max-w-60`}
                  >
                    {workspaces.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.isPersonal ? "Personal" : w.name}
                      </option>
                    ))}
                  </select>
                </label>
                {folder && (
                  <span>{folder.name ? `in the folder “${folder.name}”` : "in a folder"}</span>
                )}
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-lg p-2 text-text-muted transition hover:bg-surface hover:text-text-primary"
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        {/* Category tabs */}
        <div className="flex gap-1 overflow-x-auto border-b border-border px-6 py-2">
          {CATEGORIES.map((cat) => (
            <button
              key={cat.value}
              type="button"
              onClick={() => setActiveCategory(cat.value)}
              className={`shrink-0 rounded-lg px-3 py-1.5 text-sm font-medium transition ${
                activeCategory === cat.value
                  ? "bg-primary/10 text-primary"
                  : "text-text-muted hover:bg-surface hover:text-text-primary"
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>

        {/* Template grid */}
        <div className="flex-1 overflow-y-auto p-6">
          {loading ? (
            <div className="flex items-center justify-center py-12 text-sm text-text-muted">
              Loading templates...
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
              {loadError && (
                <div className="col-span-full">
                  <LoadError message="Could not load your templates." onRetry={load} />
                </div>
              )}

              {/* Blank canvas card */}
              {activeCategory === "all" && (
                <button
                  type="button"
                  onClick={onBlank}
                  disabled={pending}
                  className="flex min-h-[140px] flex-col items-center justify-center rounded-xl border-2 border-dashed border-border bg-surface text-text-muted transition hover:border-primary hover:text-primary hover:shadow-md"
                >
                  <svg
                    width="32"
                    height="32"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <line x1="12" y1="5" x2="12" y2="19" />
                    <line x1="5" y1="12" x2="19" y2="12" />
                  </svg>
                  <span className="mt-2 text-sm font-medium">Blank Canvas</span>
                </button>
              )}

              {/* Built-in templates */}
              {filteredBuiltIn.map((template) => (
                <button
                  key={template.name}
                  type="button"
                  onClick={() => handleUseBuiltIn(template)}
                  disabled={pending}
                  className="group flex min-h-[140px] flex-col rounded-xl border border-border bg-surface p-4 text-left transition hover:border-primary/30 hover:shadow-md disabled:opacity-50"
                >
                  <span className="text-2xl text-primary/70">
                    {TEMPLATE_ICONS[template.icon] ?? template.icon}
                  </span>
                  <span className="mt-2 text-sm font-semibold text-text-primary group-hover:text-primary">
                    {template.name}
                  </span>
                  <span className="mt-1 text-xs text-text-muted line-clamp-2">
                    {template.description}
                  </span>
                  <span className="mt-auto pt-2">
                    <span className="inline-block rounded-full bg-surface-raised px-2 py-0.5 text-xs font-medium text-text-muted">
                      {template.category}
                    </span>
                  </span>
                </button>
              ))}

              {/* Workspace templates */}
              {filteredWorkspace.map((template) => (
                <CustomTemplateCard key={template.id} template={template} />
              ))}

              {/* Personal templates */}
              {filteredPersonal.map((template) => (
                <CustomTemplateCard key={template.id} template={template} />
              ))}

              {!hasResults && !loadError && (
                <div className="col-span-full py-8 text-center text-sm text-text-muted">
                  {emptyCategoryMessage(activeCategory)}
                </div>
              )}
            </div>
          )}
        </div>
      </>
    </Dialog>
  );
}

export function filterBuiltIn(items: BuiltInTemplate[], activeCategory: string): BuiltInTemplate[] {
  if (activeCategory === "all") return items;
  if (activeCategory === "custom" || activeCategory === "workspace") return [];
  return items.filter((t) => t.category === activeCategory);
}

export function filterByCategory(
  items: TemplateDTO[],
  activeCategory: string,
  ownCategory: "custom" | "workspace",
): TemplateDTO[] {
  if (activeCategory === "all" || activeCategory === ownCategory) return items;
  const otherCategory = ownCategory === "custom" ? "workspace" : "custom";
  if (activeCategory === otherCategory) return [];
  return items.filter((t) => t.category === activeCategory);
}

export function emptyCategoryMessage(activeCategory: string): string {
  if (activeCategory === "custom") {
    return "No personal templates yet. Save a diagram as a template from the board sidebar or diagram menu.";
  }
  if (activeCategory === "workspace") {
    return "No workspace templates yet. Share a template with your workspace when saving.";
  }
  return "No templates in this category.";
}
