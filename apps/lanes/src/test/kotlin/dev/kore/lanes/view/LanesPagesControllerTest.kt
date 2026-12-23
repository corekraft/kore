package dev.kore.lanes.view

import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.mockito.Mockito.mock
import org.springframework.http.HttpStatus

class LanesPagesControllerTest {
    private val catalog = FakeProductCatalog()
    private val lines = mock(LineDrawing::class.java)
    private val productPage = mock(ProductPageDrawing::class.java)
    private val controller = LanesPagesController(catalog, { true }, lines, productPage)

    @Test
    fun `sends an index call with no signed-in principal to sign-in, even when the flag reads on`() {
        val response = controller.index(null)

        assertThat(response.statusCode).isEqualTo(HttpStatus.FOUND)
        assertThat(response.headers.location).hasToString("/login")
    }

    @Test
    fun `sends a product call with no signed-in principal to sign-in, even when the flag reads on`() {
        val response = controller.product("alpha", null)

        assertThat(response.statusCode).isEqualTo(HttpStatus.FOUND)
        assertThat(response.headers.location).hasToString("/login")
    }
}
