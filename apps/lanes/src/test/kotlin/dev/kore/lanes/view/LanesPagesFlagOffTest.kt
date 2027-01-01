package dev.kore.lanes.view

import dev.kore.lanes.requests.Request
import dev.kore.lanes.requests.RequestStore
import dev.kore.lanes.timeline.TimelineLine
import dev.kore.lanes.timeline.TimelineResult
import dev.kore.lanes.timeline.TimelineStore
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
@Import(CountingSourceSeam::class)
class LanesPagesFlagOffTest {
    @Autowired
    private lateinit var context: WebApplicationContext

    @Autowired
    private lateinit var counting: CountingRequestSource

    @Autowired
    private lateinit var weights: CountingProductWeights

    @Autowired
    private lateinit var requestStore: RequestStore

    @Autowired
    private lateinit var timelineStore: TimelineStore

    @Autowired
    @Qualifier("springSecurityFilterChain")
    private lateinit var securityFilter: Filter

    private lateinit var mvc: MockMvc

    @BeforeEach
    fun buildTheMvcThroughTheSecurityChain() {
        mvc = MockMvcBuilders.webAppContextSetup(context)
            .addFilters<DefaultMockMvcBuilder>(securityFilter)
            .build()
    }

    @Test
    fun `answers 404 on the index and on a product page while lanes-view is off`() {
        val index = mvc.perform(get("/lanes").session(signedInSession())).andReturn().response
        val product = mvc.perform(get("/lanes/alpha").session(signedInSession())).andReturn().response

        assertThat(index.status).isEqualTo(404)
        assertThat(product.status).isEqualTo(404)
    }

    @Test
    fun `answers 404 on a product page while lanes-view is off and reads no weight`() {
        weights.reads = 0

        val response = mvc.perform(get("/lanes/alpha").session(signedInSession())).andReturn().response

        assertThat(response.status).isEqualTo(404)
        assertThat(response.contentAsString).doesNotContain("No weight yet.")
        assertThat(weights.reads).isZero()
    }

    @Test
    fun `keeps the index at 404 and reads no request while lanes-view is off`() {
        counting.reads = 0

        val response = mvc.perform(get("/lanes").session(signedInSession())).andReturn().response

        assertThat(response.status).isEqualTo(404)
        assertThat(counting.reads).isZero()
    }

    @Test
    fun `answers 404 to an anonymous call on the index and on a product page while lanes-view is off`() {
        val index = mvc.perform(get("/lanes")).andReturn().response
        val product = mvc.perform(get("/lanes/alpha")).andReturn().response

        assertThat(index.status).isEqualTo(404)
        assertThat(product.status).isEqualTo(404)
    }

    @Test
    fun `answers 404 on a product page while lanes-view is off even when the product has requests and lines`() {
        val key = "flagoff-product-1"
        requestStore.append(
            Request(
                key = key,
                title = "A hidden request",
                product = "flagoff-product",
                sourceLink = "https://example.test/hidden/1",
                state = "received",
            ),
        )
        val line =
            TimelineLine(
                lineId = "event-1:move-grilling",
                at = Instant.parse("2026-12-23T08:00:00Z"),
                rule = "grill-on-entry",
                event = "slot-free",
                before = "received",
                after = "grilling",
                result = TimelineResult.FIRED,
                text = "the request moved",
            )
        timelineStore.add(key, line, line)

        val response = mvc.perform(get("/lanes/flagoff-product").session(signedInSession())).andReturn().response

        assertThat(response.status).isEqualTo(404)
        assertThat(response.contentAsString)
            .doesNotContain("A hidden request")
            .doesNotContain("grill-on-entry")
    }
}

@SpringBootTest
@Import(ViewFlagOnWeightsOffSeam::class)
class LanesPagesWeightsOffTest {
    @Autowired
    private lateinit var context: WebApplicationContext

    @Autowired
    @Qualifier("springSecurityFilterChain")
    private lateinit var securityFilter: Filter

    @Autowired
    private lateinit var catalog: FakeProductCatalog

    @Autowired
    private lateinit var store: CountingWeightStore

    @Autowired
    private lateinit var github: CountingGitHubPort

    private lateinit var mvc: MockMvc

    @BeforeEach
    fun buildTheMvcThroughTheSecurityChain() {
        mvc = MockMvcBuilders.webAppContextSetup(context)
            .addFilters<DefaultMockMvcBuilder>(securityFilter)
            .build()
        catalog.hold("alpha")
        store.reads = 0
        github.calls = 0
    }

    @Test
    fun `keeps the page without a weight section, reads no weight and calls no GitHub while lanes-weights is off`() {
        val response = mvc.perform(get("/lanes/alpha").session(signedInSession())).andReturn().response

        assertThat(response.status).isEqualTo(200)
        assertThat(response.contentAsString)
            .doesNotContain("class=\"weight\"")
            .doesNotContain("Weights are off")
            .contains("<section class=\"requests\">")
        assertThat(store.reads).isZero()
        assertThat(github.calls).isZero()
    }
}
