import { z } from "zod";

/** For every id that comes from outside: Postgres ignores its case, and a comparison here does not. */
export const uuid = () => z.uuid().toLowerCase();

/** The id of a diagram, as the name of its room. One that does not exist is refused at the join. */
export const roomId = () => z.string().toLowerCase();
