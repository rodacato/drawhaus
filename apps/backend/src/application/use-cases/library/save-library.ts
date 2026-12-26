import type { LibraryRepository } from "../../../domain/ports/library-repository";

export class SaveLibraryUseCase {
  constructor(private readonly libraries: LibraryRepository) {}

  execute(userId: string, items: unknown[]): Promise<void> {
    return this.libraries.replace(userId, items);
  }
}
