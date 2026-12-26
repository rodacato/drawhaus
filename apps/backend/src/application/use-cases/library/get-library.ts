import type { LibraryRepository } from "../../../domain/ports/library-repository";

export class GetLibraryUseCase {
  constructor(private readonly libraries: LibraryRepository) {}

  execute(userId: string): Promise<unknown[]> {
    return this.libraries.find(userId);
  }
}
