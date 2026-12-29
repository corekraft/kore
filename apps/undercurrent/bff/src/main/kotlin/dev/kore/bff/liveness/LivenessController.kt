package dev.kore.bff.liveness

import dev.kore.bff.flags.FlagStates
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.RestController

const val LIVENESS_PATH = "/api/liveness"
const val LIVENESS_FLAG = "undercurrent.liveness-route"

@RestController
class LivenessController(private val states: FlagStates) {
    @GetMapping(LIVENESS_PATH)
    fun up(): ResponseEntity<String> =
        if (LIVENESS_FLAG in states.onNames()) {
            ResponseEntity.ok("up")
        } else {
            ResponseEntity.notFound().build()
        }
}
