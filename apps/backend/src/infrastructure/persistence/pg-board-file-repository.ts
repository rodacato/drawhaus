import type { PoolClient } from "pg";
import {
  MAX_BOARD_FILES_BYTES,
  MAX_OWNER_FILES_BYTES,
  type BoardFile,
} from "../../domain/entities/board-file";
import type { BoardFileRepository } from "../../domain/ports/board-file-repository";
import { pool, withTransaction } from "../db";

type FileRow = { file_id: string; mime_type: string; data: Buffer };

const USED_ON_THE_BOARD = `
  SELECT el->>'fileId' FROM scenes s, jsonb_array_elements(s.elements) el
  WHERE s.diagram_id = $1 AND (el->>'isDeleted') IS DISTINCT FROM 'true' AND el->>'fileId' IS NOT NULL
  UNION
  SELECT el->>'fileId' FROM diagrams d, jsonb_array_elements(d.elements) el
  WHERE d.id = $1 AND (el->>'isDeleted') IS DISTINCT FROM 'true' AND el->>'fileId' IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM scenes WHERE diagram_id = $1)`;

const USED_IN_A_VERSION = `
  SELECT el->>'fileId' FROM diagram_snapshots v, jsonb_array_elements(v.elements) el
  WHERE v.diagram_id = $1 AND el->>'fileId' IS NOT NULL`;

/** Whether `extra` bytes fit. Writes for one owner take turns, so two cannot use the same room. */
async function fits(client: PoolClient, diagramId: string, extra: number): Promise<boolean> {
  const owner = "(SELECT owner_id FROM diagrams WHERE id = $1)";
  await client.query(`SELECT pg_advisory_xact_lock(hashtext('files:' || ${owner}))`, [diagramId]);
  const { rows } = await client.query<{ board: string; owner: string }>(
    `SELECT COALESCE(SUM(f.size) FILTER (WHERE f.diagram_id = $1), 0) AS board,
            COALESCE(SUM(f.size), 0) AS owner
     FROM diagram_files f JOIN diagrams d ON d.id = f.diagram_id
     WHERE d.owner_id = ${owner}`,
    [diagramId],
  );
  return (
    Number(rows[0].board) + extra <= MAX_BOARD_FILES_BYTES &&
    Number(rows[0].owner) + extra <= MAX_OWNER_FILES_BYTES
  );
}

export class PgBoardFileRepository implements BoardFileRepository {
  async find(diagramId: string, fileId: string): Promise<BoardFile | null> {
    const { rows } = await pool.query<FileRow>(
      "SELECT file_id, mime_type, data FROM diagram_files WHERE diagram_id = $1 AND file_id = $2",
      [diagramId, fileId],
    );
    const [row] = rows;
    return row ? { id: row.file_id, mimeType: row.mime_type, data: row.data } : null;
  }

  async isOnBoard(diagramId: string, fileId: string): Promise<boolean> {
    const { rows } = await pool.query<{ used: boolean }>(
      `SELECT $2::text IN (${USED_ON_THE_BOARD}) AS used`,
      [diagramId, fileId],
    );
    return rows[0].used;
  }

  async add(diagramId: string, file: BoardFile): Promise<boolean> {
    return withTransaction(async (client) => {
      const room = await fits(client, diagramId, file.data.byteLength);
      const { rowCount: present } = await client.query(
        "SELECT 1 FROM diagram_files WHERE diagram_id = $1 AND file_id = $2",
        [diagramId, file.id],
      );
      if (present) return true;
      if (!room) return false;
      await client.query(
        `INSERT INTO diagram_files (diagram_id, file_id, mime_type, data, size)
         VALUES ($1, $2, $3, $4, $5)`,
        [diagramId, file.id, file.mimeType, file.data, file.data.byteLength],
      );
      return true;
    });
  }

  async removeUnused(diagramId: string): Promise<void> {
    await pool.query(
      `DELETE FROM diagram_files
       WHERE diagram_id = $1 AND created_at < NOW() - INTERVAL '1 hour'
         AND file_id NOT IN (${USED_ON_THE_BOARD} UNION ${USED_IN_A_VERSION})`,
      [diagramId],
    );
  }

  async copyUsed(fromDiagramId: string, toDiagramId: string): Promise<boolean> {
    return withTransaction(async (client) => {
      const { rows } = await client.query<{ file_id: string; size: number }>(
        `SELECT file_id, size FROM diagram_files
         WHERE diagram_id = $1 AND file_id IN (${USED_ON_THE_BOARD})`,
        [fromDiagramId],
      );
      if (rows.length === 0) return true;
      const total = rows.reduce((sum, { size }) => sum + size, 0);
      if (!(await fits(client, toDiagramId, total))) return false;
      await client.query(
        `INSERT INTO diagram_files (diagram_id, file_id, mime_type, data, size)
         SELECT $2::uuid, file_id, mime_type, data, size
         FROM diagram_files WHERE diagram_id = $1::uuid AND file_id = ANY($3::text[])`,
        [fromDiagramId, toDiagramId, rows.map((row) => row.file_id)],
      );
      return true;
    });
  }
}
