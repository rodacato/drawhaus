import { useState } from "react";
import type { Folder, FolderChanges } from "@/api/folders";
import { Dialog } from "@/components/Dialog";
import { FolderIcon, FolderMark } from "@/components/FolderMark";
import {
  automaticColor,
  automaticLetters,
  cleanLetters,
  FOLDER_COLORS,
  FOLDER_ICONS,
  MAX_LETTERS,
} from "@/lib/folder-mark";
import { ui } from "@/lib/ui";

const GRID = "grid grid-cols-8 gap-1.5";

/** The name and the mark of a folder. It stays open when the save fails. */
export function FolderDialog({
  folder,
  onSave,
  onClose,
}: {
  readonly folder: Folder;
  readonly onSave: (changes: FolderChanges) => Promise<boolean>;
  readonly onClose: () => void;
}) {
  const [name, setName] = useState(folder.name);
  const [color, setColor] = useState(folder.color);
  const [letters, setLetters] = useState(folder.letters ?? "");
  const [icon, setIcon] = useState(folder.icon);
  const [saving, setSaving] = useState(false);

  const shownName = name.trim() || folder.name;
  const edited = { name: shownName, color, letters: letters || null, icon };
  const chosenColor = color ?? automaticColor(folder.id);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    // Only what the person changed: the rest may be older here than on the server.
    const changes: FolderChanges = Object.fromEntries(
      Object.entries(edited).filter(([field, value]) => value !== folder[field as keyof Folder]),
    );
    if (Object.keys(changes).length === 0) {
      onClose();
      return;
    }
    setSaving(true);
    if (await onSave(changes)) onClose();
    else setSaving(false);
  }

  return (
    <Dialog onClose={onClose} label="Edit folder" dismissible={!saving} className="max-w-[30rem]">
      <form
        onSubmit={save}
        className="max-h-[calc(100dvh-2rem)] space-y-5 overflow-y-auto rounded-2xl border border-border bg-surface-raised p-6 shadow-2xl"
      >
        <div className="flex items-center gap-3 rounded-lg bg-surface p-4">
          <FolderMark folder={{ id: folder.id, ...edited }} size="header" />
          <h2 className="truncate font-semibold text-text-primary">{shownName}</h2>
        </div>

        <label className={ui.label}>
          <span>Name</span>
          <input
            className={ui.input}
            value={name}
            maxLength={100}
            required
            onChange={(e) => setName(e.target.value)}
          />
        </label>

        <div className="space-y-3">
          <div role="group" aria-label="Mark" className="flex gap-1 rounded-lg bg-surface p-1">
            <KindButton chosen={!icon} onClick={() => setIcon(null)}>
              Letters
            </KindButton>
            <KindButton
              chosen={!!icon}
              onClick={() => setIcon(icon ?? Object.keys(FOLDER_ICONS)[0])}
            >
              Icon
            </KindButton>
          </div>
          {icon ? (
            <div role="group" aria-label="Icon" className={GRID}>
              {Object.entries(FOLDER_ICONS).map(([key, path]) => (
                <button
                  key={key}
                  type="button"
                  aria-label={key}
                  aria-pressed={icon === key}
                  title={key}
                  onClick={() => setIcon(key)}
                  className={`flex h-10 items-center justify-center rounded-lg border text-text-primary transition ${icon === key ? "border-primary bg-primary/10 ring-1 ring-primary" : "border-border hover:bg-surface"}`}
                >
                  <FolderIcon path={path} size={20} />
                </button>
              ))}
            </div>
          ) : (
            <label className={ui.label}>
              <span>Up to {MAX_LETTERS}. Leave it empty to take them from the name.</span>
              <input
                className={`${ui.input} !w-28 font-bold`}
                value={letters}
                placeholder={automaticLetters(shownName)}
                // Changing the text while a keyboard composes a letter breaks what it writes.
                onChange={(e) => {
                  const composing = (e.nativeEvent as InputEvent).isComposing;
                  setLetters(composing ? e.target.value : cleanLetters(e.target.value));
                }}
                onCompositionEnd={(e) => setLetters(cleanLetters(e.currentTarget.value))}
              />
            </label>
          )}
        </div>

        <div className="space-y-2">
          <span className="block text-sm font-medium text-text-secondary">Color</span>
          <div role="group" aria-label="Color" className={GRID}>
            {FOLDER_COLORS.map(({ name: label, hex }) => (
              <button
                key={hex}
                type="button"
                aria-label={label}
                aria-pressed={chosenColor === hex}
                title={label}
                onClick={() => setColor(hex)}
                className={`h-10 rounded-lg ring-offset-2 ring-offset-surface-raised transition ${chosenColor === hex ? "ring-2 ring-text-primary" : "hover:opacity-80"}`}
                style={{ backgroundColor: hex }}
              />
            ))}
          </div>
        </div>

        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className={`${ui.btn} ${ui.btnSecondary}`}
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving || !name.trim()}
            className={`${ui.btn} ${ui.btnPrimary}`}
          >
            {saving ? "Saving..." : "Save Changes"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

function KindButton({
  chosen,
  onClick,
  children,
}: {
  readonly chosen: boolean;
  readonly onClick: () => void;
  readonly children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={chosen}
      onClick={onClick}
      className={`h-9 flex-1 rounded-md text-sm font-medium transition ${chosen ? "bg-primary text-on-primary" : "text-text-secondary hover:text-text-primary"}`}
    >
      {children}
    </button>
  );
}
