package dev.kore.lanes.queues

import dev.kore.lanes.api.ErrorBody
import dev.kore.lanes.flags.FlagSource
import dev.kore.lanes.flags.isOn
import dev.kore.lanes.github.GitHubResult
import dev.kore.lanes.github.githubRefusalBody
import dev.kore.lanes.security.BearerGate
import dev.kore.lanes.security.GateVerdict
import org.slf4j.LoggerFactory
import org.springframework.http.HttpHeaders
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RestController

class EnvoyOf(private val envoys: Map<String, String>) {
    fun envoyOf(product: String): String? = envoys[product]
}

data class QueueReadResponse(
    val product: String,
    val leaves: List<Int>,
    val version: Long,
    val missingLabels: List<MissingLabel>,
    val roundAgeSeconds: Long,
)

@RestController
class QueuesController(
    private val board: QueueBoard,
    private val queueView: QueueView,
    private val envoys: EnvoyOf,
    private val gate: BearerGate,
    private val flags: FlagSource,
) {
    @PutMapping("/queues/{product}")
    fun orderQueue(
        @PathVariable product: String,
        @RequestHeader(HttpHeaders.AUTHORIZATION, required = false) authorization: String?,
        @RequestHeader(IDEMPOTENCY_KEY_HEADER, required = false) idempotencyKey: String?,
        @RequestBody(required = false) body: String?,
    ): ResponseEntity<*> {
        if (!isOn(FLAG, flags)) return ResponseEntity.notFound().build<Any>()
        val verdict = gate.check(authorization, ORDER_QUEUE_SCOPE)
        if (verdict is GateVerdict.Refused) return ResponseEntity.status(verdict.status).body(verdict.error)
        val admitted = verdict as GateVerdict.Admitted
        val envoy = envoys.envoyOf(product)
        if (envoy == null || envoy != admitted.identity) return ResponseEntity.status(HttpStatus.FORBIDDEN).body(notEnvoy(product))
        val key = try {
            parseQueueIdempotencyKey(idempotencyKey)
        } catch (refusal: QueueRefused) {
            return ResponseEntity.badRequest().body(refusal.error)
        }
        val request = try {
            parseOrderQueue(body)
        } catch (refusal: QueueRefused) {
            return ResponseEntity.badRequest().body(refusal.error)
        }
        board.replay(key, product, request.leaves, request.reason, request.version)?.let { outcome ->
            return answerQueue(outcome, product, request.version)
        }
        if (!isOn(CLAIMS_FLAG, flags)) {
            return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).body(claimsOff())
        }
        return answerQueue(board.orderQueue(key, product, request.leaves, request.reason, request.version), product, request.version)
    }

    private fun answerQueue(outcome: SetQueueOutcome, product: String, version: Long): ResponseEntity<*> =
        when (outcome) {
            is SetQueueOutcome.Written -> ResponseEntity.ok(outcome.queue)
            is SetQueueOutcome.Unchanged -> ResponseEntity.ok(outcome.queue)
            is SetQueueOutcome.Repeated -> ResponseEntity.ok(outcome.queue)
            SetQueueOutcome.KeyReused -> ResponseEntity.badRequest().body(keyReused())
            is SetQueueOutcome.StaleVersion ->
                ResponseEntity.status(HttpStatus.CONFLICT).body(staleVersion(product, version, outcome.current))
            is SetQueueOutcome.ForeignLeaf ->
                ResponseEntity.status(HttpStatus.UNPROCESSABLE_CONTENT)
                    .body(foreignLeaf(product, outcome.leaf, outcome.leafProduct))
            is SetQueueOutcome.LeafUnreadable -> {
                log.warn("The product label of leaf {} could not be read: {}", outcome.leaf, outcome.message)
                ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE)
                    .body(unreadableLeaf(outcome.leaf, outcome.code))
            }
        }

    @GetMapping("/queues/{product}")
    fun readQueue(
        @PathVariable product: String,
        @RequestHeader(HttpHeaders.AUTHORIZATION, required = false) authorization: String?,
    ): ResponseEntity<*> {
        if (!isOn(FLAG, flags)) return ResponseEntity.notFound().build<Any>()
        val verdict = gate.check(authorization, READ_SCOPE)
        if (verdict is GateVerdict.Refused) return ResponseEntity.status(verdict.status).body(verdict.error)
        if (!isOn(CLAIMS_FLAG, flags)) {
            return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).body(claimsOffForRead())
        }
        if (!SLUG.matches(product)) {
            return ResponseEntity.badRequest().body(badProduct(product))
        }
        val stored = board.readQueue(product)
        return when (val result = queueView.read(product, orderedLeaves = stored.leaves)) {
            is GitHubResult.Done ->
                ResponseEntity.ok(
                    QueueReadResponse(
                        product = result.value.product,
                        leaves = result.value.leaves,
                        version = stored.version,
                        missingLabels = result.value.missingLabels,
                        roundAgeSeconds = result.value.roundAgeSeconds,
                    ),
                )
            is GitHubResult.Refused ->
                ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE)
                    .body(githubRefusalBody(result, leafNext = ::queueReadNextStep))
        }
    }

    private fun notEnvoy(product: String) = ErrorBody(
        code = "forbidden",
        message = "The caller is not the envoy of product `$product`. Only the caller that the setting `lanes.envoy-of.$product` names may order this queue.",
        next = "Ask the owner of `$product` to name this caller in `lanes.envoy-of.$product` with the identity `<azp>/<sub>` of the token, or send the call with the token of the product's envoy.",
    )

    private fun foreignLeaf(product: String, leaf: Int, leafProduct: String) = ErrorBody(
        code = "queue-foreign-leaf",
        message = "Leaf $leaf has the label `product-$leafProduct`, so it belongs to product `$leafProduct`, not to `$product`. Lanes stored no order.",
        next = "Remove leaf $leaf from this order, or send the order to the queue of `$leafProduct`.",
    )

    private fun claimsOff() = ErrorBody(
        code = "not-enabled",
        message = "Lanes could not read the product labels of the leaves because the flag lanes-claims is off, so it stored no order. Its proof is a live run on kore-nonprod that makes and ends a claim through the API.",
        next = "Turn on the flag lanes-claims. It turns on only after its proof is recorded, through `harness flag activate`. Then send the order again.",
    )

    private fun claimsOffForRead() = ErrorBody(
        code = "not-enabled",
        message = "Lanes could not read the open leaves and labels of the product because the flag lanes-claims is off.",
        next = "Turn on the flag lanes-claims through `harness flag activate` after its proof is recorded. Then call this route again.",
    )

    private fun badProduct(product: String) = ErrorBody(
        code = "bad-request",
        message = "The product `$product` is not a slug. A slug holds lower-case letters, digits and hyphens, such as alpha.",
        next = "Send the product as a slug of lower-case letters, digits and hyphens, for example `/queues/alpha`.",
    )

    private fun unreadableLeaf(leaf: Int, code: String) = ErrorBody(
        code = code,
        message = unreadableLeafMessage(leaf, code),
        next = nextStepOf(leaf, code),
    )

    private fun unreadableLeafMessage(leaf: Int, code: String): String =
        when (code) {
            "credential-absent" ->
                "Lanes could not read the product label of leaf $leaf because the credential lanes-github is absent, so it stored no order."
            "github-unavailable" ->
                "Lanes could not read the product label of leaf $leaf because GitHub gave no usable answer: it sent no answer, returned a server error, rate-limited the read, refused the read, or sent an unreadable answer, so it stored no order."
            "not-enabled" ->
                "Lanes could not read the product label of leaf $leaf because the flag lanes-claims is off, so it stored no order."
            "too-many-blockers" ->
                "Lanes could not read the product label of leaf $leaf because GitHub returned a full page of blockers for it, so it stored no order."
            "issue-not-found" ->
                "Lanes could not read the product label of leaf $leaf because GitHub has no issue $leaf, so it stored no order."
            else ->
                "Lanes could not read the product label of leaf $leaf, so it stored no order."
        }

    private fun nextStepOf(leaf: Int, code: String): String =
        when (code) {
            "credential-absent" -> "Set the credential lanes-github, restart the service, then send the order again."
            "github-unavailable" ->
                "Send the same order with the same Idempotency-Key again later. If the failure stays, check that the credential lanes-github can read leaf $leaf on GitHub."
            "not-enabled" ->
                "Turn on the flag lanes-claims. Its proof is a live run on kore-nonprod that makes and ends a claim through the API. It turns on only after its proof is recorded, through `harness flag activate`. Then send the order again."
            "too-many-blockers" ->
                "Count the open blockers of leaf $leaf on GitHub and close some of them, then send the order again."
            "issue-not-found" ->
                "Check the leaf number. The issue must exist on GitHub and carry the product label of this product, then send the order again."
            else -> "Check the issue on GitHub, then send the order again."
        }

    private fun staleVersion(product: String, sent: Long, current: Long) = ErrorBody(
        code = "version-stale",
        message = "The version $sent of the queue of $product is not the current version $current. Lanes stored no order.",
        next = "Read GET /queues/$product, then send the order again with a new Idempotency-Key and the current version. A product with no stored order starts at version 0, and each stored order grows the version by 1.",
    )

    private fun keyReused() = ErrorBody(
        code = "bad-request",
        message = "Refused, key reused: the Idempotency-Key completed for another queue order. Lanes keeps the key of each order that it answered with 200, and keys and versions last only until a restart.",
        next = "Send the order again with a new Idempotency-Key for a new order, or with the same product, leaves, reason and version as the first call.",
    )

    companion object {
        private val log = LoggerFactory.getLogger("dev.kore.lanes.queues")

        const val FLAG = "lanes-weights"
        const val CLAIMS_FLAG = "lanes-claims"
        const val ORDER_QUEUE_SCOPE = "order-queue"
        const val READ_SCOPE = "read"
        private val SLUG = Regex("[a-z0-9]+(-[a-z0-9]+)*")
    }
}

fun queueReadNextStep(leaf: Int?): String =
    if (leaf == null) {
        "Call this route again. If it fails again, check that the lanes-github credential can read the issue."
    } else {
        "Call this route again. If it fails again, check that the lanes-github credential can read issue $leaf."
    }
