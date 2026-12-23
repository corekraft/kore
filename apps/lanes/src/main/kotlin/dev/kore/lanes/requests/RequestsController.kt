package dev.kore.lanes.requests

import dev.kore.lanes.api.ErrorBody
import dev.kore.lanes.flags.FlagSource
import dev.kore.lanes.flags.isOn
import dev.kore.lanes.security.BearerGate
import dev.kore.lanes.security.GateVerdict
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

@RestController
class RequestsController(
    private val book: RequestBook,
    private val gate: BearerGate,
    private val flags: FlagSource,
) {
    @PostMapping("/requests")
    fun createRequest(
        @RequestHeader(HttpHeaders.AUTHORIZATION, required = false) authorization: String?,
        @RequestBody(required = false) body: String?,
    ): ResponseEntity<*> {
        gateOf(authorization, WRITE_SCOPE)?.let { return it }
        return try {
            val outcome = book.create(parseCreateRequest(body))
            ResponseEntity.status(if (outcome.created) HttpStatus.CREATED else HttpStatus.OK).body(outcome.request)
        } catch (refusal: RequestRefused) {
            ResponseEntity.badRequest().body(refusal.error)
        }
    }

    @GetMapping("/requests/{key}")
    fun readRequest(
        @PathVariable("key") key: String,
        @RequestHeader(HttpHeaders.AUTHORIZATION, required = false) authorization: String?,
    ): ResponseEntity<*> {
        gateOf(authorization, READ_SCOPE)?.let { return it }
        val request = book.read(key) ?: return ResponseEntity.status(HttpStatus.NOT_FOUND).body(
            ErrorBody(
                code = "request-not-found",
                message = "No request has the key `$key`.",
                next = "Send GET /requests to list the requests that exist, then send one of their keys.",
            ),
        )
        return ResponseEntity.ok(request)
    }

    @GetMapping("/requests")
    fun listRequests(
        @RequestParam(name = "product", required = false) product: String?,
        @RequestParam(name = "state", required = false) state: String?,
        @RequestHeader(HttpHeaders.AUTHORIZATION, required = false) authorization: String?,
    ): ResponseEntity<*> {
        gateOf(authorization, READ_SCOPE)?.let { return it }
        return try {
            checkRequestFilter(product, state)
            ResponseEntity.ok(book.list(product, state))
        } catch (refusal: RequestRefused) {
            ResponseEntity.badRequest().body(refusal.error)
        }
    }

    private fun gateOf(authorization: String?, scope: String): ResponseEntity<*>? {
        if (!isOn(FLAG, flags)) return ResponseEntity.notFound().build<Any>()
        val verdict = gate.check(authorization, scope)
        return if (verdict is GateVerdict.Refused) ResponseEntity.status(verdict.status).body(verdict.error) else null
    }

    companion object {
        const val FLAG = "lanes-requests"
        const val WRITE_SCOPE = "write-request-state"
        const val READ_SCOPE = "read"
    }
}
