import hashlib
import json
import sqlite3
from pathlib import Path
from typing import Iterable, Optional


SCHEMA = """
CREATE TABLE IF NOT EXISTS articles (
    url TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    text TEXT NOT NULL,
    content_hash TEXT NOT NULL,
    source TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    removed_at TEXT
);

CREATE TABLE IF NOT EXISTS ingestion_runs (
    id TEXT PRIMARY KEY,
    status TEXT NOT NULL,
    sitemap_url TEXT NOT NULL,
    started_at TEXT NOT NULL,
    completed_at TEXT,
    discovered INTEGER NOT NULL DEFAULT 0,
    processed INTEGER NOT NULL DEFAULT 0,
    added INTEGER NOT NULL DEFAULT 0,
    updated INTEGER NOT NULL DEFAULT 0,
    removed INTEGER NOT NULL DEFAULT 0,
    failed INTEGER NOT NULL DEFAULT 0,
    error TEXT
);

CREATE TABLE IF NOT EXISTS ingestion_pages (
    run_id TEXT NOT NULL,
    url TEXT NOT NULL,
    status TEXT NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0,
    content_hash TEXT,
    error TEXT,
    processed_at TEXT,
    PRIMARY KEY (run_id, url),
    FOREIGN KEY (run_id) REFERENCES ingestion_runs(id)
);

CREATE TABLE IF NOT EXISTS escalations (
    id TEXT PRIMARY KEY,
    question TEXT NOT NULL,
    context TEXT,
    status TEXT NOT NULL,
    created_at TEXT NOT NULL,
    resolved_at TEXT
);

CREATE TABLE IF NOT EXISTS expert_answers (
    escalation_id TEXT PRIMARY KEY,
    answer TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (escalation_id) REFERENCES escalations(id)
);

CREATE TABLE IF NOT EXISTS article_images (
    article_url TEXT NOT NULL,
    source_url TEXT NOT NULL,
    position INTEGER NOT NULL,
    alt_text TEXT NOT NULL DEFAULT '',
    caption_text TEXT NOT NULL DEFAULT '',
    PRIMARY KEY (article_url, position),
    FOREIGN KEY (article_url) REFERENCES articles(url) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_articles_removed ON articles(removed_at);
CREATE INDEX IF NOT EXISTS idx_ingestion_pages_status ON ingestion_pages(run_id, status);
"""


def content_hash(title: str, text: str, images: Iterable[dict] | None = None) -> str:
    payload = {"title": title, "text": text, "images": list(images or [])}
    return hashlib.sha256(
        json.dumps(payload, sort_keys=True, ensure_ascii=True).encode("utf-8")
    ).hexdigest()


class ArticleStore:
    def __init__(self, db_path: str | Path):
        self.db_path = str(db_path)
        Path(self.db_path).parent.mkdir(parents=True, exist_ok=True)
        self._fts_available = False
        with self._connect() as connection:
            connection.executescript(SCHEMA)
            self._fts_available = self._enable_fts(connection)

    def _connect(self) -> sqlite3.Connection:
        connection = sqlite3.connect(self.db_path, timeout=30)
        connection.row_factory = sqlite3.Row
        connection.execute("PRAGMA foreign_keys = ON")
        connection.execute("PRAGMA journal_mode = WAL")
        return connection

    def _enable_fts(self, connection: sqlite3.Connection) -> bool:
        try:
            connection.execute(
                "CREATE VIRTUAL TABLE IF NOT EXISTS articles_fts USING fts5("
                "title, text, content='articles', content_rowid='rowid')"
            )
            connection.executescript(
                """
                CREATE TRIGGER IF NOT EXISTS articles_ai AFTER INSERT ON articles BEGIN
                  INSERT INTO articles_fts(rowid, title, text)
                  VALUES (new.rowid, new.title, new.text);
                END;
                CREATE TRIGGER IF NOT EXISTS articles_ad AFTER DELETE ON articles BEGIN
                  INSERT INTO articles_fts(articles_fts, rowid, title, text)
                  VALUES('delete', old.rowid, old.title, old.text);
                END;
                CREATE TRIGGER IF NOT EXISTS articles_au AFTER UPDATE ON articles BEGIN
                  INSERT INTO articles_fts(articles_fts, rowid, title, text)
                  VALUES('delete', old.rowid, old.title, old.text);
                  INSERT INTO articles_fts(rowid, title, text)
                  VALUES (new.rowid, new.title, new.text);
                END;
                """
            )
            connection.execute(
                "INSERT INTO articles_fts(articles_fts) VALUES('rebuild')"
            )
            return True
        except sqlite3.OperationalError:
            return False

    def upsert_article(
        self,
        url: str,
        title: str,
        text: str,
        source: str,
        timestamp: str,
        images: Iterable[dict] | None = None,
    ) -> str:
        image_rows = list(images or [])
        digest = content_hash(title, text, image_rows)
        with self._connect() as connection:
            row = connection.execute(
                "SELECT content_hash FROM articles WHERE url = ?", (url,)
            ).fetchone()
            if row is None:
                connection.execute(
                    """
                    INSERT INTO articles
                    (url, title, text, content_hash, source, created_at, updated_at, removed_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, NULL)
                    """,
                    (url, title, text, digest, source, timestamp, timestamp),
                )
                self._replace_images(connection, url, image_rows)
                return "added"
            if row["content_hash"] == digest and row["removed_at"] is None:
                return "unchanged"
            connection.execute(
                """
                UPDATE articles
                SET title=?, text=?, content_hash=?, source=?, updated_at=?, removed_at=NULL
                WHERE url=?
                """,
                (title, text, digest, source, timestamp, url),
            )
            self._replace_images(connection, url, image_rows)
            return "updated"

    @staticmethod
    def _replace_images(
        connection: sqlite3.Connection,
        article_url: str,
        images: Iterable[dict],
    ) -> None:
        connection.execute(
            "DELETE FROM article_images WHERE article_url=?",
            (article_url,),
        )
        connection.executemany(
            """
            INSERT INTO article_images
            (article_url, source_url, position, alt_text, caption_text)
            VALUES (?, ?, ?, ?, ?)
            """,
            (
                (
                    article_url,
                    image["source_url"],
                    position,
                    image.get("alt_text", ""),
                    image.get("caption_text", ""),
                )
                for position, image in enumerate(images, start=1)
            ),
        )

    def get_article_images(self, article_url: str) -> list[dict]:
        with self._connect() as connection:
            rows = connection.execute(
                """
                SELECT source_url, position, alt_text, caption_text
                FROM article_images
                WHERE article_url=?
                ORDER BY position
                """,
                (article_url,),
            ).fetchall()
        return [dict(row) for row in rows]

    def remove_missing(
        self,
        discovered_urls: Iterable[str],
        timestamp: str,
        source: Optional[str] = None,
    ) -> int:
        discovered = tuple(discovered_urls)
        with self._connect() as connection:
            if discovered:
                placeholders = ",".join("?" for _ in discovered)
                source_filter = " AND source=?" if source is not None else ""
                cursor = connection.execute(
                    f"""
                    UPDATE articles SET removed_at=? WHERE removed_at IS NULL
                    AND url NOT IN ({placeholders}){source_filter}
                    """,
                    (timestamp, *discovered, *((source,) if source is not None else ())),
                )
            else:
                source_filter = " AND source=?" if source is not None else ""
                cursor = connection.execute(
                    "UPDATE articles SET removed_at=? WHERE removed_at IS NULL" + source_filter,
                    (timestamp, *((source,) if source is not None else ())),
                )
            return cursor.rowcount

    def article_count(self) -> int:
        with self._connect() as connection:
            return connection.execute(
                "SELECT COUNT(*) FROM articles WHERE removed_at IS NULL"
            ).fetchone()[0]

    def search(self, terms: Iterable[str], limit: int = 3) -> list[dict]:
        normalized = [term for term in terms if term]
        if not normalized:
            return []
        if self._fts_available:
            query = " AND ".join(f'"{term.replace(chr(34), chr(34) * 2)}"' for term in normalized)
            try:
                with self._connect() as connection:
                    rows = connection.execute(
                        """
                        SELECT a.url, a.title, a.text,
                               bm25(articles_fts) AS rank
                        FROM articles_fts
                        JOIN articles a ON a.rowid = articles_fts.rowid
                        WHERE articles_fts MATCH ? AND a.removed_at IS NULL
                        ORDER BY rank LIMIT ?
                        """,
                        (query, limit),
                    ).fetchall()
                if rows:
                    return [dict(row) for row in rows]
            except sqlite3.DatabaseError:
                pass
        return self._fallback_search(normalized, limit)

    def _fallback_search(self, terms: list[str], limit: int) -> list[dict]:
        with self._connect() as connection:
            rows = connection.execute(
                "SELECT url, title, text FROM articles WHERE removed_at IS NULL"
            ).fetchall()
        ranked = []
        for row in rows:
            haystack = f"{row['title']} {row['text']}".lower()
            score = sum(haystack.count(term) for term in terms)
            if score:
                ranked.append((score, dict(row)))
        ranked.sort(key=lambda item: item[0], reverse=True)
        return [article for _, article in ranked[:limit]]

    def create_run(self, run_id: str, sitemap_url: str, started_at: str) -> None:
        with self._connect() as connection:
            connection.execute(
                """
                INSERT INTO ingestion_runs
                (id, status, sitemap_url, started_at)
                VALUES (?, 'queued', ?, ?)
                """,
                (run_id, sitemap_url, started_at),
            )

    def active_run(self) -> Optional[dict]:
        with self._connect() as connection:
            row = connection.execute(
                """
                SELECT * FROM ingestion_runs
                WHERE status IN ('queued', 'running')
                ORDER BY started_at DESC LIMIT 1
                """
            ).fetchone()
            return dict(row) if row else None

    def update_run(self, run_id: str, **values) -> None:
        allowed = {
            "status", "completed_at", "discovered", "processed", "added",
            "updated", "removed", "failed", "error",
        }
        fields = {key: value for key, value in values.items() if key in allowed}
        if not fields:
            return
        assignments = ", ".join(f"{key}=?" for key in fields)
        with self._connect() as connection:
            connection.execute(
                f"UPDATE ingestion_runs SET {assignments} WHERE id=?",
                (*fields.values(), run_id),
            )

    def run_status(self, run_id: Optional[str] = None) -> Optional[dict]:
        with self._connect() as connection:
            if run_id:
                row = connection.execute(
                    "SELECT * FROM ingestion_runs WHERE id=?", (run_id,)
                ).fetchone()
            else:
                row = connection.execute(
                    "SELECT * FROM ingestion_runs ORDER BY started_at DESC LIMIT 1"
                ).fetchone()
            return dict(row) if row else None

    def add_pages(self, run_id: str, urls: Iterable[str]) -> None:
        with self._connect() as connection:
            connection.executemany(
                """
                INSERT OR IGNORE INTO ingestion_pages (run_id, url, status)
                VALUES (?, ?, 'pending')
                """,
                ((run_id, url) for url in urls),
            )

    def pending_pages(self, run_id: str) -> list[str]:
        with self._connect() as connection:
            rows = connection.execute(
                """
                SELECT url FROM ingestion_pages
                WHERE run_id=? AND status IN ('pending', 'failed')
                ORDER BY rowid
                """,
                (run_id,),
            ).fetchall()
            return [row["url"] for row in rows]

    def mark_page(self, run_id: str, url: str, status: str, timestamp: str,
                  attempts: int, error: Optional[str] = None,
                  digest: Optional[str] = None) -> None:
        with self._connect() as connection:
            connection.execute(
                """
                UPDATE ingestion_pages
                SET status=?, attempts=?, error=?, content_hash=?, processed_at=?
                WHERE run_id=? AND url=?
                """,
                (status, attempts, error, digest, timestamp, run_id, url),
            )

    def page_attempts(self, run_id: str, url: str) -> int:
        with self._connect() as connection:
            row = connection.execute(
                "SELECT attempts FROM ingestion_pages WHERE run_id=? AND url=?",
                (run_id, url),
            ).fetchone()
            return row["attempts"] if row else 0

    def create_escalation(self, escalation_id: str, question: str,
                          context: Optional[str], timestamp: str) -> dict:
        with self._connect() as connection:
            connection.execute(
                """
                INSERT INTO escalations (id, question, context, status, created_at)
                VALUES (?, ?, ?, 'open', ?)
                """,
                (escalation_id, question, context, timestamp),
            )
        return self.get_escalation(escalation_id)

    def get_escalation(self, escalation_id: str) -> Optional[dict]:
        with self._connect() as connection:
            row = connection.execute(
                "SELECT * FROM escalations WHERE id=?", (escalation_id,)
            ).fetchone()
            return dict(row) if row else None

    def resolve_escalation(self, escalation_id: str, answer: str,
                           timestamp: str) -> Optional[dict]:
        with self._connect() as connection:
            row = connection.execute(
                "SELECT id FROM escalations WHERE id=?", (escalation_id,)
            ).fetchone()
            if not row:
                return None
            connection.execute(
                """
                UPDATE escalations SET status='resolved', resolved_at=?
                WHERE id=?
                """,
                (timestamp, escalation_id),
            )
            connection.execute(
                """
                INSERT INTO expert_answers (escalation_id, answer, created_at)
                VALUES (?, ?, ?)
                ON CONFLICT(escalation_id) DO UPDATE SET answer=excluded.answer,
                    created_at=excluded.created_at
                """,
                (escalation_id, answer, timestamp),
            )
        return self.get_escalation(escalation_id)

    def get_expert_answer(self, escalation_id: str) -> Optional[dict]:
        with self._connect() as connection:
            row = connection.execute(
                "SELECT * FROM expert_answers WHERE escalation_id=?",
                (escalation_id,),
            ).fetchone()
            return dict(row) if row else None
