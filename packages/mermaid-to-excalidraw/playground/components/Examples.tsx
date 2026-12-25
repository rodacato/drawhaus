import { ALL_EXAMPLES } from "../examples/mermaid";

interface ExamplesProps {
  activeCode: string;
  onSelect: (code: string) => void;
}

export function Examples({ activeCode, onSelect }: ExamplesProps) {
  return (
    <div className="examples-panel">
      {ALL_EXAMPLES.map((section) => (
        <details key={section.title}>
          <summary>{section.title}</summary>
          <div className="examples-grid">
            {section.examples.map((example) => (
              <div
                key={example.title}
                className={`example-card${activeCode === example.code ? " active" : ""}`}
                onClick={() => onSelect(example.code)}
              >
                <div className="example-card-title">{example.title}</div>
                <div className="example-card-meta">{example.description}</div>
              </div>
            ))}
          </div>
        </details>
      ))}
    </div>
  );
}
