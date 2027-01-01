package dev.kore.lanes.weights

import dev.kore.lanes.api.ErrorBody
import dev.kore.lanes.flags.FlagSource
import dev.kore.lanes.flags.isOn
import dev.kore.lanes.github.githubRefusalBody
import dev.kore.lanes.security.BearerGate
import dev.kore.lanes.security.GateVerdict
import org.springframework.http.HttpHeaders
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RestController

@RestController
class SlotsController(
    private val board: SlotBoard,
    private val gate: BearerGate,
    private val flags: FlagSource,
) {
    @PutMapping("/slots")
    fun setSlots(
        @RequestHeader(HttpHeaders.AUTHORIZATION, required = false) authorization: String?,
        @RequestHeader(IDEMPOTENCY_KEY_HEADER, required = false) idempotencyKey: String?,
        @RequestBody(required = false) body: String?,
    ): ResponseEntity<*> {
        if (!isOn(FLAG, flags)) return ResponseEntity.notFound().build<Any>()
        val verdict = gate.check(authorization, SET_WEIGHT_SCOPE)
        if (verdict !is GateVerdict.Admitted) return ResponseEntity.status((verdict as GateVerdict.Refused).status).body(verdict.error)
        val key = try {
            parseIdempotencyKey(idempotencyKey)
        } catch (refusal: WeightRefused) {
            return ResponseEntity.badRequest().body(refusal.error)
        }
        val request = try {
            parseSetSlots(body)
        } catch (refusal: SlotRefused) {
            return ResponseEntity.badRequest().body(refusal.error)
        }
        return when (val outcome = board.setSlots(key, request.total, request.reason, request.version, verdict.identity)) {
            is SetSlotsOutcome.StaleVersion -> ResponseEntity.status(HttpStatus.CONFLICT)
                .body(staleVersion(request.version, outcome.current))
            SetSlotsOutcome.KeyReused -> ResponseEntity.badRequest().body(keyReused())
            SetSlotsOutcome.Written, SetSlotsOutcome.Unchanged, SetSlotsOutcome.Repeated ->
                ResponseEntity.noContent().build<Any>()
        }
    }

    @GetMapping("/slots")
    fun getSlots(
        @RequestHeader(HttpHeaders.AUTHORIZATION, required = false) authorization: String?,
    ): ResponseEntity<*> {
        if (!isOn(FLAG, flags)) return ResponseEntity.notFound().build<Any>()
        val verdict = gate.check(authorization, READ_SCOPE)
        if (verdict is GateVerdict.Refused) return ResponseEntity.status(verdict.status).body(verdict.error)
        return when (val outcome = board.getSlots()) {
            is GetSlotsOutcome.Done -> ResponseEntity.ok(outcome.slots)
            is GetSlotsOutcome.Refused ->
                ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).body(githubRefusalBody(outcome.result))
        }
    }

    private fun staleVersion(sent: Long, current: Long) = ErrorBody(
        code = "version-stale",
        message = "The version $sent of the slots is not the current version $current. Lanes stored no total.",
        next = "Read GET /slots, then send the change again with a new Idempotency-Key and the version that GET /slots shows. If GET /slots shows version 0, send version 0.",
    )

    private fun keyReused() = ErrorBody(
        code = "bad-request",
        message = "Refused, key reused: the Idempotency-Key completed for another slots change. Lanes keeps the key of each change that it answered with 204, and keys and versions stay in the Lanes database. With no database, they last only until a restart.",
        next = "Send the change again with a new Idempotency-Key for a new change, or with the same total, reason and version as the first call.",
    )

    companion object {
        private const val FLAG = "lanes-weights"
        const val SET_WEIGHT_SCOPE = "set-weight"
        const val READ_SCOPE = "read"
    }
}
