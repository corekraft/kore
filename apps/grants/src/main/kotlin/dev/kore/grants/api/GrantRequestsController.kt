package dev.kore.grants.api

import dev.kore.grants.service.GrantRequest
import dev.kore.grants.service.GrantService
import dev.kore.grants.service.RequestState
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.DeleteMapping
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController
import java.time.Instant

@RestController
@RequestMapping("/api/v1/grant-requests")
class GrantRequestsController(private val service: GrantService) {
    @PostMapping
    fun create(
        @RequestHeader("Idempotency-Key") idempotencyKey: String,
        @RequestBody body: GrantRequestInput,
    ): ResponseEntity<GrantRequestView> {
        if (body.scopes.isEmpty()) {
            throw ApiException(
                HttpStatus.BAD_REQUEST,
                "The scopes list is empty. A grant request asks for at least one scope.",
                "Send at least one scope in scopes, such as [\"read\"].",
            )
        }
        val request = service.create(idempotencyKey, body.caller, body.provider, body.component, body.scopes.toSet())
        return ResponseEntity.status(HttpStatus.CREATED).body(GrantRequestView.of(request))
    }

    @GetMapping("/{id}")
    fun read(@PathVariable id: String): ResponseEntity<GrantRequestView> {
        val request = service.read(id)
        return ResponseEntity.ok().eTag("\"${request.version}\"").body(GrantRequestView.of(request))
    }

    @GetMapping
    fun list(@RequestParam provider: String): List<GrantRequestView> =
        service.list(provider).map(GrantRequestView::of)

    @DeleteMapping("/{id}")
    fun remove(
        @PathVariable id: String,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<Void> {
        val version = ifMatch.trim().removeSurrounding("\"").toIntOrNull()
            ?: throw ApiException(
                HttpStatus.BAD_REQUEST,
                "The If-Match header `$ifMatch` holds no version.",
                "Send If-Match with the ETag that read returns, such as \"1\".",
            )
        try {
            service.remove(id, version)
        } catch (error: NoSuchElementException) {
            return ResponseEntity.noContent().build()
        }
        return ResponseEntity.noContent().build()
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
