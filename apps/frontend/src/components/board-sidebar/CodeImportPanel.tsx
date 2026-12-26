import { useCallback, useEffect, useRef, useState } from "react";
import { ui } from "@/lib/ui";
import type { ExcalidrawApi } from "@/lib/types";
import { renderMermaid } from "@/lib/diagram-code/mermaid-renderer";
import { mermaidToElements, plantumlToElements } from "@/lib/diagram-code/convert-to-excalidraw";
import {
  PlantUMLParseError,
  PlantUMLUnsupportedError,
  SUPPORTED_DIAGRAM_TYPES,
  type DiagramType,
} from "@drawhaus/plantuml-to-excalidraw";
import { useConfirm } from "@/components/ConfirmDialog";
import { detectDiagramFormat, type DiagramFormat } from "@/lib/format-utils";

type Format = DiagramFormat;

type Props = {
  readonly excalidrawApiRef: React.RefObject<ExcalidrawApi | null>;
  readonly onClose: () => void;
};

const PLANTUML_NAMES: Record<DiagramType, string> = {
  class: "class",
  object: "object",
  usecase: "use case",
  state: "state",
  component: "component",
  deployment: "deployment",
  sequence: "sequence",
  mindmap: "mind map",
  activity: "activity",
  unknown: "PlantUML",
};

const SUPPORTED_NAMES = SUPPORTED_DIAGRAM_TYPES.map((type) => PLANTUML_NAMES[type]).join(", ");

const MERMAID_PLACEHOLDER = `graph TD
    A[Start] --> B{Decision}
    B -->|Yes| C[Do something]
    B -->|No| D[Do something else]
    C --> E[End]
    D --> E`;

const PLANTUML_PLACEHOLDER = `@startuml
class User {
  +name: string
  -email: string
  +login(): void
}
class Order {
  +id: number
  +total: number
}
User --> Order : places
@enduml`;

function errorMessage(err: unknown): string {
  if (err instanceof PlantUMLUnsupportedError) {
    return err.diagramType === "unknown"
      ? "This kind of PlantUML diagram was not recognized."
      : `PlantUML ${err.diagramType} diagrams cannot be imported.`;
  }
  if (err instanceof PlantUMLParseError) {
    return `Line ${err.line}, Column ${err.column}: ${err.message}`;
  }
  return err instanceof Error ? err.message : "Invalid syntax";
}

export function CodeImportPanel({ excalidrawApiRef, onClose }: Props) {
  const [code, setCode] = useState("");
  const [format, setFormat] = useState<Format>("mermaid");
  const [autoDetected, setAutoDetected] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const confirm = useConfirm();
  const [importing, setImporting] = useState(false);
  const [replaceAll, setReplaceAll] = useState(false);
  const [isFallback, setIsFallback] = useState(false);
  const [validType, setValidType] = useState<DiagramType | null>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout>>(undefined);
  const userOverrodeFormat = useRef(false);

  // Auto-detect format on code change (unless user manually overrode)
  useEffect(() => {
    if (!userOverrodeFormat.current && code.trim()) {
      const detected = detectDiagramFormat(code);
      setFormat(detected);
      setAutoDetected(true);
    } else {
      setAutoDetected(false);
    }
  }, [code]);

  useEffect(() => {
    setImportError(null);
  }, [code, format]);

  function handleFormatChange(newFormat: Format) {
    userOverrodeFormat.current = true;
    setAutoDetected(false);
    setFormat(newFormat);
  }

  // Debounced preview render
  const updatePreview = useCallback((text: string, fmt: Format) => {
    if (debounceRef.current) clearTimeout(debounceRef.current);

    function show(result: { preview?: string; validType?: DiagramType; failure?: unknown }) {
      const { preview = null, validType = null, failure } = result;
      setPreview(preview);
      setValidType(validType);
      setIsFallback(failure instanceof PlantUMLUnsupportedError);
      setError(failure === undefined ? null : errorMessage(failure));
    }

    if (!text.trim()) {
      show({});
      return;
    }
    debounceRef.current = setTimeout(async () => {
      try {
        if (fmt === "mermaid") show({ preview: await renderMermaid(text) });
        else show({ validType: (await plantumlToElements(text)).diagramType });
      } catch (failure) {
        show({ failure: failure ?? "Invalid syntax" });
      }
    }, 500);
  }, []);

  useEffect(() => {
    updatePreview(code, format);
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [code, format, updatePreview]);

  async function confirmReplace(count: number): Promise<boolean> {
    if (count === 0) return true;
    return confirm({
      title: "Replace the canvas",
      message: `This removes the ${count} ${count === 1 ? "element" : "elements"} on the canvas for everyone in the board.`,
      confirmLabel: "Replace",
      variant: "danger",
    });
  }

  async function handleImport() {
    const api = excalidrawApiRef.current;
    if (!api || !code.trim()) return;
    if (replaceAll && !(await confirmReplace(api.getSceneElements().length))) return;
    setImportError(null);
    setImporting(true);
    try {
      let newElements: unknown[];
      if (format === "mermaid") {
        newElements = await mermaidToElements(code);
      } else {
        const result = await plantumlToElements(code);
        newElements = result.elements;
      }
      if (newElements.length === 0) {
        setImportError("The diagram produced no elements. Check the syntax.");
        return;
      }
      const existing = replaceAll ? [] : (api.getSceneElements() as any[]);
      api.updateScene({ elements: [...existing, ...newElements] });
      onClose();
    } catch (err) {
      setImportError(err instanceof Error ? err.message : "Failed to convert");
    } finally {
      setImporting(false);
    }
  }

  const placeholder = format === "mermaid" ? MERMAID_PLACEHOLDER : PLANTUML_PLACEHOLDER;

  return (
    <div className="space-y-3">
      <h3 className={`${ui.h2} mb-3`}>Import from Code</h3>

      {/* Format selector */}
      <div role="group" aria-label="Diagram format" className="flex items-center gap-1.5">
        <button
          type="button"
          aria-pressed={format === "mermaid"}
          onClick={() => handleFormatChange("mermaid")}
          className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium transition ${
            format === "mermaid"
              ? "bg-primary text-on-primary"
              : "bg-selection text-text-muted hover:bg-border"
          }`}
        >
          Mermaid
        </button>
        <button
          type="button"
          aria-pressed={format === "plantuml"}
          onClick={() => handleFormatChange("plantuml")}
          className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium transition ${
            format === "plantuml"
              ? "bg-primary text-on-primary"
              : "bg-selection text-text-muted hover:bg-border"
          }`}
        >
          PlantUML
        </button>
        {autoDetected && code.trim() && (
          <span className="text-xs text-text-muted italic">auto-detected</span>
        )}
      </div>

      {/* Code textarea */}
      <textarea
        value={code}
        onChange={(e) => setCode(e.target.value)}
        aria-label="Diagram code"
        placeholder={placeholder}
        spellCheck={false}
        className="block h-52 w-full resize-y rounded-lg border border-border bg-selection px-3 py-2.5 font-mono text-[13px] leading-relaxed text-text-primary outline-none transition placeholder:text-text-muted focus:border-primary focus:ring-2 focus:ring-primary/25"
      />

      {/* PlantUML validation feedback (no SVG preview yet) */}
      {validType && format === "plantuml" && !error && (
        <div className="rounded-lg bg-success/10 border border-success/30 px-3 py-2 text-xs text-success flex items-center gap-1.5">
          <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 20 20" fill="currentColor">
            <path
              fillRule="evenodd"
              d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z"
              clipRule="evenodd"
            />
          </svg>
          Valid {PLANTUML_NAMES[validType]} diagram
        </div>
      )}

      {/* Unsupported diagram type warning */}
      {isFallback && (
        <div className="rounded-lg bg-warning/10 border border-warning/30 px-3 py-2 text-xs text-warning space-y-1">
          <div className="flex items-center gap-1.5 font-medium">
            <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 20 20" fill="currentColor">
              <path
                fillRule="evenodd"
                d="M8.485 2.495c.673-1.167 2.357-1.167 3.03 0l6.28 10.875c.673 1.167-.168 2.625-1.516 2.625H3.72c-1.347 0-2.189-1.458-1.515-2.625L8.485 2.495zM10 5a.75.75 0 01.75.75v3.5a.75.75 0 01-1.5 0v-3.5A.75.75 0 0110 5zm0 9a1 1 0 100-2 1 1 0 000 2z"
                clipRule="evenodd"
              />
            </svg>
            Diagram type not supported yet
          </div>
          <p>{error}</p>
          <p className="text-warning">Supported PlantUML diagrams: {SUPPORTED_NAMES}.</p>
        </div>
      )}

      {/* Preview area (Mermaid SVG) */}
      {preview && (
        <div className="rounded-lg border border-border bg-surface-raised p-3">
          <div className="text-xs font-medium uppercase tracking-wider text-text-muted mb-2">
            Preview
          </div>
          <div
            className="overflow-auto max-h-64 [&_svg]:max-w-full [&_svg]:h-auto"
            dangerouslySetInnerHTML={{ __html: preview }}
          />
        </div>
      )}

      {importError && (
        <div role="alert" className="rounded-lg bg-error/10 px-3 py-2 text-xs text-error space-y-1">
          <div className="font-medium">Could not import</div>
          <p>{importError}</p>
        </div>
      )}

      {/* Error */}
      {error && !isFallback && (
        <div role="alert" className="rounded-lg bg-error/10 px-3 py-2 text-xs text-error space-y-1">
          <div className="font-medium">Syntax error</div>
          <pre className="whitespace-pre-wrap font-mono text-xs text-error leading-relaxed">
            {error}
          </pre>
        </div>
      )}

      {/* Replace toggle */}
      <label className="flex items-center gap-2 text-xs text-text-muted cursor-pointer select-none">
        <input
          type="checkbox"
          checked={replaceAll}
          onChange={(e) => setReplaceAll(e.target.checked)}
          className={ui.checkbox}
        />
        <span>Replace existing elements</span>
      </label>

      {/* Actions */}
      <div className="flex gap-2 pt-1">
        <button
          onClick={handleImport}
          disabled={!code.trim() || !!error || isFallback || importing}
          className={`${ui.btn} ${ui.btnPrimary} flex-1 text-xs`}
        >
          {importing ? "Importing..." : "Add to Canvas"}
        </button>
      </div>
    </div>
  );
}
