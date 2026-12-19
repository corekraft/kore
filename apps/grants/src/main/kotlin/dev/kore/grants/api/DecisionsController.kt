package dev.kore.grants.api

import dev.kore.grants.service.Decision
import dev.kore.grants.service.Grant
import dev.kore.grants.service.GrantService
import dev.kore.grants.service.OutcomeConflictException
import dev.kore.grants.service.StaleVersionException
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController
import java.time.Instant

@RestController
class DecisionsController(private val service: GrantService) {
    @PostMapping("/api/v1/grant-requests/{id}/decision")
    fun decide(
        @PathVariable id: String,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @RequestBody body: DecisionInput,
    ): ResponseEntity<GrantRequestView> {
        val decision = decisionOf(body.decision)
        val decidedBy =
            body.decidedBy?.takeIf { it.isNotBlank() }
                ?: throw ApiException(
                    HttpStatus.BAD_REQUEST,
                    "No decidedBy came with the decision. The decision names the person who decides.",
                    "Send decidedBy with the name of the person who decides, such as \"reviewer-b\".",
                )
        val current = service.read(id)
        if (current.caller == decidedBy) {
            throw ApiException(
                HttpStatus.FORBIDDEN,
                "The decidedBy is the caller of this grant request, so the caller may not decide it.",
                "Send decidedBy as the provider that decides this grant request, not as its caller.",
            )
        }
        val expectedVersion = ifMatch?.let { versionOf(it) } ?: current.version
        val request =
            try {
                service.decide(id, decision, body.reason.orEmpty(), decidedBy, expectedVersion)
            } catch (error: StaleVersionException) {
                throw ApiException(
                    HttpStatus.PRECONDITION_FAILED,
                    "The grant request changed after it was read, so its version is no longer the one the decision names.",
                    "Read the grant request, then send the decision again with If-Match set to the ETag that the read returns, such as \"2\".",
                    retryable = true,
                )
            } catch (error: OutcomeConflictException) {
                throw ApiException(
                    HttpStatus.CONFLICT,
                    error.message ?: "The grant request has a stored outcome that differs from the decision.",
                    "Read the grant request to see its state. A decision that matches the stored outcome answers 200.",
                )
            }
        return ResponseEntity.ok(GrantRequestView.of(request))
    }

    @PostMapping("/api/v1/grants/{id}/revoke")
    fun revoke(@PathVariable id: String, @RequestBody body: RevocationInput): ResponseEntity<GrantView> =
        ResponseEntity.ok(GrantView.of(service.revoke(id, body.reason.orEmpty())))

    @GetMapping("/api/v1/grants")
    fun list(
        @RequestParam provider: String,
        @RequestParam(required = false) caller: String?,
    ): List<GrantView> = service.listGrants(provider, caller).map(GrantView::of)

    private fun decisionOf(name: String?): Decision =
        when (name) {
            "approve" -> Decision.APPROVE
            "refuse" -> Decision.REFUSE
            else ->
                throw ApiException(
                    HttpStatus.BAD_REQUEST,
                    "No decision named `${name ?: "none"}`. The decision is approve or refuse.",
                    "Send decision as approve or refuse.",
                )
        }

    private fun versionOf(ifMatch: String): Int =
        ifMatch.trim().removeSurrounding("\"").toIntOrNull()
            ?: throw ApiException(
                HttpStatus.BAD_REQUEST,
                "The If-Match header `$ifMatch` holds no version.",
                "Send If-Match with the ETag that read returns, such as \"1\", or leave the header out.",
            )
}

data class DecisionInput(
    val decision: String?,
    val reason: String?,
    val decidedBy: String?,
)

data class RevocationInput(
    val reason: String?,
)

data class GrantView(
    val id: String,
    val requestId: String,
    val caller: String,
    val provider: String,
    val component: String,
    val scopes: Set<String>,
    val grantedAt: Instant,
    val revokedAt: Instant?,
    val decidedBy: String?,
) {
    companion object {
        fun of(grant: Grant): GrantView =
            GrantView(
                id = grant.id,
                requestId = grant.id,
                caller = grant.caller,
                provider = grant.provider,
                component = grant.component,
                scopes = grant.scopes,
                grantedAt = grant.grantedAt,
                revokedAt = grant.revokedAt,
                decidedBy = grant.decidedBy,
            )
    }
}
