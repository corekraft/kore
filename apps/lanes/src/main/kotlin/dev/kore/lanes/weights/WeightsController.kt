package dev.kore.lanes.weights

import dev.kore.lanes.api.ErrorBody
import dev.kore.lanes.flags.FlagSource
import dev.kore.lanes.flags.isOn
import dev.kore.lanes.github.githubRefusalBody
import dev.kore.lanes.github.missingLeafNextStep
import dev.kore.lanes.security.BearerGate
import dev.kore.lanes.security.GateVerdict
import org.springframework.http.HttpHeaders
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RestController

@RestController
class WeightsController(
    private val board: WeightBoard,
    private val gate: BearerGate,
    private val flags: FlagSource,
) {
    @PutMapping("/weights/{product}")
    fun setWeight(
        @PathVariable product: String,
        @RequestHeader(HttpHeaders.AUTHORIZATION, required = false) authorization: String?,
        @RequestHeader(IDEMPOTENCY_KEY_HEADER, required = false) idempotencyKey: String?,
        @RequestBody(required = false) body: String?,
    ): ResponseEntity<*> {
        if (!isOn(FLAG, flags)) return ResponseEntity.notFound().build<Any>()
        val verdict = gate.check(authorization, SET_WEIGHT_SCOPE)
        if (verdict !is GateVerdict.Admitted) return ResponseEntity.status((verdict as GateVerdict.Refused).status).body(verdict.error)
        if (!SLUG.matches(product)) return ResponseEntity.badRequest().body(badProduct(product))
        val key = try {
            parseIdempotencyKey(idempotencyKey)
        } catch (refusal: WeightRefused) {
            return ResponseEntity.badRequest().body(refusal.error)
        }
        val request = try {
            parseSetWeight(body)
        } catch (refusal: WeightRefused) {
            return ResponseEntity.badRequest().body(refusal.error)
        }
        return when (val outcome = board.setWeight(key, product, request.weight, request.reason, request.version, verdict.identity)) {
            is SetWeightOutcome.StaleVersion -> ResponseEntity.status(HttpStatus.CONFLICT)
                .body(staleVersion(product, request.version, outcome.current))
            SetWeightOutcome.KeyReused -> ResponseEntity.badRequest().body(keyReused())
            SetWeightOutcome.Written, SetWeightOutcome.Unchanged, SetWeightOutcome.Repeated ->
                ResponseEntity.noContent().build<Any>()
        }
    }

    private fun badProduct(product: String) = ErrorBody(
        code = "bad-request",
        message = "The product `$product` is not a slug. A slug holds lower-case letters, digits and hyphens, such as alpha.",
        next = "Send the product as a slug of lower-case letters, digits and hyphens, for example `/weights/alpha`.",
    )

    private fun staleVersion(product: String, sent: Long, current: Long) = ErrorBody(
        code = "version-stale",
        message = "The version $sent of the weight of $product is not the current version $current. Lanes stored no weight.",
        next = "Read GET /weights, then send the change again with a new Idempotency-Key and the version that GET /weights shows. If GET /weights does not list the product, send version 0.",
    )

    private fun keyReused() = ErrorBody(
        code = "bad-request",
        message = "Refused, key reused: the Idempotency-Key completed for another weight change. Lanes keeps the key of each change that it answered with 204. With a database, Lanes keeps keys and versions after a restart. Without a database, they last until a restart.",
        next = "Send the change again with a new Idempotency-Key for a new change, or with the same product, weight, reason and version as the first call.",
    )

    @GetMapping("/weights")
    fun listWeights(
        @RequestHeader(HttpHeaders.AUTHORIZATION, required = false) authorization: String?,
    ): ResponseEntity<*> {
        if (!isOn(FLAG, flags)) return ResponseEntity.notFound().build<Any>()
        val verdict = gate.check(authorization, READ_SCOPE)
        if (verdict is GateVerdict.Refused) return ResponseEntity.status(verdict.status).body(verdict.error)
        return when (val listing = board.listWeights()) {
            is ListWeightsOutcome.Done -> ResponseEntity.ok(listing.weights)
            is ListWeightsOutcome.Refused ->
                ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE)
                    .body(githubRefusalBody(listing.result, leafNext = ::missingLeafNextStep))
        }
    }

    companion object {
        private const val FLAG = "lanes-weights"
        const val SET_WEIGHT_SCOPE = "set-weight"
        const val READ_SCOPE = "read"
        private val SLUG = Regex("[a-z0-9]+(-[a-z0-9]+)*")
    }
}
