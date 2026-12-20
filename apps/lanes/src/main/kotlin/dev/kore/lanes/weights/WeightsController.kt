package dev.kore.lanes.weights

import dev.kore.lanes.api.ErrorBody
import dev.kore.lanes.flags.FlagSource
import dev.kore.lanes.flags.isOn
import dev.kore.lanes.security.BearerGate
import dev.kore.lanes.security.GateVerdict
import org.springframework.http.HttpHeaders
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RestController

@RestController
class WeightsController(
    private val board: WeightBoard,
    private val gate: BearerGate,
    private val flags: FlagSource,
) {
    @PutMapping("/weights/{product}")
    fun setWeight(
        @PathVariable product: String,
        @RequestHeader(HttpHeaders.AUTHORIZATION, required = false) authorization: String?,
        @RequestBody(required = false) body: String?,
    ): ResponseEntity<*> {
        if (!isOn(FLAG, flags)) return ResponseEntity.notFound().build<Any>()
        val verdict = gate.check(authorization, SET_WEIGHT_SCOPE)
        if (verdict is GateVerdict.Refused) return ResponseEntity.status(verdict.status).body(verdict.error)
        val request = try {
            parseSetWeight(body)
        } catch (refusal: WeightRefused) {
            return ResponseEntity.badRequest().body(refusal.error)
        }
        board.setWeight(product, request.weight, request.reason)
        return ResponseEntity.noContent().build<Any>()
    }

    @GetMapping("/weights")
    fun listWeights(
        @RequestHeader(HttpHeaders.AUTHORIZATION, required = false) authorization: String?,
    ): ResponseEntity<*> {
        if (!isOn(FLAG, flags)) return ResponseEntity.notFound().build<Any>()
        val verdict = gate.check(authorization, READ_SCOPE)
        if (verdict is GateVerdict.Refused) return ResponseEntity.status(verdict.status).body(verdict.error)
        return ResponseEntity.ok(board.listWeights())
    }

    companion object {
        const val FLAG = "lanes-weights"
        const val SET_WEIGHT_SCOPE = "set-weight"
        const val READ_SCOPE = "read"
    }
}
