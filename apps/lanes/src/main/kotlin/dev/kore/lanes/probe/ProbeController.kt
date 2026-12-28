package dev.kore.lanes.probe

import dev.kore.lanes.flags.FlagSource
import dev.kore.lanes.flags.isOn
import dev.kore.lanes.security.BearerGate
import dev.kore.lanes.security.GateVerdict
import org.springframework.http.HttpHeaders
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RestController

@RestController
class ProbeController(private val gate: BearerGate, private val flags: FlagSource) {
    @GetMapping(PATH)
    fun read(@RequestHeader(HttpHeaders.AUTHORIZATION, required = false) authorization: String?): ResponseEntity<*> {
        if (!isOn(CLAIMS_FLAG, flags)) return ResponseEntity.notFound().build<Any>()
        return when (val verdict = gate.check(authorization, READ_SCOPE)) {
            is GateVerdict.Admitted -> ResponseEntity.ok(ProbeResponse(status = "ok"))
            is GateVerdict.Refused -> ResponseEntity.status(verdict.status).body(verdict.error)
        }
    }

    companion object {
        const val PATH = "/probe/read"
        const val CLAIMS_FLAG = "lanes-claims"
        const val READ_SCOPE = "read"
    }
}

data class ProbeResponse(val status: String)
