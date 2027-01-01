package dev.kore.lanes.spend

import dev.kore.lanes.flags.FlagSource
import dev.kore.lanes.flags.isOn
import dev.kore.lanes.security.BearerGate
import dev.kore.lanes.security.GateVerdict
import org.springframework.http.HttpHeaders
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RestController

@RestController
class SpendController(
    private val book: SpendBook,
    private val gate: BearerGate,
    private val flags: FlagSource,
) {
    @PostMapping("/spend")
    fun recordSpend(
        @RequestHeader(HttpHeaders.AUTHORIZATION, required = false) authorization: String?,
        @RequestBody(required = false) body: String?,
    ): ResponseEntity<*> {
        if (!isOn(FLAG, flags)) return ResponseEntity.notFound().build<Any>()
        val verdict = gate.check(authorization, SCOPE)
        if (verdict is GateVerdict.Refused) return ResponseEntity.status(verdict.status).body(verdict.error)
        return try {
            val outcome = book.record(parseRecordSpend(body))
            ResponseEntity.status(if (outcome.created) HttpStatus.CREATED else HttpStatus.OK).body(outcome.record)
        } catch (refusal: SpendRefused) {
            ResponseEntity.status(statusOf(refusal.error.code)).body(refusal.error)
        }
    }

    private fun statusOf(code: String): HttpStatus =
        when (code) {
            "request-not-found" -> HttpStatus.NOT_FOUND
            "entry-conflict" -> HttpStatus.CONFLICT
            else -> HttpStatus.BAD_REQUEST
        }

    companion object {
        const val FLAG = "lanes-requests"
        const val SCOPE = "record-spend"
    }
}
