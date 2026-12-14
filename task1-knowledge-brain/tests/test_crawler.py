import httpx

from ingestion.crawler import SitemapCrawler
from retrieval.store import ArticleStore


def test_crawler_dedupes_updates_removes_and_reports_page_failure(tmp_path):
    db_path = tmp_path / "crawler.sqlite3"
    store = ArticleStore(db_path)
    store.upsert_article(
        "https://support.example.test/old",
        "Old article",
        "This old article is long enough to be stored and later removed.",
        "https://support.example.test/sitemap.xml",
        "2026-01-01T00:00:00+00:00",
    )
    store.upsert_article(
        "https://support.example.test/change",
        "Old title",
        "This is the old text that will be updated by the crawler.",
        "https://support.example.test/sitemap.xml",
        "2026-01-01T00:00:00+00:00",
    )
    attempts = {"retry": 0}

    def handler(request):
        if request.url.path == "/sitemap.xml":
            return httpx.Response(
                200,
                text="""<?xml version="1.0"?>
                <urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
                  <url><loc>https://support.example.test/change</loc></url>
                  <url><loc>https://support.example.test/retry</loc></url>
                  <url><loc>https://support.example.test/broken</loc></url>
                </urlset>""",
            )
        if request.url.path == "/change":
            return httpx.Response(
                200,
                text="<html><head><title>Changed title</title></head><body>"
                "<article><h1>Changed title</h1>"
                "<figure><img src='/images/domain-settings.png' "
                "alt='Domains settings page'><figcaption>"
                "Choose Set as Primary from the Domains page.</figcaption></figure>"
                "<p>This is the current text "
                "with enough detail for a useful knowledge article.</p></article>"
                "</body></html>",
            )
        if request.url.path == "/retry":
            attempts["retry"] += 1
            if attempts["retry"] == 1:
                return httpx.Response(503)
            return httpx.Response(
                200,
                text="<html><body><article><h1>Retry succeeds</h1>"
                "<p>This article is persisted after a retry succeeds.</p>"
                "</article></body></html>",
            )
        return httpx.Response(500)

    with httpx.Client(transport=httpx.MockTransport(handler)) as client:
        crawler = SitemapCrawler(
            "https://support.example.test/sitemap.xml",
            limit=10,
            max_attempts=2,
            retry_delay=0,
            request_delay=0,
            client=client,
        )
        store.create_run("ing-1", crawler.sitemap_url, "2026-01-01T00:00:00+00:00")
        result = crawler.execute(store, "ing-1")

    assert result["status"] == "partial"
    assert result["discovered"] == 3
    assert result["processed"] == 2
    assert result["added"] == 1
    assert result["updated"] == 1
    assert result["removed"] == 1
    assert result["failed"] == 1
    assert attempts["retry"] == 2

    reopened = ArticleStore(db_path)
    assert reopened.article_count() == 2
    assert reopened.search(["changed"], limit=1)[0]["title"] == "Changed title"
    assert reopened.get_article_images("https://support.example.test/change") == [
        {
            "source_url": "https://support.example.test/images/domain-settings.png",
            "position": 1,
            "alt_text": "Domains settings page",
            "caption_text": "Choose Set as Primary from the Domains page.",
        }
    ]
    assert reopened.run_status("ing-1")["status"] == "partial"


def test_crawler_second_run_deduplicates_unchanged_article(tmp_path):
    db_path = tmp_path / "dedupe.sqlite3"
    store = ArticleStore(db_path)

    def handler(request):
        if request.url.path == "/sitemap.xml":
            return httpx.Response(
                200,
                text="<urlset><url><loc>https://support.example.test/article</loc></url></urlset>",
            )
        return httpx.Response(
            200,
            text="<html><body><article><h1>Stable article</h1>"
            "<p>This stable article text remains identical across runs.</p>"
            "</article></body></html>",
        )

    with httpx.Client(transport=httpx.MockTransport(handler)) as client:
        crawler = SitemapCrawler(
            "https://support.example.test/sitemap.xml",
            max_attempts=1,
            retry_delay=0,
            request_delay=0,
            client=client,
        )
        for run_id in ("ing-1", "ing-2"):
            store.create_run(run_id, crawler.sitemap_url, "2026-01-01T00:00:00+00:00")
            result = crawler.execute(store, run_id)

    assert result["added"] == 0
    assert result["updated"] == 0
    assert result["removed"] == 0


def test_truncated_sitemap_does_not_remove_articles(tmp_path):
    store = ArticleStore(tmp_path / "limited.sqlite3")
    store.upsert_article(
        "https://support.example.test/kept",
        "Kept article",
        "This article must remain if discovery was limited.",
        "https://support.example.test/sitemap.xml",
        "2026-01-01T00:00:00+00:00",
    )

    def handler(request):
        if request.url.path == "/sitemap.xml":
            return httpx.Response(
                200,
                text="<urlset><url><loc>https://support.example.test/kept</loc></url>"
                "<url><loc>https://support.example.test/new</loc></url></urlset>",
            )
        return httpx.Response(
            200,
            text="<html><body><article><h1>Kept article</h1>"
            "<p>This article must remain if discovery was limited.</p>"
            "</article></body></html>",
        )

    with httpx.Client(transport=httpx.MockTransport(handler)) as client:
        crawler = SitemapCrawler(
            "https://support.example.test/sitemap.xml",
            limit=1,
            max_attempts=1,
            retry_delay=0,
            request_delay=0,
            client=client,
        )
        store.create_run("ing-limited", crawler.sitemap_url, "2026-01-01T00:00:00+00:00")
        result = crawler.execute(store, "ing-limited")

    assert result["status"] == "partial"
    assert result["removed"] == 0
    assert "limit" in result["error"].lower()
    assert store.article_count() == 1
