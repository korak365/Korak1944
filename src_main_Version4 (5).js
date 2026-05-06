// Apify SDK - toolkit for building Apify Actors (Read more at https://docs.apify.com/sdk/js/)
import { Actor } from 'apify';
// Crawlee - web scraping and browser automation library (Read more at https://crawlee.dev)
import { CheerioCrawler, Dataset } from 'crawlee';

// The init() call configures the Actor for its environment. It's recommended to start every Actor with an init()
await Actor.init();

// Structure of input is defined in input_schema.json
const { startUrls = ['https://www.lemon8.com'], maxRequestsPerCrawl = 100 } = (await Actor.getInput()) ?? {};

// Proxy configuration to rotate IP addresses and prevent blocking (https://docs.apify.com/platform/proxy)
const proxyConfiguration = await Actor.createProxyConfiguration();

const crawler = new CheerioCrawler({
    proxyConfiguration,
    maxRequestsPerCrawl,
    async requestHandler({ enqueueLinks, request, $, log }) {
        log.info('enqueueing new URLs', { url: request.loadedUrl });

        // Enqueue links found on the page (adjust selectors if you want to limit to post links only).
        await enqueueLinks();

        // --- Extract common post metadata with safe fallbacks ---
        // Title
        const title = $('meta[property="og:title"]').attr('content') || $('h1').first().text().trim() || $('title').text().trim() || null;

        // Prefer canonical/project URL if available
        const url = $('link[rel="canonical"]').attr('href') || request.loadedUrl;

        // Author/profile
        const author =
            $('[data-qa="author-name"]').first().text().trim() ||
            $('meta[name="author"]').attr('content') ||
            $('[class*="author"]').first().text().trim() ||
            null;

        // Date / timestamp
        const datePublished =
            $('meta[property="article:published_time"]').attr('content') ||
            $('time').first().attr('datetime') ||
            $('time').first().text().trim() ||
            null;

        // Content snippet: try typical post/body containers
        const snippet =
            $('[class*="content"]').first().text().trim().slice(0, 500) ||
            $('[class*="desc"]').first().text().trim().slice(0, 500) ||
            $('meta[name="description"]').attr('content') ||
            null;

        // Images: gather common image selectors (src or data-src)
        const images = [];
        $('img').each((i, el) => {
            const src = $(el).attr('src') || $(el).attr('data-src') || $(el).attr('data-original');
            if (src) images.push(src);
        });

        // Tags/hashtags
        const tags = [];
        $('[class*="tag"], [class*="hashtag"]').each((i, el) => {
            const t = $(el).text().trim();
            if (t) tags.push(t.replace(/^#/, '').trim());
        });
        $('meta[name="keywords"]').each((i, el) => {
            const content = $(el).attr('content');
            if (content) {
                content.split(',').forEach(k => {
                    const kk = k.trim();
                    if (kk) tags.push(kk);
                });
            }
        });

        const uniqueTags = [...new Set(tags)].filter(Boolean);

        // Log a summary for debugging
        log.info('Scraped item', { title, url, author, datePublished, imagesCount: images.length, tagsCount: uniqueTags.length });

        // Save structured item to Dataset. You can extend fields (engagement, likes) later if you add selectors or a browser crawler.
        await Dataset.pushData({
            url,
            title,
            author,
            datePublished,
            snippet,
            images,
            tags: uniqueTags,
            crawledAt: new Date().toISOString()
        });
    },
});

await crawler.run(startUrls);

// Gracefully exit the Actor process. It's recommended to quit all Actors with an exit()
await Actor.exit();