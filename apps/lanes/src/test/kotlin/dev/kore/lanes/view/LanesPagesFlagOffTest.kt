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
@Import(CountingSourceSeam::class)
class LanesPagesFlagOffTest {
    @Autowired
    private lateinit var context: WebApplicationContext

    @Autowired
    private lateinit var counting: CountingRequestSource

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
    fun `answers 404 on the index and reads no request while lanes-view is off, as before the lines`() {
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
}
