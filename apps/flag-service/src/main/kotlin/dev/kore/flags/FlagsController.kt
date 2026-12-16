package dev.kore.flags

import org.springframework.http.MediaType
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController
import tools.jackson.databind.json.JsonMapper
import java.security.MessageDigest

@RestController
@RequestMapping("/api/v1")
class FlagsController(
    private val callers: Callers,
    private val service: FlagService,
    private val json: JsonMapper,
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
        val outcome = service.declare(caller, app, flag, parse(body), key(idempotencyKey), hash("PUT /apps/$app/flags/$flag", body))
        return answer(outcome)
    }

    private fun answer(outcome: Outcome): ResponseEntity<String> =
        ResponseEntity.status(outcome.status).contentType(MediaType.APPLICATION_JSON).body(outcome.body)

    private fun parse(body: String?) =
        try {
            json.readTree(body ?: "")
        } catch (error: Exception) {
            throw ApiException(org.springframework.http.HttpStatus.BAD_REQUEST, "BODY_INVALID", "The body is not valid JSON.")
        }

    private fun key(value: String?): String =
        value?.takeIf { it.isNotBlank() }
            ?: throw ApiException(org.springframework.http.HttpStatus.BAD_REQUEST, "IDEMPOTENCY_KEY_REQUIRED", "Send the header Idempotency-Key on a write.")

    private fun hash(route: String, body: String?): String =
        MessageDigest.getInstance("SHA-256").digest("$route\n${body.orEmpty()}".toByteArray()).joinToString("") { "%02x".format(it) }
}
