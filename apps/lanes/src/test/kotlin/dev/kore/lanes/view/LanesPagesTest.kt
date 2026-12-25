package dev.kore.lanes.view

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

    private lateinit var mvc: MockMvc

    @BeforeEach
    fun buildTheMvcThroughTheSecurityChain() {
        mvc = MockMvcBuilders.webAppContextSetup(context)
            .addFilters<DefaultMockMvcBuilder>(securityFilter)
            .build()
        catalog.hold("alpha")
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
}
