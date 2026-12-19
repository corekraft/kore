package dev.kore.flagger.api

import dev.kore.flagger.evaluation.Subjects
import dev.kore.flagger.flags.FlagService
import dev.kore.flagger.flags.Outcome
import dev.kore.flagger.holds.HoldAll
import dev.kore.flagger.holds.parseHoldAll
import org.springframework.http.HttpStatus
import org.springframework.http.MediaType
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.DeleteMapping
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController
import tools.jackson.databind.json.JsonMapper
import tools.jackson.databind.node.ObjectNode
import java.security.MessageDigest

@RestController
@RequestMapping("/api/v1")
class FlagsController(
    private val callers: Callers,
    private val service: FlagService,
    private val subjects: Subjects,
    private val json: JsonMapper,
    private val holdAll: HoldAll,
) {
    @PutMapping("/hold-all")
    fun putHoldAll(
        @RequestHeader("Authorization", required = false) authorization: String?,
        @RequestHeader("Idempotency-Key", required = false) idempotencyKey: String?,
        @RequestBody(required = false) body: String?,
    ): ResponseEntity<String> {
        callers.resolve(authorization).require(Role.HOLD_MIRROR)
        if (idempotencyKey.isNullOrBlank()) {
            throw ApiException(HttpStatus.BAD_REQUEST, "IDEMPOTENCY_KEY_REQUIRED", "Send the header Idempotency-Key on a write.")
        }
        val row = holdAll.accept(parseHoldAll(body, json))
        val answer = mapOf("scope" to "all", "standing" to row.standing, "since" to "${row.since}", "reason" to row.reason, "checked_at" to "${row.checkedAt}")
        return ResponseEntity.ok().contentType(MediaType.APPLICATION_JSON).body(json.writeValueAsString(answer))
    }

    @PostMapping("/holds")
    fun placeHold(
        @RequestHeader("Authorization", required = false) authorization: String?,
        @RequestHeader("Idempotency-Key", required = false) idempotencyKey: String?,
        @RequestBody(required = false) body: String?,
    ): ResponseEntity<String> =
        answer(service.placeHold(callers.resolve(authorization), body, idempotencyKey, hash("POST /holds", body)))

    @DeleteMapping("/holds/{id}")
    fun releaseHold(
        @RequestHeader("Authorization", required = false) authorization: String?,
        @RequestHeader("Idempotency-Key", required = false) idempotencyKey: String?,
        @PathVariable id: Long,
        @RequestBody(required = false) body: String?,
    ): ResponseEntity<String> =
        answer(service.releaseHold(callers.resolve(authorization), id, body, idempotencyKey, hash("DELETE /holds/$id", body)))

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

    @GetMapping("/apps/{app}/flags/{flag}")
    fun read(
        @RequestHeader("Authorization", required = false) authorization: String?,
        @PathVariable app: String,
        @PathVariable flag: String,
    ): ResponseEntity<String> =
        ResponseEntity.ok().contentType(MediaType.APPLICATION_JSON).body(service.read(callers.resolve(authorization), app, flag))

    @GetMapping("/apps/{app}/flags")
    fun list(
        @RequestHeader("Authorization", required = false) authorization: String?,
        @PathVariable app: String,
    ): ResponseEntity<String> =
        ResponseEntity.ok().contentType(MediaType.APPLICATION_JSON).body(service.list(callers.resolve(authorization), app))

    @GetMapping("/apps/{app}/return-notices")
    fun returnNotices(
        @RequestHeader("Authorization", required = false) authorization: String?,
        @PathVariable app: String,
    ): ResponseEntity<String> =
        ResponseEntity.ok().contentType(MediaType.APPLICATION_JSON).body(service.returnNotices(callers.resolve(authorization), app))

    @GetMapping("/apps/{app}/flags/{flag}/history")
    fun history(
        @RequestHeader("Authorization", required = false) authorization: String?,
        @PathVariable app: String,
        @PathVariable flag: String,
    ): ResponseEntity<String> =
        ResponseEntity.ok().contentType(MediaType.APPLICATION_JSON).body(service.history(callers.resolve(authorization), app, flag))

    @PutMapping("/apps/{app}/flags/{flag}/audience")
    fun audience(
        @RequestHeader("Authorization", required = false) authorization: String?,
        @RequestHeader("Idempotency-Key", required = false) idempotencyKey: String?,
        @PathVariable app: String,
        @PathVariable flag: String,
        @RequestBody(required = false) body: String?,
    ): ResponseEntity<String> =
        answer(service.nameAudience(callers.resolve(authorization), app, flag, body, idempotencyKey, hash("PUT /apps/$app/flags/$flag/audience", withKeyedMembers(withKeyedUser(body)))))

    @PostMapping("/apps/{app}/flags/{flag}/stage-records")
    fun stageRecord(
        @RequestHeader("Authorization", required = false) authorization: String?,
        @RequestHeader("Idempotency-Key", required = false) idempotencyKey: String?,
        @PathVariable app: String,
        @PathVariable flag: String,
        @RequestBody(required = false) body: String?,
    ): ResponseEntity<String> =
        answer(service.postStageRecord(callers.resolve(authorization), app, flag, body, idempotencyKey, hash("POST /apps/$app/flags/$flag/stage-records", body)))

    @PostMapping("/apps/{app}/flags/{flag}/advance")
    fun advance(
        @RequestHeader("Authorization", required = false) authorization: String?,
        @RequestHeader("Idempotency-Key", required = false) idempotencyKey: String?,
        @PathVariable app: String,
        @PathVariable flag: String,
        @RequestBody(required = false) body: String?,
    ): ResponseEntity<String> =
        answer(service.advance(callers.resolve(authorization), app, flag, body, idempotencyKey, hash("POST /apps/$app/flags/$flag/advance", body)))

    @PostMapping("/apps/{app}/flags/{flag}/import")
    fun import(
        @RequestHeader("Authorization", required = false) authorization: String?,
        @RequestHeader("Idempotency-Key", required = false) idempotencyKey: String?,
        @PathVariable app: String,
        @PathVariable flag: String,
        @RequestBody(required = false) body: String?,
    ): ResponseEntity<String> =
        answer(service.import(callers.resolve(authorization), app, flag, body, idempotencyKey, hash("POST /apps/$app/flags/$flag/import", body)))

    @PostMapping("/apps/{app}/flags/{flag}/return")
    fun returnTo(
        @RequestHeader("Authorization", required = false) authorization: String?,
        @RequestHeader("Idempotency-Key", required = false) idempotencyKey: String?,
        @PathVariable app: String,
        @PathVariable flag: String,
        @RequestBody(required = false) body: String?,
    ): ResponseEntity<String> =
        answer(service.returnTo(callers.resolve(authorization), app, flag, body, idempotencyKey, hash("POST /apps/$app/flags/$flag/return", body)))

    @PostMapping("/apps/{app}/flags/{flag}/retry")
    fun retry(
        @RequestHeader("Authorization", required = false) authorization: String?,
        @RequestHeader("Idempotency-Key", required = false) idempotencyKey: String?,
        @PathVariable app: String,
        @PathVariable flag: String,
        @RequestBody(required = false) body: String?,
    ): ResponseEntity<String> =
        answer(service.retry(callers.resolve(authorization), app, flag, body, idempotencyKey, hash("POST /apps/$app/flags/$flag/retry", body)))

    @PostMapping("/apps/{app}/flags/{flag}/restore")
    fun restore(
        @RequestHeader("Authorization", required = false) authorization: String?,
        @RequestHeader("Idempotency-Key", required = false) idempotencyKey: String?,
        @PathVariable app: String,
        @PathVariable flag: String,
        @RequestBody(required = false) body: String?,
    ): ResponseEntity<String> =
        answer(service.restore(callers.resolve(authorization), app, flag, body, idempotencyKey, hash("POST /apps/$app/flags/$flag/restore", body)))

    @PostMapping("/apps/{app}/flags/{flag}/undo")
    fun undo(
        @RequestHeader("Authorization", required = false) authorization: String?,
        @RequestHeader("Idempotency-Key", required = false) idempotencyKey: String?,
        @PathVariable app: String,
        @PathVariable flag: String,
        @RequestBody(required = false) body: String?,
    ): ResponseEntity<String> =
        answer(service.undo(callers.resolve(authorization), app, flag, body, idempotencyKey, hash("POST /apps/$app/flags/$flag/undo", body)))

    @DeleteMapping("/subjects/{subject_ref}")
    fun purgeSubject(
        @RequestHeader("Authorization", required = false) authorization: String?,
        @RequestHeader("Idempotency-Key", required = false) idempotencyKey: String?,
        @PathVariable("subject_ref") subjectRef: String,
        @RequestBody(required = false) body: String?,
    ): ResponseEntity<String> =
        ResponseEntity.ok().contentType(MediaType.APPLICATION_JSON)
            .body(service.purgeSubject(callers.resolve(authorization), subjectRef, body, idempotencyKey))

    private fun answer(outcome: Outcome): ResponseEntity<String> =
        ResponseEntity.status(outcome.status).contentType(MediaType.APPLICATION_JSON)
            .apply { if (outcome.replayed) header("Idempotent-Replayed", "true") }
            .body(outcome.body)

    private fun withKeyedUser(body: String?): String? =
        try {
            val node = json.readTree(body ?: "")
            if (node is ObjectNode && node.path("user").isString) {
                node.put("user", subjects.ref(node.path("user").stringValue()).joinToString("") { "%02x".format(it) })
                json.writeValueAsString(node)
            } else {
                body
            }
        } catch (error: Exception) {
            body
        }

    private fun withKeyedMembers(body: String?): String? =
        try {
            val node = json.readTree(body ?: "")
            val members = node.path("members").filterIsInstance<ObjectNode>().filter { it.path("user").isString }
            if (node is ObjectNode && members.isNotEmpty()) {
                members.forEach { it.put("user", subjects.ref(it.path("user").stringValue()).joinToString("") { byte -> "%02x".format(byte) }) }
                json.writeValueAsString(node)
            } else {
                body
            }
        } catch (error: Exception) {
            body
        }

    private fun hash(route: String, body: String?): String =
        MessageDigest.getInstance("SHA-256").digest("$route\n${body.orEmpty()}".toByteArray()).joinToString("") { "%02x".format(it) }
}
