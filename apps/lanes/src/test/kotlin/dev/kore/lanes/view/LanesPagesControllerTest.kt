package dev.kore.lanes.view

import dev.kore.lanes.line.FakeRequestSource
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.http.HttpStatus
import java.time.Clock

class LanesPagesControllerTest {
    private val catalog = FakeProductCatalog()
    private val controller = LanesPagesController(
        catalog,
        { true },
        LineDrawing(FakeRequestSource(), Clock.systemUTC()),
        ProductPageDrawing(FakeRequestSource(), NoTimeline, LineDrawing(FakeRequestSource(), Clock.systemUTC())),
    )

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
