package dev.kore.lanes.view

import dev.kore.lanes.line.FakeRequestSource
import dev.kore.lanes.line.SourceRequest
import dev.kore.lanes.line.Station
import dev.kore.lanes.requests.Request
import dev.kore.lanes.requests.RequestStore
import dev.kore.lanes.timeline.TimelineLine
import dev.kore.lanes.timeline.TimelineResult
import dev.kore.lanes.timeline.TimelineStore
import dev.kore.lanes.weights.ProductWeight
import java.time.Instant
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.beans.factory.annotation.Qualifier
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.setup.DefaultMockMvcBuilder
import org.springframework.test.web.servlet.setup.MockMvcBuilders
import org.springframework.web.context.WebApplicationContext
import jakarta.servlet.Filter

@SpringBootTest
@Import(ViewFlagOnSeam::class)
class LanesPagesTest {
    @Autowired
    private lateinit var context: WebApplicationContext

    @Autowired
    @Qualifier("springSecurityFilterChain")
    private lateinit var securityFilter: Filter

    @Autowired
    private lateinit var catalog: FakeProductCatalog

    @Autowired
    private lateinit var source: FakeRequestSource

    @Autowired
    private lateinit var weights: FakeProductWeights

    @Autowired
    private lateinit var requestStore: RequestStore

    @Autowired
    private lateinit var timelineStore: TimelineStore

    private lateinit var mvc: MockMvc

    @BeforeEach
    fun buildTheMvcThroughTheSecurityChain() {
        mvc = MockMvcBuilders.webAppContextSetup(context)
            .addFilters<DefaultMockMvcBuilder>(securityFilter)
            .build()
        catalog.hold("alpha")
        source.hold(emptyList())
        weights.hold()
    }

    @Test
    fun `shows the title and no product name on the index when no weight is set`() {
        catalog.hold()

        val response = mvc.perform(get("/lanes").session(signedInSession())).andReturn().response

        assertThat(response.status).isEqualTo(200)
        assertThat(response.contentAsString).contains("<h1>Lanes</h1>")
        assertThat(response.contentAsString).doesNotContain("/lanes/")
    }

    @Test
    fun `lists each product of the catalog on the index`() {
        catalog.hold("alpha", "beta")

        val response = mvc.perform(get("/lanes").session(signedInSession())).andReturn().response

        assertThat(response.status).isEqualTo(200)
        assertThat(response.contentAsString).contains("/lanes/alpha").contains("/lanes/beta")
        assertThat(response.contentAsString)
            .contains("<div class=\"line\" data-product=\"alpha\">")
            .contains("<div class=\"line\" data-product=\"beta\">")
    }

    @Test
    fun `escapes a product name that holds markup in the index and the page, and encodes its link`() {
        val name = "<b>x y"
        catalog.hold(name)

        val index = mvc.perform(get("/lanes").session(signedInSession())).andReturn().response
        val page = mvc.perform(get("/lanes/{product}", name).session(signedInSession())).andReturn().response

        assertThat(index.status).isEqualTo(200)
        assertThat(index.contentAsString)
            .contains("href=\"/lanes/%3Cb%3Ex%20y\"")
            .contains("&lt;b&gt;x y")
            .doesNotContain("<b>x y")
        assertThat(page.status).isEqualTo(200)
        assertThat(page.contentAsString)
            .contains("&lt;b&gt;x y")
            .doesNotContain("<b>x y")
    }

    @Test
    fun `shows the page of one product of the catalog`() {
        val response = mvc.perform(get("/lanes/alpha").session(signedInSession())).andReturn().response

        assertThat(response.status).isEqualTo(200)
        assertThat(response.contentAsString).contains("<h1>Lanes: alpha</h1>")
    }

    @Test
    fun `shows the line and each request of the product with its title as a link and its key`() {
        val product = "page-requests"
        catalog.hold(product)
        source.hold(
            listOf(
                SourceRequest(
                    product = product,
                    key = "$product-1",
                    title = "First request",
                    link = "https://example.test/page/1",
                    station = Station.GRILLING,
                    enteredAt = Instant.parse("2026-12-23T08:00:00Z"),
                ),
            ),
        )
        requestStore.append(request("$product-1", "First request", product, "https://example.test/page/1"))
        requestStore.append(request("$product-2", "Second request", product, "https://example.test/page/2"))
        requestStore.append(request("other-1", "Other request", "other", "https://example.test/other/1"))

        val response = mvc.perform(get("/lanes/{product}", product).session(signedInSession())).andReturn().response

        assertThat(response.status).isEqualTo(200)
        assertThat(response.contentAsString)
            .contains("<div class=\"line\" data-product=\"$product\">")
            .contains("href=\"/lanes/$product#$product-1\"")
            .contains("<a href=\"https://example.test/page/1\">First request</a>")
            .contains("<a href=\"#$product-1\"><code>$product-1</code></a>")
            .contains("<a href=\"https://example.test/page/2\">Second request</a>")
            .contains("<a href=\"#$product-2\"><code>$product-2</code></a>")
            .doesNotContain("Other request")
    }

    @Test
    fun `shows the timeline of a request with one row for each line under the key of its dot`() {
        val product = "page-timeline"
        val key = "$product-1"
        catalog.hold(product)
        source.hold(
            listOf(
                SourceRequest(
                    product = product,
                    key = key,
                    title = "Timeline request",
                    link = "https://example.test/timeline/1",
                    station = Station.GRILLING,
                    enteredAt = null,
                ),
            ),
        )
        requestStore.append(request(key, "Timeline request", product, "https://example.test/timeline/1"))
        val firstLine = line("event-1:move-grilling", "grill-on-entry", "slot-free", "received", "grilling", TimelineResult.FIRED)
        val secondLine = line("event-2:move-grilling", "digest-daily", "daily-digest-time", null, null, TimelineResult.DRY_RUN)
        timelineStore.add(key, firstLine, firstLine)
        timelineStore.add(key, secondLine, secondLine)

        val response = mvc.perform(get("/lanes/{product}", product).session(signedInSession())).andReturn().response
        val section = response.contentAsString.substringAfter("id=\"$key\"")

        assertThat(response.status).isEqualTo(200)
        assertThat(response.contentAsString).contains("href=\"/lanes/$product#$key\"")
        assertThat(section.split("class=\"timeline-line\"").size - 1).isEqualTo(2)
        assertThat(section)
            .contains("2026-12-23T08:00:00Z")
            .contains("grill-on-entry")
            .contains("slot-free")
            .contains("received to grilling")
            .contains("fired")
            .contains("dry-run")
    }

    @Test
    fun `shows No lines yet for a request with no line`() {
        val product = "page-empty"
        catalog.hold(product)
        requestStore.append(request("$product-1", "Quiet request", product, "https://example.test/quiet/1"))

        val response = mvc.perform(get("/lanes/{product}", product).session(signedInSession())).andReturn().response

        assertThat(response.status).isEqualTo(200)
        assertThat(response.contentAsString)
            .contains("<a href=\"https://example.test/quiet/1\">Quiet request</a>")
            .contains("No lines yet.")
    }

    @Test
    fun `shows the weight, the share and the real share of the product on its page`() {
        weights.hold(ProductWeight(product = "alpha", weight = 3, share = 0.75, realShare = 0.5, version = 1))

        val response = mvc.perform(get("/lanes/alpha").session(signedInSession())).andReturn().response

        assertThat(response.status).isEqualTo(200)
        assertThat(response.contentAsString).contains(
            "<section class=\"weight\"><p class=\"weight-value\">Weight: 3</p>" +
                "<p class=\"share\">Share: 75 %</p>" +
                "<p class=\"real-share\">Real share: 50 %</p></section>",
        )
    }

    @Test
    fun `shows No weight yet on the page of a product with no weight`() {
        weights.hold(ProductWeight(product = "beta", weight = 3, share = 1.0, realShare = 0.5, version = 1))

        val response = mvc.perform(get("/lanes/alpha").session(signedInSession())).andReturn().response

        assertThat(response.status).isEqualTo(200)
        assertThat(response.contentAsString)
            .contains("<section class=\"weight\"><p class=\"empty\">No weight yet.</p></section>")
            .doesNotContain("Weight: 3")
    }

    @Test
    fun `answers 404 with the code product-unknown for a product that the catalog does not hold`() {
        val response = mvc.perform(get("/lanes/unknown").session(signedInSession())).andReturn().response

        assertThat(response.status).isEqualTo(404)
        assertThat(response.contentAsString).contains("\"code\":\"product-unknown\"")
        assertThat(response.contentAsString).contains("GET /lanes")
    }

    @Test
    fun `answers 403 to an anonymous call outside the lanes pages, as before`() {
        val response = mvc.perform(get("/other")).andReturn().response

        assertThat(response.status).isEqualTo(403)
    }

    @Test
    fun `redirects a call with no session to sign-in, on the index and on a product page`() {
        val index = mvc.perform(get("/lanes")).andReturn().response
        val product = mvc.perform(get("/lanes/alpha")).andReturn().response

        assertThat(index.status).isEqualTo(302)
        assertThat(index.redirectedUrl).endsWith("/login")
        assertThat(product.status).isEqualTo(302)
        assertThat(product.redirectedUrl).endsWith("/login")
    }

    private fun request(key: String, title: String, product: String, link: String) =
        Request(key = key, title = title, product = product, sourceLink = link, state = "received")

    private fun line(
        lineId: String,
        rule: String,
        event: String,
        before: String?,
        after: String?,
        result: TimelineResult,
    ) =
        TimelineLine(
            lineId = lineId,
            at = Instant.parse("2026-12-23T08:00:00Z"),
            rule = rule,
            event = event,
            before = before,
            after = after,
            result = result,
            text = "the request moved",
        )
}
