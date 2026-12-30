import { quoteText } from "@drawhaus/helpers";
import type { Folder } from "../../domain/entities/folder";
import { InvalidInputError } from "../../domain/errors";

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
  const existing =
    names.length > 0 ? `Its folders: ${names.join(", ")}.` : "It has no folders yet.";
  throw new InvalidInputError(`The workspace has no folder ${quoteText(name)}. ${existing}`);
}
