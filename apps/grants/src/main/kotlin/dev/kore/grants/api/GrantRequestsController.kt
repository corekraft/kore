package dev.kore.grants.api

import dev.kore.grants.approvers.ApprovalRights
import dev.kore.grants.approvers.Approvers
import dev.kore.grants.audit.AuditLog
import dev.kore.grants.audit.auditValue
import dev.kore.grants.caller.CALLER_ATTRIBUTE
import dev.kore.grants.caller.Caller
import dev.kore.grants.caller.CallerKind
import dev.kore.grants.service.GrantRequest
import dev.kore.grants.service.GrantService
import dev.kore.grants.service.RequestState
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.DeleteMapping
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestAttribute
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController
import java.time.Instant

@RestController
@RequestMapping("/api/v1/grant-requests")
class GrantRequestsController(
    private val service: GrantService,
    private val rights: ApprovalRights = ApprovalRights(Approvers(emptyMap())),
    private val audit: AuditLog = AuditLog.DISCARD,
) {
    @PostMapping
    fun create(
        @RequestHeader("Idempotency-Key") idempotencyKey: String,
        @RequestBody body: GrantRequestInput,
        @RequestAttribute(CALLER_ATTRIBUTE, required = false) caller: Caller?,
    ): ResponseEntity<GrantRequestView> {
        if (body.scopes.isEmpty()) {
            throw ApiException(
                HttpStatus.BAD_REQUEST,
                "The scopes list is empty. A grant request asks for at least one scope.",
                "Send at least one scope in scopes, such as [\"read\"].",
            )
        }
        val requester = requesterOf(caller, body.caller)
        val request = service.create(idempotencyKey, requester, body.provider, body.component, body.scopes.toSet())
        return ResponseEntity.status(HttpStatus.CREATED).body(GrantRequestView.of(request))
    }

    private fun requesterOf(caller: Caller?, named: String): String {
        if (caller == null) {
            return named
        }
        if (caller.kind == CallerKind.PERSON) {
            throw ApiException(
                HttpStatus.FORBIDDEN,
                "The caller `${caller.id}` is a person, and a person cannot make a grant request. Only a workload makes a request.",
                "Send the request with a workload token, which holds `kore_suborg`, of the workload that needs the grant.",
            )
        }
        if (named != caller.id) {
            throw ApiException(
                HttpStatus.FORBIDDEN,
                "The caller `$named` in the body is not the caller `${caller.id}` of the token. A request is made for the caller of its token.",
                "Send caller as `${caller.id}`, the caller named by the token, or send the request with the token of `$named`.",
            )
        }
        return caller.id
    }

    @GetMapping("/{id}")
    fun read(
        @PathVariable id: String,
        @RequestAttribute(CALLER_ATTRIBUTE, required = false) caller: Caller?,
    ): ResponseEntity<GrantRequestView> {
        val request = service.read(id)
        if (caller != null && !rights.mayRead(caller, request.provider, request.caller)) {
            recordRefusal("read", caller, id, NOT_APPROVER_OR_REQUESTER)
            throw service.unknownRequest(id)
        }
        return ResponseEntity.ok().eTag("\"${request.version}\"").body(GrantRequestView.of(request))
    }

    @GetMapping
    fun list(
        @RequestParam provider: String,
        @RequestAttribute(CALLER_ATTRIBUTE, required = false) caller: Caller?,
    ): List<GrantRequestView> =
        service.list(provider)
            .filter { caller == null || rights.mayRead(caller, provider, it.caller) }
            .map(GrantRequestView::of)

    @DeleteMapping("/{id}")
    fun remove(
        @PathVariable id: String,
        @RequestHeader("If-Match") ifMatch: String,
        @RequestAttribute(CALLER_ATTRIBUTE, required = false) caller: Caller?,
    ): ResponseEntity<Void> {
        val version = ifMatch.trim().removeSurrounding("\"").toIntOrNull()
            ?: throw ApiException(
                HttpStatus.BAD_REQUEST,
                "The If-Match header `$ifMatch` holds no version.",
                "Send If-Match with the ETag that read returns, such as \"1\".",
            )
        if (caller != null && !removable(caller, id)) {
            return ResponseEntity.noContent().build()
        }
        try {
            service.remove(id, version)
        } catch (error: NoSuchElementException) {
            return ResponseEntity.noContent().build()
        }
        return ResponseEntity.noContent().build()
    }

    private fun removable(caller: Caller, id: String): Boolean {
        val request =
            try {
                service.read(id)
            } catch (error: NoSuchElementException) {
                return false
            }
        if (rights.mayRemove(caller, request.caller)) {
            return true
        }
        if (rights.isApprover(caller, request.provider)) {
            recordRefusal("remove", caller, id, "not requester")
            throw ApiException(
                HttpStatus.FORBIDDEN,
                "The caller `${caller.id}` approves `${request.provider}`, but only the requester `${request.caller}` removes this grant request.",
                "Send the removal with the token of the requester `${request.caller}`.",
            )
        }
        recordRefusal("remove", caller, id, NOT_APPROVER_OR_REQUESTER)
        return false
    }

    private fun recordRefusal(action: String, caller: Caller, id: String, cause: String) {
        audit.record("refused $action caller=${auditValue(caller.id)} request=${auditValue(id)} cause=$cause")
    }

    private companion object {
        const val NOT_APPROVER_OR_REQUESTER = "not approver, not requester"
    }
}

data class GrantRequestInput(
    val caller: String,
    val provider: String,
    val component: String,
    val scopes: List<String>,
)

data class GrantRequestView(
    val id: String,
    val caller: String,
    val provider: String,
    val component: String,
    val scopes: Set<String>,
    val state: String,
    val createdAt: Instant,
    val expiresAt: Instant,
) {
    companion object {
        fun of(request: GrantRequest): GrantRequestView =
            GrantRequestView(
                id = request.id,
                caller = request.caller,
                provider = request.provider,
                component = request.component,
                scopes = request.scopes,
                state = stateName(request.state),
                createdAt = request.createdAt,
                expiresAt = request.expiresAt,
            )

        private fun stateName(state: RequestState): String =
            when (state) {
                RequestState.WAITING, RequestState.PENDING -> "waiting"
                RequestState.GRANTED -> "granted"
                RequestState.REFUSED -> "refused"
                RequestState.REMOVED -> "removed"
                RequestState.EXPIRED -> "expired"
            }
    }
}
