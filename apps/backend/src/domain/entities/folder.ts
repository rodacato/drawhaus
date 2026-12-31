export type Folder = {
  id: string;
  ownerId: string;
  workspaceId: string | null;
  name: string;
  /** The mark of the folder. What is null, the app chooses. An icon takes the place of the letters. */
  color: string | null;
  letters: string | null;
  icon: string | null;
  createdAt: Date;
};

export type FolderChanges = Partial<Pick<Folder, "name" | "color" | "letters" | "icon">>;
