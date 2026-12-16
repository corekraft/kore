package dev.kore.flags

import org.springframework.http.MediaType
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController
import java.security.MessageDigest

@RestController
@RequestMapping("/api/v1")
class FlagsController(
    private val callers: Callers,
    private val service: FlagService,
) {
    @PutMapping("/apps/{app}/flags/{flag}")
    fun declare(
        @RequestHeader("Authorization", required = false) authorization: String?,
        @RequestHeader("Idempotency-Key", required = false) idempotencyKey: String?,
        @PathVariable app: String,
        @PathVariable flag: String,
        @RequestBody(required = false) body: String?,
    ): ResponseEntity<String> {
        val caller = callers.resolve(authorization)
        val outcome = service.declare(caller, app, flag, body, idempotencyKey, hash("PUT /apps/$app/flags/$flag", body))
        return answer(outcome)
    }

    private fun answer(outcome: Outcome): ResponseEntity<String> =
        ResponseEntity.status(outcome.status).contentType(MediaType.APPLICATION_JSON)
            .apply { if (outcome.replayed) header("Idempotent-Replayed", "true") }
            .body(outcome.body)

    private fun hash(route: String, body: String?): String =
        MessageDigest.getInstance("SHA-256").digest("$route\n${body.orEmpty()}".toByteArray()).joinToString("") { "%02x".format(it) }
}
