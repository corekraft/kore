package dev.kore.lanes.spend

import dev.kore.lanes.api.ErrorBody
import dev.kore.lanes.flags.FlagSource
import dev.kore.lanes.requests.Request
import dev.kore.lanes.requests.RequestStore
import dev.kore.lanes.security.BearerGate
import dev.kore.lanes.security.GateVerdict
import java.time.Instant
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.mockito.BDDMockito.given
import org.mockito.Mockito.mock
import org.mockito.Mockito.verifyNoInteractions
import org.springframework.http.HttpStatus

class ProductNumbersControllerTest {
    private val requests = mock(RequestStore::class.java)
    private val spend = mock(SpendStore::class.java)
    private val gate = mock(BearerGate::class.java)
    private val flagOn: FlagSource = { flagName -> flagName == "lanes-requests" }
    private val controller = ProductNumbersController(requests, spend, gate, flagOn)
    private val early: Instant = Instant.parse("2026-01-01T00:00:00Z")
    private val late: Instant = Instant.parse("2026-01-02T00:00:00Z")

    @BeforeEach
    fun admitTheRead() {
        given(gate.check("Bearer t", "read")).willReturn(GateVerdict.Admitted("caller"))
    }

    @Test
    fun `answers 404 and writes nothing while the lanes-requests flag is off`() {
        val off = ProductNumbersController(requests, spend, gate) { false }

        val response = off.readProductNumbers("alpha", "Bearer any-token")

        assertThat(response.statusCode).isEqualTo(HttpStatus.NOT_FOUND)
        verifyNoInteractions(requests, spend, gate)
    }

    @Test
    fun `shows the sum and the spend of each request of the product`() {
        given(requests.all()).willReturn(
            listOf(
                request("alpha-1", "First idea", "alpha"),
                request("alpha-2", "Second idea", "alpha"),
            ),
        )
        given(spend.all()).willReturn(
            listOf(
                entry("alpha-1", 100, early),
                entry("alpha-2", 250, late),
            ),
        )

        val response = controller.readProductNumbers("alpha", "Bearer t")

        assertThat(response.statusCode).isEqualTo(HttpStatus.OK)
        assertThat(response.body).isEqualTo(
            ProductNumbers(
                spendCents = 350L,
                currency = "USD",
                byRequest = listOf(
                    RequestSpend("alpha-1", "First idea", 100L),
                    RequestSpend("alpha-2", "Second idea", 250L),
                ),
                currencies = mapOf("USD" to 350L),
                ideaToLive = null,
            ),
        )
    }

    @Test
    fun `gives a product with no request a spend of zero`() {
        given(requests.all()).willReturn(emptyList())
        given(spend.all()).willReturn(emptyList())

        val response = controller.readProductNumbers("empty", "Bearer t")

        assertThat(response.statusCode).isEqualTo(HttpStatus.OK)
        assertThat(response.body).isEqualTo(
            ProductNumbers(
                spendCents = 0L,
                currency = null,
                byRequest = emptyList(),
                currencies = emptyMap(),
                ideaToLive = null,
            ),
        )
    }

    @Test
    fun `answers 401 and reads no store when the gate refuses the token`() {
        val error = ErrorBody(code = "unauthorized", message = "m", next = "n")
        given(gate.check("Bearer none", "read"))
            .willReturn(GateVerdict.Refused(HttpStatus.UNAUTHORIZED, error))

        val response = controller.readProductNumbers("alpha", "Bearer none")

        assertThat(response.statusCode).isEqualTo(HttpStatus.UNAUTHORIZED)
        assertThat(response.body).isEqualTo(error)
        verifyNoInteractions(requests, spend)
    }

    private fun request(key: String, title: String, product: String) =
        Request(
            key = key,
            title = title,
            product = product,
            sourceLink = "https://example.test/$product/$key",
            state = "received",
        )

    private fun entry(request: String, cents: Long, at: Instant) =
        SpendRecord(
            request = request,
            leaf = 11,
            kind = "sandbox",
            amountCents = cents,
            currency = "USD",
            source = "sandbox run",
            entryId = "entry-$request-$cents",
            at = at,
        )
}
