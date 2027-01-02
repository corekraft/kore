package dev.kore.lanes.wayfinder

import dev.kore.lanes.flags.FlagSource
import dev.kore.lanes.flags.isOn
import dev.kore.lanes.security.BearerGate
import dev.kore.lanes.security.GateVerdict
import org.springframework.http.HttpHeaders
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RestController

@RestController
class WayfinderController(
    private val gate: BearerGate,
    private val flags: FlagSource,
    private val changes: ChangeLog,
) {
    @GetMapping(PATH)
    fun version(@RequestHeader(HttpHeaders.AUTHORIZATION, required = false) authorization: String?): ResponseEntity<*> {
        if (!isOn(FLAG, flags)) return ResponseEntity.notFound().build<Any>()
        return when (val verdict = gate.check(authorization, READ_SCOPE)) {
            is GateVerdict.Admitted -> lastVersion()
            is GateVerdict.Refused -> ResponseEntity.status(verdict.status).body(verdict.error)
        }
    }

    private fun lastVersion(): ResponseEntity<*> =
        try {
            ResponseEntity.ok(WayfinderVersion(version = changes.lastVersion()))
        } catch (unavailable: ChangeLogUnavailable) {
            ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).body(unavailable.error)
        }

    companion object {
        const val PATH = "/wayfinder"
        const val FLAG = "lanes-wayfinder"
        const val READ_SCOPE = "read"
    }
}

data class WayfinderVersion(val version: Long)
