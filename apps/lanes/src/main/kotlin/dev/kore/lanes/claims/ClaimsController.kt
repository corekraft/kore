package dev.kore.lanes.claims

import dev.kore.lanes.api.ErrorBody
import dev.kore.lanes.flags.FlagSource
import dev.kore.lanes.flags.isOn
import dev.kore.lanes.github.GitHubPort
import dev.kore.lanes.github.GitHubResult
import dev.kore.lanes.github.IssueView
import dev.kore.lanes.github.githubRefusalBody
import dev.kore.lanes.redaction.refusal
import dev.kore.lanes.sandboxask.SandboxAskPort
import dev.kore.lanes.sandboxask.SandboxAskRequest
import dev.kore.lanes.sandboxask.SandboxAskResult
import dev.kore.lanes.sandboxask.SandboxReleaseResult
import dev.kore.lanes.security.BearerGate
import dev.kore.lanes.security.GateVerdict
import dev.kore.lanes.wayfinder.eligibility
import java.security.MessageDigest
import org.slf4j.LoggerFactory
import org.springframework.beans.factory.ObjectProvider
import org.springframework.http.HttpHeaders
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController
import tools.jackson.core.JacksonException
import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper

data class LeafNotEligibleBody(
    val code: String,
    val message: String,
    val next: String,
    val reason: String,
)

private object RefusingSandboxAskPort : SandboxAskPort {
    override fun ask(key: String, request: SandboxAskRequest): SandboxAskResult =
        SandboxAskResult.Refused(
            code = "not-enabled",
            message = "No sandbox ask port is configured, so Lanes cannot ask for a sandbox.",
            next = "Configure the sandbox ask port, then send the claim again with the same Idempotency-Key.",
        )

    override fun release(sandboxId: String): SandboxReleaseResult =
        SandboxReleaseResult.Refused(
            code = "not-enabled",
            message = "No sandbox ask port is configured, so Lanes cannot release sandbox $sandboxId.",
        )
}

@RestController
class ClaimsController(
    private val storeProvider: ObjectProvider<ClaimStore>,
    private val gate: BearerGate,
    private val flags: FlagSource,
    private val port: GitHubPort,
    private val sandboxAsk: SandboxAskPort = RefusingSandboxAskPort,
    private val locks: ClaimLocks = ClaimLocks(),
    private val log: (String) -> Unit = { LOGGER.info(it) },
) {
    private val mapper = JsonMapper.builder().build()

    @GetMapping("/claims/{key}")
    fun getClaim(
        @RequestHeader(HttpHeaders.AUTHORIZATION, required = false) authorization: String?,
        @PathVariable key: String,
    ): ResponseEntity<*> {
        if (!isOn(FLAG, flags)) return ResponseEntity.notFound().build<Any>()

        val verdict = gate.check(authorization, READ_SCOPE)
        if (verdict is GateVerdict.Refused) return ResponseEntity.status(verdict.status).body(verdict.error)

        val store = storeProvider.getIfUnique() ?: return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE)
            .body(noDurableStore())

        val claim = store.byKey(key) ?: return ResponseEntity.status(HttpStatus.NOT_FOUND)
            .body(claimNotFound())

        return ResponseEntity.ok(claim)
    }

    @GetMapping("/claims")
    fun listClaims(
        @RequestHeader(HttpHeaders.AUTHORIZATION, required = false) authorization: String?,
        @RequestParam(required = false, name = "open") openParam: String?,
        @RequestParam(required = false, name = "leaf") leafParam: String?,
        @RequestParam(required = false) product: String?,
    ): ResponseEntity<*> {
        if (!isOn(FLAG, flags)) return ResponseEntity.notFound().build<Any>()

        val verdict = gate.check(authorization, READ_SCOPE)
        if (verdict is GateVerdict.Refused) return ResponseEntity.status(verdict.status).body(verdict.error)

        val store = storeProvider.getIfUnique() ?: return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE)
            .body(noDurableStore())

        val open = when (openParam) {
            null -> null
            "true" -> true
            "false" -> false
            else -> return ResponseEntity.badRequest().body(invalidOpenParameter())
        }

        val leaf = try {
            leafParam?.toInt()
        } catch (e: NumberFormatException) {
            return ResponseEntity.badRequest().body(invalidLeafParameter())
        }

        val filter = ClaimFilter(open = open, leaf = leaf)
        var claims = store.list(filter)

        if (product != null) {
            val filtered = mutableListOf<Claim>()
            val leafCache = mutableMapOf<Int, GitHubResult<IssueView>>()
            for (claim in claims) {
                val issueResult = leafCache.getOrPut(claim.leaf) { port.issue(claim.leaf) }
                when (issueResult) {
                    is GitHubResult.Done -> {
                        if (issueResult.value.labels.any { it == "product-$product" }) {
                            filtered.add(claim)
                        }
                    }
                    is GitHubResult.Refused -> {
                        if (issueResult.code != "issue-not-found") {
                            return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).body(
                                ErrorBody(
                                    code = issueResult.code,
                                    message = issueResult.message,
                                    next = nextStepOf(issueResult.code),
                                ),
                            )
                        }
                    }
                }
            }
            claims = filtered
        }

        val sorted = if (leaf != null) claims.reversed() else claims

        return ResponseEntity.ok(mapOf("claims" to sorted))
    }

    private fun nextStepOf(code: String): String =
        when (code) {
            "credential-absent" -> "Set the credential lanes-github, restart the service, then call this route again."
            "github-unavailable" -> "GitHub did not answer the request. Retry this route later."
            "not-enabled" -> "The flag lanes-claims is off. Turn it on through `harness flag activate` after its proof is recorded, then call this route again."
            "too-many-blockers" -> "Shorten the blocker list of the issue on GitHub, then call this route again."
            else -> "Read the issues on GitHub until Lanes reads them, then call this route again."
        }

    @PostMapping("/claims")
    fun makeClaim(
        @RequestHeader(HttpHeaders.AUTHORIZATION, required = false) authorization: String?,
        @RequestBody(required = false) body: String?,
        @RequestHeader(IDEMPOTENCY_KEY_HEADER, required = false) idempotencyKey: String? = null,
    ): ResponseEntity<*> {
        if (!isOn(FLAG, flags)) return ResponseEntity.notFound().build<Any>()

        val store = storeProvider.getIfUnique() ?: return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE)
            .body(noDurableStore())

        val verdict = gate.check(authorization, MAKE_CLAIM_SCOPE)
        if (verdict is GateVerdict.Refused) return ResponseEntity.status(verdict.status).body(verdict.error)
        val caller = (verdict as GateVerdict.Admitted).identity

        val (request, role) = try {
            parseRequest(body)
        } catch (refusal: ClaimRequestRefused) {
            return ResponseEntity.badRequest().body(refusal.error)
        }

        val key = idempotencyKey ?: return ResponseEntity.badRequest().body(missingIdempotencyKey())
        if (key.isBlank() || key.length > 64) {
            return ResponseEntity.badRequest().body(invalidIdempotencyKey())
        }

        val leafLock = locks.lockLeaf(request.leaf)
        val keyLock = locks.lockKey(key)
        leafLock.lock()
        keyLock.lock()
        try {
            return makeClaimLocked(store, request, role, key, caller)
        } finally {
            keyLock.unlock()
            leafLock.unlock()
        }
    }

    private fun makeClaimLocked(
        store: ClaimStore,
        request: MakeClaimRequest,
        role: Role,
        key: String,
        caller: String,
    ): ResponseEntity<*> {
        val storedOutcome = try {
            store.storedOutcome(key, request.leaf, role, caller)
        } catch (_: ClaimRequestIdReused) {
            return ResponseEntity.status(HttpStatus.CONFLICT).body(requestIdReused())
        }
        if (storedOutcome != null) {
            return when (storedOutcome) {
                is ClaimOutcome.Done -> ResponseEntity.ok(storedOutcome.claim)
                is ClaimOutcome.Refused -> when (storedOutcome.refusal) {
                    ClaimRefusal.LEAF_ALREADY_CLAIMED -> ResponseEntity.status(HttpStatus.CONFLICT)
                        .body(leafAlreadyClaimed())
                    else -> ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).build<Any>()
                }
            }
        }

        val existingClaimForKey = store.byRequest(key)
        if (existingClaimForKey != null) {
            if (existingClaimForKey.holder != caller) {
                return ResponseEntity.status(HttpStatus.CONFLICT).body(requestIdReused())
            }
            if (existingClaimForKey.leaf == request.leaf && existingClaimForKey.role == role) {
                return ResponseEntity.ok(existingClaimForKey)
            }
            return ResponseEntity.status(HttpStatus.CONFLICT).body(requestIdReused())
        }

        val existingOpenClaims = store.list(ClaimFilter(open = true, leaf = request.leaf))
        val existingOpenClaim = existingOpenClaims.firstOrNull { it.role == role && it.holder == caller }
        if (existingOpenClaim != null) {
            return try {
                when (val outcome = store.open(request.leaf, existingOpenClaim.sandbox, role, key, caller)) {
                    is ClaimOutcome.Done -> ResponseEntity.ok(outcome.claim)
                    is ClaimOutcome.Refused -> {
                        recordHeldLeafRefusal(store, request, existingOpenClaim.sandbox, role, key, caller)
                            ?.let { return it }
                        ResponseEntity.status(HttpStatus.CONFLICT).body(leafAlreadyClaimed())
                    }
                }
            } catch (_: ClaimRequestIdReused) {
                ResponseEntity.status(HttpStatus.CONFLICT).body(requestIdReused())
            }
        }
        if (existingOpenClaims.isNotEmpty()) {
            val holding = existingOpenClaims.first()
            recordHeldLeafRefusal(store, request, holding.sandbox, role, key, caller)?.let { return it }
            return ResponseEntity.status(HttpStatus.CONFLICT).body(leafAlreadyClaimed())
        }

        when (val result = eligibility(request.leaf, port)) {
            is GitHubResult.Done -> {
                val reason = result.value
                if (reason != "eligible") {
                    return ResponseEntity.status(HttpStatus.UNPROCESSABLE_ENTITY)
                        .body(leafNotEligible(request.leaf, reason))
                }
            }
            is GitHubResult.Refused ->
                return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).body(githubRefusalBody(result))
        }

        val claimKey = store.nextClaimKey()
        val askKey = derivedAskKey(request, role, key, caller)
        val ask =
            SandboxAskRequest(
                lane = LANE,
                product = PRODUCT,
                idea = "leaf-${request.leaf}",
                live = LIVE,
            )
        val sandbox = when (val answer = sandboxAsk.ask(askKey, ask)) {
            is SandboxAskResult.Done -> answer.sandbox
            is SandboxAskResult.Refused ->
                return ResponseEntity.status(sandboxRefusedStatus(answer)).body(sandboxRefused(answer))
        }

        return try {
            when (val outcome = store.openWithKey(request.leaf, sandbox, role, key, claimKey, caller)) {
                is ClaimOutcome.Done -> {
                    val statusCode = if (outcome.claim.key == claimKey) HttpStatus.CREATED else HttpStatus.OK
                    ResponseEntity.status(statusCode).body(outcome.claim)
                }
                is ClaimOutcome.Refused -> {
                    releaseSandbox(sandbox)
                    when (outcome.refusal) {
                        ClaimRefusal.LEAF_ALREADY_CLAIMED -> ResponseEntity.status(HttpStatus.CONFLICT)
                            .body(leafAlreadyClaimed())
                        else -> ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).build<Any>()
                    }
                }
            }
        } catch (_: ClaimRequestIdReused) {
            releaseSandbox(sandbox)
            ResponseEntity.status(HttpStatus.CONFLICT).body(requestIdReused())
        } catch (error: RuntimeException) {
            throw error
        }
    }

    private fun recordHeldLeafRefusal(
        store: ClaimStore,
        request: MakeClaimRequest,
        sandbox: String,
        role: Role,
        key: String,
        caller: String,
    ): ResponseEntity<*>? =
        try {
            store.recordLeafAlreadyClaimed(request.leaf, sandbox, role, key, caller)
            null
        } catch (_: ClaimRequestIdReused) {
            ResponseEntity.status(HttpStatus.CONFLICT).body(requestIdReused())
        }

    private fun releaseSandbox(sandboxId: String) {
        val result = sandboxAsk.release(sandboxId)
        if (result is SandboxReleaseResult.Refused) {
            log(
                "Sandbox $sandboxId release was refused with code ${result.code} and message ${result.message}. " +
                    "Delete the sandbox with DELETE /api/v1/agent-sandboxes/$sandboxId and the Lanes service token.",
            )
        }
    }

    @PostMapping("/claims/{key}/give-back")
    fun giveBackClaim(
        @RequestHeader(HttpHeaders.AUTHORIZATION, required = false) authorization: String?,
        @RequestBody(required = false) body: String?,
        @PathVariable key: String,
    ): ResponseEntity<*> {
        if (!isOn(FLAG, flags)) return ResponseEntity.notFound().build<Any>()

        val store = storeProvider.getIfUnique() ?: return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE)
            .body(noDurableStore())

        val verdict = gate.checkAnyOf(authorization, GIVE_BACK_SCOPES)
        if (verdict is GateVerdict.Refused) return ResponseEntity.status(verdict.status).body(verdict.error)
        val caller = verdict as GateVerdict.Admitted

        val claim = store.byKey(key) ?: return ResponseEntity.status(HttpStatus.NOT_FOUND).body(claimNotFound())

        if (!GiveBackPermission.admits(caller, claim.holder, store.productOf(key))) {
            log("Give-back of claim $key was refused, because the token is neither its holder nor the envoy of its product.")
            return ResponseEntity.status(HttpStatus.FORBIDDEN).body(giveBackForbidden())
        }

        val reason = try {
            parseGiveBackRequest(body)
        } catch (refusal: GiveBackRequestRefused) {
            return ResponseEntity.badRequest().body(refusal.error)
        }

        return when (val outcome = store.end(key, EndReason.GIVEN_BACK, reason, caller.identity)) {
            is ClaimOutcome.Done -> ResponseEntity.ok(outcome.claim)
            is ClaimOutcome.Refused -> when (outcome.refusal) {
                ClaimRefusal.CLAIM_NOT_FOUND -> ResponseEntity.status(HttpStatus.NOT_FOUND)
                    .body(claimNotFound())
                ClaimRefusal.CLAIM_ALREADY_ENDED -> ResponseEntity.status(HttpStatus.CONFLICT)
                    .body(claimAlreadyEnded())
                else -> ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).build<Any>()
            }
        }
    }

    @PostMapping("/claims/{key}/end")
    fun endClaim(
        @RequestHeader(HttpHeaders.AUTHORIZATION, required = false) authorization: String?,
        @RequestBody(required = false) body: String?,
        @PathVariable key: String,
    ): ResponseEntity<*> {
        if (!isOn(FLAG, flags)) return ResponseEntity.notFound().build<Any>()

        val store = storeProvider.getIfUnique() ?: return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE)
            .body(noDurableStore())

        val verdict = gate.check(authorization, WRITE_REQUEST_STATE_SCOPE)
        if (verdict is GateVerdict.Refused) return ResponseEntity.status(verdict.status).body(verdict.error)
        val caller = (verdict as GateVerdict.Admitted).identity

        val reason = try {
            parseEndRequest(body)
        } catch (refusal: EndRequestRefused) {
            return ResponseEntity.badRequest().body(refusal.error)
        }

        return when (val outcome = store.end(key, reason, null, caller)) {
            is ClaimOutcome.Done -> ResponseEntity.ok(outcome.claim)
            is ClaimOutcome.Refused -> when (outcome.refusal) {
                ClaimRefusal.CLAIM_NOT_FOUND -> ResponseEntity.status(HttpStatus.NOT_FOUND)
                    .body(claimNotFound())
                ClaimRefusal.CLAIM_ALREADY_ENDED -> ResponseEntity.status(HttpStatus.CONFLICT)
                    .body(claimAlreadyEnded())
                else -> ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).build<Any>()
            }
        }
    }

    private fun parseEndRequest(body: String?): EndReason {
        if (body == null) throw EndRequestRefused(badEndBody("Body is missing"))
        val node = try {
            mapper.readTree(body)
        } catch (e: JacksonException) {
            throw EndRequestRefused(badEndBody("Body is not valid JSON"))
        }
        if (!node.isObject) throw EndRequestRefused(badEndBody("Body is not a JSON object"))

        val reasonNode = node.get("reason")
        if (reasonNode == null || !reasonNode.isString) {
            throw EndRequestRefused(badEndBody("Reason must be a string"))
        }

        return when (reasonNode.asString()) {
            EndReason.MERGED.wire -> EndReason.MERGED
            EndReason.SANDBOX_GONE.wire -> EndReason.SANDBOX_GONE
            EndReason.GIVEN_BACK.wire -> throw EndRequestRefused(givenBackOnEndRefusal())
            else -> throw EndRequestRefused(badEndBody("Reason is not one of merged or sandbox-gone"))
        }
    }

    private fun badEndBody(message: String) = ErrorBody(
        code = "bad-request",
        message = message,
        next = "Send a JSON body with reason set to merged or sandbox-gone.",
    )

    private fun givenBackOnEndRefusal() = ErrorBody(
        code = "bad-request",
        message = "Reason given-back is not valid on this route, because a claim given back ends through its give-back route.",
        next = "To give the claim back, call POST /claims/{key}/give-back with a reason. To end the claim as merged or sandbox-gone, send that reason on this route.",
    )

    private fun parseRequest(body: String?): Pair<MakeClaimRequest, Role> {
        if (body == null) throw ClaimRequestRefused(badRequestBody("Body is missing"))
        val node = try {
            mapper.readTree(body)
        } catch (e: JacksonException) {
            throw ClaimRequestRefused(badRequestBody("Body is not valid JSON"))
        }
        if (!node.isObject) throw ClaimRequestRefused(badRequestBody("Body is not a JSON object"))

        val leafNode = node.get("leaf")
        if (leafNode == null || !leafNode.isIntegralNumber || !leafNode.canConvertToInt() || leafNode.asInt() < 1) {
            throw ClaimRequestRefused(badRequestBody("Leaf must be an integer at least 1"))
        }
        val leaf = leafNode.asInt()

        val roleNode = node.get("role")
        if (roleNode == null || !roleNode.isString || roleNode.asString().isBlank()) {
            throw ClaimRequestRefused(badRequestBody("Role must be a non-empty string"))
        }
        val roleString = roleNode.asString()

        val role = try {
            Role.entries.single { it.wire == roleString }
        } catch (_: NoSuchElementException) {
            throw ClaimRequestRefused(badRequestBody("Role $roleString is unknown"))
        }

        return MakeClaimRequest(leaf, roleString) to role
    }

    private fun badRequestBody(reason: String) = ErrorBody(
        code = "bad-request",
        message = reason,
        next = "Send a JSON body with leaf (integer >= 1) and role (worker, envoy or lane-lead).",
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

    private fun leafNotEligible(leaf: Int, reason: String) = LeafNotEligibleBody(
        code = "leaf-not-eligible",
        message = "Leaf $leaf is not eligible because of `$reason`.",
        next = nextStepForEligibility(reason),
        reason = reason,
    )

    private fun nextStepForEligibility(reason: String): String =
        when (reason) {
            "issue-closed" -> "Pick an open leaf."
            "has-sub-issues" -> "Claim one of its sub-issues."
            "has-open-blocker" -> "Wait until the blocker closes."
            "not-ready-for-agent" -> "Wait until ticket review passes."
            "pull-request-open" -> "Wait until the pull request closes or merges."
            else -> "Pick an eligible leaf."
        }

    private fun requestIdReused() = ErrorBody(
        code = "request-id-reused",
        message = "This Idempotency-Key was already used for a different request or by another holder",
        next = "Send a new Idempotency-Key for a different leaf or role.",
    )

    private fun leafAlreadyClaimed() = ErrorBody(
        code = "leaf-already-claimed",
        message = "Another claim holds this leaf",
        next = "Pick another leaf. To try this leaf again after the claim ends, send a new Idempotency-Key.",
    )

    private fun sandboxRefused(refusal: SandboxAskResult.Refused) = ErrorBody(
        code = refusal.code,
        message = refusal.message,
        next = refusal.next,
    )

    private fun sandboxRefusedStatus(refusal: SandboxAskResult.Refused): HttpStatus =
        when (refusal.code) {
            "credential-absent" -> HttpStatus.SERVICE_UNAVAILABLE
            "sandbox-key-conflict" -> HttpStatus.CONFLICT
            else -> HttpStatus.BAD_GATEWAY
        }

    private fun derivedAskKey(request: MakeClaimRequest, role: Role, key: String, caller: String): String {
        val canonical = listOf(
            key,
            request.leaf.toString(),
            role.wire,
            PRODUCT,
            caller,
            SUBORG,
            LANE,
            LIVE.toString(),
        ).joinToString("\n")
        val digest = MessageDigest.getInstance("SHA-256").digest(canonical.toByteArray(Charsets.UTF_8))
        val hex = digest.joinToString("") { (it.toInt() and 0xff).toString(16).padStart(2, '0') }
        return ASK_KEY_PREFIX + hex.take(ASK_KEY_HEX_LENGTH)
    }

    private fun noDurableStore() = ErrorBody(
        code = "no-durable-store",
        message = "This Lanes install has no claim database",
        next = "The database is not configured. The lead of Lanes configures the database. A retry does not help.",
    )

    private fun claimNotFound() = ErrorBody(
        code = "claim-not-found",
        message = "No claim has this key",
        next = "Check the claim key and try again.",
    )

    private fun invalidLeafParameter() = ErrorBody(
        code = "bad-request",
        message = "Leaf must be an integer",
        next = "Send the leaf query parameter as an integer.",
    )

    private fun invalidOpenParameter() = ErrorBody(
        code = "bad-request",
        message = "Open must be true or false",
        next = "Send the open query parameter as true or false.",
    )

    private fun claimAlreadyEnded() = ErrorBody(
        code = "claim-already-ended",
        message = "This claim already ended",
        next = "There is nothing to give back. Do not send this call again.",
    )

    private fun giveBackForbidden() = ErrorBody(
        code = "forbidden",
        message = "This token may not give back this claim. Only the holder of the claim and the envoy of its product may give it back.",
        next = "Send a token of the holder of this claim, or a token with the scope `order-queue` for the product of this claim. The claim stays open.",
    )

    private fun parseGiveBackRequest(body: String?): String {
        if (body == null) throw GiveBackRequestRefused(badGiveBackBody("Body is missing"))
        val node = try {
            mapper.readTree(body)
        } catch (e: JacksonException) {
            throw GiveBackRequestRefused(badGiveBackBody("Body is not valid JSON"))
        }
        if (!node.isObject) throw GiveBackRequestRefused(badGiveBackBody("Body is not a JSON object"))

        val reasonNode = node.get("reason")
        if (reasonNode == null || !reasonNode.isString) {
            throw GiveBackRequestRefused(badGiveBackBody("Reason must be a string"))
        }
        val reason = reasonNode.asString()

        if (reason.isBlank() || reason.length > 200) {
            throw GiveBackRequestRefused(badGiveBackBody("Reason must be 1 to 200 characters"))
        }

        val refusalCode = refusal(reason)
        if (refusalCode != null) {
            throw GiveBackRequestRefused(redactionRefusal())
        }

        return reason
    }

    private fun badGiveBackBody(message: String) = ErrorBody(
        code = "bad-request",
        message = message,
        next = "Send a JSON body with reason (string, 1 to 200 characters).",
    )

    private fun redactionRefusal() = ErrorBody(
        code = "bad-request",
        message = "Reason contains a token-like text or private path",
        next = "Remove each token-like text, such as a hash of 32 or more hex characters, and each private path (/home/, /Users/, ~/) from the reason. Then send it again.",
    )

    private class ClaimRequestRefused(val error: ErrorBody) : Exception(error.message)

    private class GiveBackRequestRefused(val error: ErrorBody) : Exception(error.message)

    private class EndRequestRefused(val error: ErrorBody) : Exception(error.message)

    companion object {
        const val FLAG = "lanes-claims"
        const val READ_SCOPE = "read"
        const val MAKE_CLAIM_SCOPE = "make-claim"
        const val WRITE_REQUEST_STATE_SCOPE = "write-request-state"
        val GIVE_BACK_SCOPES = setOf(MAKE_CLAIM_SCOPE, GiveBackPermission.ENVOY_SCOPE)
        const val IDEMPOTENCY_KEY_HEADER = "Idempotency-Key"
        const val SUBORG = "factory"
        const val LANE = "lanes"
        const val PRODUCT = "lanes"
        const val LIVE = false
        const val ASK_KEY_PREFIX = "lanes-claim-"
        const val ASK_KEY_HEX_LENGTH = 48
        private val LOGGER = LoggerFactory.getLogger(ClaimsController::class.java)
    }
}
