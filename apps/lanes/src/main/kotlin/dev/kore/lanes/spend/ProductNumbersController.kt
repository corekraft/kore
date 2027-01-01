package dev.kore.lanes.spend

import dev.kore.lanes.flags.FlagSource
import dev.kore.lanes.flags.isOn
import dev.kore.lanes.requests.RequestStore
import dev.kore.lanes.security.BearerGate
import dev.kore.lanes.security.GateVerdict
import org.springframework.http.HttpHeaders
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RestController

data class ProductNumbers(
    val spendCents: Long?,
    val currency: String?,
    val byRequest: List<RequestSpend>,
    val currencies: Map<String, Long>,
    val ideaToLive: Any? = null,
)

@RestController
class ProductNumbersController(
    private val requests: RequestStore,
    private val spend: SpendStore,
    private val gate: BearerGate,
    private val flags: FlagSource,
) {
    @GetMapping("/products/{product}/numbers")
    fun readProductNumbers(
        @PathVariable("product") product: String,
        @RequestHeader(HttpHeaders.AUTHORIZATION, required = false) authorization: String?,
    ): ResponseEntity<*> {
        if (!isOn(FLAG, flags)) return ResponseEntity.notFound().build<Any>()
        val verdict = gate.check(authorization, SCOPE)
        if (verdict is GateVerdict.Refused) return ResponseEntity.status(verdict.status).body(verdict.error)
        val requestsOfProduct =
            requests.all().associateBy { it.key }.values.filter { it.product == product }
        val summaries = requestsOfProduct.map { RequestSummary(it.key, it.title) }
        val entries =
            spend.all().map { SpendEntry(it.request, it.amountCents, it.currency, it.at) }
        val result = spendOf(summaries, entries)
        return ResponseEntity.ok(
            ProductNumbers(
                spendCents = result.spendCents,
                currency = if (result.spendCents == null) null else result.currency,
                byRequest = result.byRequest,
                currencies = result.currencies,
                ideaToLive = null,
            ),
        )
    }

    companion object {
        const val FLAG = "lanes-requests"
        const val SCOPE = "read"
    }
}
