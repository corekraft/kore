package dev.kore.lanes.claims

import dev.kore.lanes.api.ErrorBody
import dev.kore.lanes.flags.FlagSource
import dev.kore.lanes.flags.isOn
import dev.kore.lanes.github.GitHubAdapter
import dev.kore.lanes.github.GitHubPort
import dev.kore.lanes.github.GitHubResult
import dev.kore.lanes.github.githubRefusalBody
import dev.kore.lanes.github.missingLeafNextStep
import dev.kore.lanes.queues.QueueOrder
import dev.kore.lanes.security.BearerGate
import dev.kore.lanes.security.GateVerdict
import dev.kore.lanes.wayfinder.eligibility
import dev.kore.lanes.weights.LastGrantTimes
import dev.kore.lanes.weights.OpenClaimCounter
import dev.kore.lanes.weights.SlotProduct
import dev.kore.lanes.weights.WeightStore
import dev.kore.lanes.weights.choose
import java.math.BigDecimal
import org.slf4j.LoggerFactory
import org.springframework.beans.factory.ObjectProvider
import org.springframework.http.HttpHeaders
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RestController
import tools.jackson.core.JacksonException
import tools.jackson.databind.json.JsonMapper

data class NextClaimRequest(val product: String, val sandbox: String)

data class NotYourTurnBody(
    val code: String,
    val message: String,
    val next: String,
    val nextProduct: String?,
    val waitFor: String,
)

@RestController
class NextClaimController(
    private val storeProvider: ObjectProvider<ClaimStore>,
    private val weights: WeightStore,
    private val openClaims: OpenClaimCounter,
    private val queueOrder: QueueOrder,
    private val lastGrantTimes: LastGrantTimes,
    private val port: GitHubPort,
    private val gate: BearerGate,
    private val flags: FlagSource,
    private val locks: ClaimLocks = ClaimLocks(),
    private val log: (String) -> Unit = { LOGGER.info(it) },
) {
    private val mapper = JsonMapper.builder().build()

    @PostMapping(PATH)
    fun makeNextClaim(
        @RequestHeader(HttpHeaders.AUTHORIZATION, required = false) authorization: String?,
        @RequestBody(required = false) body: String?,
        @RequestHeader(ClaimsController.IDEMPOTENCY_KEY_HEADER, required = false) idempotencyKey: String? = null,
    ): ResponseEntity<*> {
        if (!isOn(FLAG, flags)) return ResponseEntity.notFound().build<Any>()
        if (!isOn(CLAIMS_FLAG, flags)) {
            return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).body(claimsFlagOff())
        }

        val verdict = gate.check(authorization, MAKE_CLAIM_SCOPE)
        if (verdict is GateVerdict.Refused) return ResponseEntity.status(verdict.status).body(verdict.error)
        val caller = (verdict as GateVerdict.Admitted).identity

        val store = storeProvider.getIfUnique() ?: return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE)
            .body(noDurableStore())

        val request = try {
            parseRequest(body)
        } catch (refusal: NextClaimRefused) {
            return ResponseEntity.badRequest().body(refusal.error)
        }

        val key = idempotencyKey ?: return ResponseEntity.badRequest().body(missingIdempotencyKey())
        if (key.isBlank() || key.length > 64) {
            return ResponseEntity.badRequest().body(invalidIdempotencyKey())
        }

        val sandboxLock = locks.lockSandbox(request.sandbox)
        sandboxLock.lock()
        try {
            locks.turnLock.lock()
            try {
                return makeNextClaimLocked(store, request, key, caller)
            } finally {
                locks.turnLock.unlock()
            }
        } finally {
            sandboxLock.unlock()
        }
    }

    private fun makeNextClaimLocked(
        store: ClaimStore,
        request: NextClaimRequest,
        key: String,
        caller: String,
    ): ResponseEntity<*> {
        val storedOutcome = try {
            store.storedOutcomeByRequest(key, request.product, request.sandbox, caller)
        } catch (_: ClaimRequestIdReused) {
            return ResponseEntity.status(HttpStatus.CONFLICT).body(requestIdReused())
        }
        if (storedOutcome != null) {
            return answerStoredOutcome(storedOutcome, request.sandbox)
        }
        if (store.byRequest(key) != null) {
            return answerStoredAfterReuse(store, key, request.product, request.sandbox, caller)
        }

        val openClaimRows = store.list(ClaimFilter(open = true))
        val openForSandbox = openClaimRows.firstOrNull { it.sandbox == request.sandbox && it.role == Role.WORKER }
        if (openForSandbox != null) {
            if (openForSandbox.holder != caller) {
                try {
                    store.recordLeafAlreadyClaimed(
                        openForSandbox.leaf,
                        request.sandbox,
                        Role.WORKER,
                        key,
                        caller,
                        request.product,
                        refusal = ClaimRefusal.SANDBOX_HELD_BY_ANOTHER,
                    )
                } catch (_: ClaimRequestIdReused) {
                    return ResponseEntity.status(HttpStatus.CONFLICT).body(requestIdReused())
                }
                return ResponseEntity.status(HttpStatus.CONFLICT).body(sandboxHeldByAnother(request.sandbox))
            }
            val opening = try {
                openClaimLocked(store, openForSandbox.leaf, request.sandbox, Role.WORKER, key, caller, request.product)
            } catch (_: ClaimRequestIdReused) {
                return answerStoredAfterReuse(store, key, request.product, request.sandbox, caller)
            }
            return answerNextOpening(opening, store, key, request.product, request.sandbox, caller)
        }
        val claimedLeaves = openClaimRows.map { it.leaf }.toSet()

        val weightsByProduct = weights.currentWeights()
        val openByProduct =
            when (val counted = openClaims.openClaimsByProduct()) {
                is GitHubResult.Done -> counted.value
                is GitHubResult.Refused ->
                    return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE)
                        .body(githubRefusalBody(counted, leafNext = ::missingLeafNextStep))
            }
        val products = (weightsByProduct.keys + openByProduct.keys).toSortedSet()
        val sluggedProducts = products.filter { product ->
            if (GitHubAdapter.SLUG.matches(product)) {
                true
            } else {
                log(
                    "Product `$product` is not a slug, so lanes skips it. " +
                        "Store the weight again under the lower-case slug of the product.",
                )
                false
            }
        }
        val leafByProduct = mutableMapOf<String, Int?>()

        for (product in sluggedProducts) {
            when (val first = firstEligibleLeaf(product, claimedLeaves)) {
                is FirstLeaf.Found -> leafByProduct[product] = first.leaf
                is FirstLeaf.Refused ->
                    return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE)
                        .body(githubRefusalBody(first.result, leafNext = ::missingLeafNextStep))
            }
        }

        val chosen = choose(
            sluggedProducts.map { product ->
                SlotProduct(
                    slug = product,
                    weight = BigDecimal.valueOf(weightsByProduct[product] ?: 0L),
                    hasEligibleLeaf = leafByProduct[product] != null,
                    openWorkerClaims = openByProduct[product] ?: 0,
                    lastGrantAt = lastGrantTimes.lastGrantAt(product),
                    stopTheLine = false,
                )
            },
        )

        if (chosen != request.product) {
            return ResponseEntity.status(HttpStatus.CONFLICT).body(notYourTurn(request.product, chosen))
        }

        val leaf = leafByProduct[request.product]
            ?: return ResponseEntity.status(HttpStatus.CONFLICT).body(notYourTurn(request.product, null))
        val existingClaimForKey = store.byRequest(key)
        if (existingClaimForKey != null &&
            (existingClaimForKey.leaf != leaf ||
                existingClaimForKey.sandbox != request.sandbox ||
                existingClaimForKey.role != Role.WORKER)
        ) {
            return answerStoredAfterReuse(store, key, request.product, request.sandbox, caller)
        }
        productLabelRefusal(leaf, request.product)?.let { return it }
        val opening = try {
            openClaimLocked(store, leaf, request.sandbox, Role.WORKER, key, caller, request.product)
        } catch (_: ClaimRequestIdReused) {
            return answerStoredAfterReuse(store, key, request.product, request.sandbox, caller)
        }
        return answerNextOpening(opening, store, key, request.product, request.sandbox, caller)
    }

    private fun openClaimLocked(
        store: ClaimStore,
        leaf: Int,
        sandbox: String,
        role: Role,
        key: String,
        holder: String,
        product: String,
    ): ClaimOpening {
        val leafLock = locks.lockLeaf(leaf)
        leafLock.lock()
        try {
            return openClaim(store, leaf, sandbox, role, key, holder, product)
        } finally {
            leafLock.unlock()
        }
    }

    private sealed interface FirstLeaf {
        data class Found(val leaf: Int?) : FirstLeaf

        data class Refused(val result: GitHubResult.Refused) : FirstLeaf
    }

    private fun firstEligibleLeaf(product: String, claimedLeaves: Set<Int>): FirstLeaf {
        val ordered = queueOrder.orderedLeaves(product)
        val candidates = if (ordered.isNotEmpty()) ordered else {
            when (val open = port.openLeaves(product)) {
                is GitHubResult.Done -> open.value.map { it.number }.sorted()
                is GitHubResult.Refused -> return FirstLeaf.Refused(open)
            }
        }
        for (leaf in candidates) {
            if (leaf in claimedLeaves) continue
            when (val result = eligibility(leaf, port)) {
                is GitHubResult.Done -> if (result.value == "eligible") {
                    when (val issue = port.issue(leaf)) {
                        is GitHubResult.Refused -> return FirstLeaf.Refused(issue)
                        is GitHubResult.Done ->
                            if (issue.value.labels.contains("product-$product")) return FirstLeaf.Found(leaf)
                    }
                }
                is GitHubResult.Refused -> return FirstLeaf.Refused(result)
            }
        }
        return FirstLeaf.Found(null)
    }

    private fun productLabelRefusal(leaf: Int, product: String): ResponseEntity<*>? =
        when (val result = port.issue(leaf)) {
            is GitHubResult.Refused ->
                ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE)
                    .body(githubRefusalBody(result, leafNext = ::missingLeafNextStep))
            is GitHubResult.Done ->
                if (result.value.labels.contains("product-$product")) null
                else ResponseEntity.status(HttpStatus.CONFLICT).body(leafProductChanged(leaf, product))
        }

    private fun parseRequest(body: String?): NextClaimRequest {
        if (body == null) throw NextClaimRefused(badRequestBody("Body is missing"))
        val node = try {
            mapper.readTree(body)
        } catch (syntax: JacksonException) {
            throw NextClaimRefused(badRequestBody("Body is not valid JSON"))
        }
        if (node == null || !node.isObject) throw NextClaimRefused(badRequestBody("Body is not a JSON object"))

        val productNode = node.get("product")
        if (productNode == null || !productNode.isString || productNode.asString().isBlank()) {
            throw NextClaimRefused(badRequestBody("Product must be a non-empty string"))
        }
        val sandboxNode = node.get("sandbox")
        if (sandboxNode == null || !sandboxNode.isString || sandboxNode.asString().isBlank()) {
            throw NextClaimRefused(badRequestBody("Sandbox must be a non-empty string"))
        }
        return NextClaimRequest(productNode.asString(), sandboxNode.asString())
    }

    private fun answerNextOpening(
        opening: ClaimOpening,
        store: ClaimStore,
        key: String,
        product: String,
        sandbox: String,
        holder: String,
    ): ResponseEntity<*> =
        when {
            opening is ClaimOpening.Refused && opening.error?.code == "request-id-reused" ->
                answerStoredAfterReuse(store, key, product, sandbox, holder)
            opening is ClaimOpening.Refused && opening.error?.code == "leaf-already-claimed" ->
                ResponseEntity.status(HttpStatus.CONFLICT).body(nextClaimLeafAlreadyClaimed())
            else -> answerOf(opening)
        }

    private fun answerStoredOutcome(outcome: ClaimOutcome, sandbox: String): ResponseEntity<*> =
        when (outcome) {
            is ClaimOutcome.Done -> ResponseEntity.ok(outcome.claim)
            is ClaimOutcome.Refused -> when (outcome.refusal) {
                ClaimRefusal.LEAF_ALREADY_CLAIMED -> ResponseEntity.status(HttpStatus.CONFLICT)
                    .body(nextClaimLeafAlreadyClaimed())
                ClaimRefusal.SANDBOX_HELD_BY_ANOTHER -> ResponseEntity.status(HttpStatus.CONFLICT)
                    .body(sandboxHeldByAnother(sandbox))
                else -> ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).build<Any>()
            }
        }

    private fun answerStoredAfterReuse(
        store: ClaimStore,
        key: String,
        product: String,
        sandbox: String,
        holder: String,
    ): ResponseEntity<*> {
        val outcome = try {
            store.storedOutcomeByRequest(key, product, sandbox, holder)
        } catch (_: ClaimRequestIdReused) {
            return ResponseEntity.status(HttpStatus.CONFLICT).body(requestIdReused())
        }
        if (outcome == null) return ResponseEntity.status(HttpStatus.CONFLICT).body(requestIdReused())
        return answerStoredOutcome(outcome, sandbox)
    }

    private fun notYourTurn(product: String, nextProduct: String?) = NotYourTurnBody(
        code = "not-your-turn",
        message =
            if (nextProduct == null) "No product can take a free slot now, so `$product` does not get the next claim. " +
                "`$product` has no weight above zero, has no eligible unclaimed leaf, or has no queued leaf with the label `product-$product`."
            else "It is not the turn of `$product`. The next product is `$nextProduct`.",
        next =
            if (nextProduct == null) "Option 1: set a weight above zero with `PUT /weights/{product}`. " +
                "Option 2: make a leaf of the product eligible. " +
                "Option 3: set the label `product-$product` on the queued leaf. " +
                "Option 4: wait for the event `slot-free`. Then call POST /next-claim again."
            else "Call POST /next-claim for product `$nextProduct`, or wait for the event `slot-free`.",
        nextProduct = nextProduct,
        waitFor = "slot-free",
    )

    private fun badRequestBody(reason: String) = ErrorBody(
        code = "bad-request",
        message = reason,
        next = "Send a JSON body with product (non-empty string) and sandbox (non-empty string).",
    )

    private fun missingIdempotencyKey() = ErrorBody(
        code = "bad-request",
        message = "Idempotency-Key header is missing",
        next = "Send the Idempotency-Key header with a unique value for each new claim.",
    )

    private fun invalidIdempotencyKey() = ErrorBody(
        code = "bad-request",
        message = "Idempotency-Key is blank or longer than 64 characters",
        next = "Send a non-empty Idempotency-Key with at most 64 characters.",
    )

    private fun requestIdReused() = ErrorBody(
        code = "request-id-reused",
        message = "This Idempotency-Key was already used for a different request or by another holder",
        next = "Send a new Idempotency-Key for a different product or sandbox.",
    )

    private fun leafProductChanged(leaf: Int, product: String) = ErrorBody(
        code = "leaf-product-changed",
        message = "Leaf $leaf no longer has the label product-$product",
        next = "Call POST /next-claim again with a new Idempotency-Key. Lanes skips leaves without the label of the product.",
    )

    private fun nextClaimLeafAlreadyClaimed() = ErrorBody(
        code = "leaf-already-claimed",
        message = "Another claim holds this leaf",
        next = "Call POST /next-claim again with a new Idempotency-Key, which skips claimed leaves.",
    )

    private fun sandboxHeldByAnother(sandbox: String) = ErrorBody(
        code = "leaf-already-claimed",
        message = "Another holder holds the open claim of sandbox `$sandbox`",
        next = "Use another sandbox with a new Idempotency-Key, or ask that holder to give the claim back with " +
            "`POST /claims/{key}/give-back` and then send the request again with a new Idempotency-Key. " +
            "Lanes keeps this refusal for the Idempotency-Key, so the same key gets this 409 again after the give-back, " +
            "and the same key with another sandbox gets 409 request-id-reused.",
    )

    private fun claimsFlagOff() = ErrorBody(
        code = "not-enabled",
        message =
            "The flag lanes-claims is off, so POST /next-claim cannot read or write claims. " +
                "Turn lanes-claims on, then call this route again.",
        next =
            "Read the flag state with `harness flag progress --environment <env>` and turn lanes-claims on " +
                "through `harness flag activate` after its proof is recorded.",
    )

    private fun noDurableStore() = ErrorBody(
        code = "no-durable-store",
        message = "This Lanes install has no claim database",
        next = "The database is not configured. The lead of Lanes configures the database. A retry does not help.",
    )

    private class NextClaimRefused(val error: ErrorBody) : Exception(error.message)

    companion object {
        const val PATH = "/next-claim"
        const val FLAG = "lanes-weights"
        const val CLAIMS_FLAG = "lanes-claims"
        const val MAKE_CLAIM_SCOPE = "make-claim"
        private val LOGGER = LoggerFactory.getLogger(NextClaimController::class.java)
    }
}
