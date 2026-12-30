import { quoteText } from "@drawhaus/helpers";
import type { Folder } from "../../domain/entities/folder";
import { InvalidInputError } from "../../domain/errors";

const MAX_LISTED = 50;

/** `folders` are those that the caller may know about: the error names them. */
export function requireFolderByName(folders: Folder[], name: string): Folder {
  const [folder, another] = folders.filter((f) => f.name === name);
  if (another) {
    throw new InvalidInputError(
      `More than one folder is called ${quoteText(name)}. Ask the person to rename one of them.`,
    );
  }
  if (folder) return folder;

  const names = [...new Set(folders.map((f) => quoteText(f.name)))];
  const more = names.length - MAX_LISTED;
  const listed = names.slice(0, MAX_LISTED).join(", ") + (more > 0 ? `, and ${more} more` : "");
  const existing = names.length > 0 ? `Its folders: ${listed}.` : "It has no folders yet.";
  throw new InvalidInputError(`The workspace has no folder ${quoteText(name)}. ${existing}`);
}
