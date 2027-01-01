package dev.kore.lanes.view

import dev.kore.lanes.line.Colour
import dev.kore.lanes.line.FakeRequestSource
import dev.kore.lanes.line.Ring
import dev.kore.lanes.line.SourceRequest
import dev.kore.lanes.line.Size
import dev.kore.lanes.line.Station
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.mockito.Mockito.mock
import org.springframework.http.HttpStatus
import java.security.Principal
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset

class LanesPagesControllerTest {
    private val now = Instant.parse("2026-12-23T09:00:00Z")
    private val catalog = FakeProductCatalog()
    private val requests = FakeRequestSource({ now })
    private val signedIn = Principal { "fake-user" }
    private val productPage = mock(ProductPageDrawing::class.java)
    private val controller = LanesPagesController(
        catalog,
        { true },
        LineDrawing(requests, Clock.fixed(now, ZoneOffset.UTC)),
        productPage,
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

    @Test
    fun `gives every size, colour and ring that dotOf can give a visible rule on the index`() {
        catalog.hold("alpha")

        val body = controller.index(signedIn).body as String

        assertThat(declarationsOf(body, ".dot")).contains("display: inline-block")
        Size.entries.forEach {
            assertThat(declarationsOf(body, ".size-${it.name.lowercase()}")).contains("width:", "height:")
        }
        Colour.entries.forEach {
            assertThat(declarationsOf(body, ".colour-${it.name.lowercase()}")).contains("background:")
        }
        Ring.entries.forEach {
            assertThat(declarationsOf(body, ".ring-${it.name.lowercase()}")).contains("border-style:")
        }
    }

    @Test
    fun `gives each dot one border colour that no colour fill uses, so a ring shows on every colour`() {
        catalog.hold("alpha")

        val body = controller.index(signedIn).body as String

        val border = colourOf(declarationsOf(body, ".dot"), "border-color")
        assertThat(border).`as`("the border colour of .dot").isNotNull()
        Colour.entries.forEach {
            val fill = colourOf(declarationsOf(body, ".colour-${it.name.lowercase()}"), "background")
            assertThat(fill).`as`("the fill of .colour-${it.name.lowercase()}").isNotNull()
            assertThat(border).`as`("the border colour against the fill of ${it.name.lowercase()}").isNotEqualTo(fill)
        }
    }

    private fun declarationsOf(body: String, selector: String): String =
        Regex("${Regex.escape(selector)} \\{([^}]*)}").find(body)?.groupValues?.get(1).orEmpty()

    private fun colourOf(declarations: String, property: String): String? =
        Regex("$property: (#[0-9a-fA-F]+)").find(declarations)?.groupValues?.get(1)

    @Test
    fun `draws a request in grilling on the index as a dot in the grilling station, linked to its product`() {
        catalog.hold("alpha")
        requests.hold(
            listOf(
                SourceRequest(
                    product = "alpha",
                    key = "a-1",
                    title = "Grill the spend limit",
                    link = "https://example.test/a-1",
                    station = Station.GRILLING,
                    enteredAt = now.minusSeconds(300),
                ),
            ),
        )

        val body = controller.index(signedIn).body as String

        assertThat(body)
            .contains("<h2>grilling</h2><div class=\"dots\"><span class=\"dot-cell\">")
            .contains("href=\"/lanes/alpha#a-1\"")
            .contains("aria-label=\"Grill the spend limit\"")
    }
}
