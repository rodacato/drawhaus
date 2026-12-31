import {
  automaticColor,
  automaticLetters,
  FOLDER_ICONS,
  inkOn,
  letterSize,
  PLAIN_FOLDER_ICON,
  type Mark,
} from "@/lib/folder-mark";

const SIDES = { header: 36, card: 28 } as const;

/** Always the same square, whatever is in it. The name of the folder goes next to it. */
export function FolderMark({
  folder,
  size,
}: {
  readonly folder: Mark;
  readonly size: keyof typeof SIDES;
}) {
  const side = SIDES[size];
  const color = folder.color ?? automaticColor(folder.id);
  const letters = folder.letters ?? automaticLetters(folder.name);
  const icon = (folder.icon && FOLDER_ICONS[folder.icon]) || (letters ? null : PLAIN_FOLDER_ICON);

  return (
    <span
      aria-hidden="true"
      data-testid="folder-mark"
      className="inline-flex shrink-0 select-none items-center justify-center overflow-hidden whitespace-nowrap font-bold leading-none"
      style={{
        width: side,
        height: side,
        borderRadius: side / 4,
        backgroundColor: color,
        color: inkOn(color),
        fontSize: icon ? undefined : letterSize(letters, side),
      }}
    >
      {icon ? <FolderIcon path={icon} size={Math.round(side * 0.56)} /> : letters}
    </span>
  );
}

export function FolderIcon({ path, size }: { readonly path: string; readonly size: number }) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={path} />
    </svg>
  );
}
