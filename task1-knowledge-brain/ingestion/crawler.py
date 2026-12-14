import time
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from html.parser import HTMLParser
from urllib.parse import urljoin, urlparse

import httpx

from retrieval.store import ArticleStore, content_hash


SITEMAP_URL = "https://support.brilliantdirectories.com/support/sitemap.xml"
USER_AGENT = "KnowledgeBrainCrawler/1.0 (+local-knowledge-ingestion)"


def utcnow() -> str:
    return datetime.now(timezone.utc).isoformat()


class ArticleHTMLParser(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.title_parts: list[str] = []
        self.h1_parts: list[str] = []
        self.content_parts: list[str] = []
        self._tag = None
        self._container_depth = 0
        self._container_tag = None
        self._body_depth = 0
        self._body_parts: list[str] = []
        self._skip_depth = 0
        self.images: list[dict] = []
        self._figure_depth = 0
        self._caption_depth = 0
        self._caption_parts: list[str] = []
        self._figure_image_indexes: list[int] = []

    def handle_starttag(self, tag, attrs):
        tag = tag.lower()
        if tag in {"script", "style", "nav", "header", "footer", "aside"}:
            self._skip_depth += 1
            return
        if self._tag is None and tag in {"title", "h1"}:
            self._tag = tag
        if self._container_depth == 0 and tag in {"article", "main"}:
            self._container_tag = tag
            self._container_depth = 1
        elif self._container_depth:
            self._container_depth += 1
        if tag == "body":
            self._body_depth = 1
        elif self._body_depth:
            self._body_depth += 1
        if tag == "figure":
            self._figure_depth += 1
            self._figure_image_indexes = []
        if tag == "figcaption":
            self._caption_depth += 1
        if tag == "img":
            attrs_by_name = dict(attrs)
            source_url = attrs_by_name.get("src") or attrs_by_name.get("data-src")
            if source_url:
                self.images.append(
                    {
                        "source_url": source_url,
                        "alt_text": attrs_by_name.get("alt", "").strip(),
                        "caption_text": "",
                    }
                )
                if self._figure_depth:
                    self._figure_image_indexes.append(len(self.images) - 1)

    def handle_endtag(self, tag):
        tag = tag.lower()
        if tag in {"script", "style", "nav", "header", "footer", "aside"} and self._skip_depth:
            self._skip_depth -= 1
            return
        if self._tag == tag:
            self._tag = None
        if self._container_depth:
            self._container_depth -= 1
            if self._container_depth == 0:
                self._container_tag = None
        if self._body_depth:
            self._body_depth -= 1
        if tag == "figcaption" and self._caption_depth:
            self._caption_depth -= 1
            caption = " ".join(self._caption_parts).strip()
            for image_index in self._figure_image_indexes:
                self.images[image_index]["caption_text"] = caption
            self._caption_parts = []
        if tag == "figure" and self._figure_depth:
            self._figure_depth -= 1

    def handle_data(self, data):
        if self._skip_depth:
            return
        cleaned = " ".join(data.split())
        if not cleaned:
            return
        if self._tag == "title":
            self.title_parts.append(cleaned)
        elif self._tag == "h1":
            self.h1_parts.append(cleaned)
        if self._container_depth:
            self.content_parts.append(cleaned)
        if self._body_depth:
            self._body_parts.append(cleaned)
        if self._caption_depth:
            self._caption_parts.append(cleaned)


def parse_article(html_text: str, url: str) -> dict:
    parser = ArticleHTMLParser()
    parser.feed(html_text)
    title = " ".join(parser.h1_parts or parser.title_parts).strip()
    text = " ".join(parser.content_parts or parser._body_parts).strip()
    if not title:
        title = urlparse(url).path.rstrip("/").split("/")[-1].replace("-", " ").title()
    if len(text) < 40:
        raise ValueError("article has insufficient readable text")
    images = []
    for image in parser.images:
        source_url = urljoin(url, image["source_url"])
        if urlparse(source_url).scheme not in {"http", "https"}:
            continue
        images.append(
            {
                "source_url": source_url,
                "alt_text": image["alt_text"],
                "caption_text": image["caption_text"],
            }
        )
    return {"title": title, "text": text, "url": url, "images": images}


class SitemapCrawler:
    def __init__(
        self,
        sitemap_url: str = SITEMAP_URL,
        *,
        limit: int = 5000,
        timeout: float = 15.0,
        max_attempts: int = 3,
        retry_delay: float = 1.0,
        request_delay: float = 1.0,
        client: httpx.Client | None = None,
    ):
        self.sitemap_url = sitemap_url
        self.limit = max(1, limit)
        self.timeout = timeout
        self.max_attempts = max(1, max_attempts)
        self.retry_delay = retry_delay
        self.request_delay = request_delay
        self._client = client

    def _request(self, url: str) -> httpx.Response:
        last_error = None
        for attempt in range(1, self.max_attempts + 1):
            try:
                if self._client is None:
                    with httpx.Client(
                        timeout=self.timeout,
                        headers={"User-Agent": USER_AGENT},
                        follow_redirects=True,
                    ) as client:
                        response = client.get(url)
                else:
                    response = self._client.get(url)
                response.raise_for_status()
                return response
            except (httpx.RequestError, httpx.HTTPStatusError) as error:
                last_error = error
                if attempt < self.max_attempts:
                    time.sleep(self.retry_delay * (2 ** (attempt - 1)))
        raise last_error or RuntimeError("request failed")

    def _sitemap_urls(self, sitemap_url: str, seen: set[str]) -> list[str]:
        if sitemap_url in seen:
            return []
        seen.add(sitemap_url)
        response = self._request(sitemap_url)
        root = ET.fromstring(response.text)
        tag = root.tag.rsplit("}", 1)[-1]
        locs = [
            (element.text or "").strip()
            for element in root.iter()
            if element.tag.rsplit("}", 1)[-1] == "loc" and element.text
        ]
        if tag == "sitemapindex":
            urls = []
            for child in locs:
                urls.extend(self._sitemap_urls(urljoin(sitemap_url, child), seen))
                if len(urls) >= self.limit:
                    break
            return urls[:self.limit]
        return locs[:self.limit]

    def discover(self) -> list[str]:
        origin = urlparse(self.sitemap_url).netloc
        urls = []
        for url in self._sitemap_urls(self.sitemap_url, set()):
            absolute = urljoin(self.sitemap_url, url)
            if urlparse(absolute).netloc == origin and absolute not in urls:
                urls.append(absolute)
            if len(urls) >= self.limit:
                break
        return urls

    def execute(self, store: ArticleStore, run_id: str) -> dict:
        store.update_run(run_id, status="running")
        try:
            urls = self.discover()
        except Exception as error:
            store.update_run(
                run_id,
                status="failed",
                completed_at=utcnow(),
                error=str(error),
            )
            return store.run_status(run_id) or {}

        store.add_pages(run_id, urls)
        store.update_run(run_id, discovered=len(urls))
        failed = 0
        processed = 0
        added = updated = 0
        for url in store.pending_pages(run_id):
            attempts = store.page_attempts(run_id, url)
            try:
                response = self._request(url)
                article = parse_article(response.text, url)
                digest = content_hash(
                    article["title"],
                    article["text"],
                    article["images"],
                )
                outcome = store.upsert_article(
                    url,
                    article["title"],
                    article["text"],
                    self.sitemap_url,
                    utcnow(),
                    article["images"],
                )
                attempts += 1
                store.mark_page(
                    run_id, url, "completed", utcnow(), attempts, digest=digest
                )
                processed += 1
                if outcome == "added":
                    added += 1
                elif outcome == "updated":
                    updated += 1
            except Exception as error:
                attempts += 1
                failed += 1
                store.mark_page(
                    run_id,
                    url,
                    "failed",
                    utcnow(),
                    attempts,
                    error=str(error),
                )
            time.sleep(self.request_delay)

        truncated = len(urls) >= self.limit
        removed = 0 if truncated else store.remove_missing(
            urls,
            utcnow(),
            source=self.sitemap_url,
        )
        status = "completed" if failed == 0 and not truncated else "partial"
        errors = []
        if failed:
            errors.append(f"{failed} page(s) failed")
        if truncated:
            errors.append(f"Sitemap results reached the configured limit ({self.limit}); removal checks were skipped.")
        store.update_run(
            run_id,
            status=status,
            completed_at=utcnow(),
            processed=processed,
            added=added,
            updated=updated,
            removed=removed,
            failed=failed,
            error=" ".join(errors) or None,
        )
        return store.run_status(run_id) or {}
