package dev.kore.flagger.evaluation

import dev.kore.flagger.api.Callers
import dev.kore.flagger.api.Role
import dev.kore.flagger.api.require
import org.springframework.http.HttpStatus
import org.springframework.http.MediaType
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RestController
import tools.jackson.databind.json.JsonMapper

@RestController
class OfrepController(
    private val callers: Callers,
    private val evaluator: Evaluator,
    private val json: JsonMapper,
) {
    @PostMapping("/ofrep/v1/evaluate/flags/{key}")
    fun evaluate(
        @RequestHeader("Authorization", required = false) authorization: String?,
        @PathVariable key: String,
        @RequestBody(required = false) body: String?,
    ): ResponseEntity<String> {
        val caller = callers.resolve(authorization)
        caller.require(Role.APP)
        val context =
            try {
                json.readTree(body ?: "").takeIf { it.isObject }?.path("context")?.takeIf { it.isObject }
            } catch (error: Exception) {
                null
            } ?: return error(key, HttpStatus.BAD_REQUEST, "PARSE_ERROR", "The body must be a JSON object with an object \"context\".")
        val targetingKey = context.path("targetingKey").takeIf { it.isString }?.stringValue()?.takeIf { it.isNotBlank() }
        return when (val result = evaluator.evaluate(caller.app!!, key, targetingKey)) {
            is Evaluation.Answer ->
                reply(
                    HttpStatus.OK,
                    linkedMapOf("key" to key, "value" to result.value, "reason" to result.reason, "variant" to if (result.value) "on" else "off"),
                )
            Evaluation.NotFound -> error(key, HttpStatus.NOT_FOUND, "FLAG_NOT_FOUND", "The service holds no serving flag $key for this app.")
            Evaluation.Unreadable ->
                error(key, HttpStatus.INTERNAL_SERVER_ERROR, "GENERAL", "The service could not read the state of the flag and holds no last good answer.")
        }
    }

    private fun error(key: String, status: HttpStatus, code: String, details: String) =
        reply(status, linkedMapOf("key" to key, "errorCode" to code, "errorDetails" to details))

    private fun reply(status: HttpStatus, body: Map<String, Any?>) =
        ResponseEntity.status(status).contentType(MediaType.APPLICATION_JSON).body(json.writeValueAsString(body))
}
