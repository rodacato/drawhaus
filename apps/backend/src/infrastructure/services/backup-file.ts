import { createReadStream } from "node:fs";
import { pipeline } from "node:stream/promises";
import { createGunzip } from "node:zlib";

const COMPLETE_DUMP =
  /(^|\n)--\n-- PostgreSQL database dump complete\n--\s*(\\unrestrict \S+\s*)?$/;
const TAIL_LENGTH = 1024;
// A row can hold a whole image, and only short lines matter here.
const MAX_LINE = 4096;

export interface BackupContents {
  /** The dump reaches its closing comment. */
  complete: boolean;
  /** Names in its schema_migrations table; empty when it has none. */
  migrations: string[];
}

/** Reads the whole file, and rejects when the gzip data is damaged or cut. */
export async function inspectBackup(filepath: string): Promise<BackupContents> {
  const migrations: string[] = [];
  let tail = "";
  let line = "";
  let inCopy = false;
  let nameColumn = -1;

  const readLine = (text: string) => {
    if (!inCopy) {
      const copy = /^COPY (\S+) \((.*)\) FROM stdin;$/.exec(text);
      if (!copy) return;
      inCopy = true;
      nameColumn =
        copy[1] === "public.schema_migrations" ? copy[2].split(", ").indexOf("name") : -1;
    } else if (text === "\\.") {
      inCopy = false;
    } else if (nameColumn >= 0) {
      migrations.push(text.split("\t")[nameColumn]);
    }
  };

  await pipeline(createReadStream(filepath), createGunzip(), async (source) => {
    for await (const chunk of source as AsyncIterable<Buffer>) {
      const text = chunk.toString("latin1");
      tail = (tail + text).slice(-TAIL_LENGTH);
      const parts = text.split("\n");
      const last = parts.pop() ?? "";
      for (const part of parts) {
        readLine((line + part).slice(0, MAX_LINE));
        line = "";
      }
      line = (line + last).slice(0, MAX_LINE);
    }
  });

  return { complete: COMPLETE_DUMP.test(tail), migrations };
}
