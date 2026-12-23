package dev.kore.bff.health

import dev.kore.bff.flags.FlagStates
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.RestController

internal const val BFF_HEALTH_FLAG = "undercurrent.bff-health-route"
internal const val BFF_HEALTH_PATH = "/api/health"

@RestController
class BffHealthRoute(private val states: FlagStates) {
    @GetMapping(BFF_HEALTH_PATH)
    fun read(): ResponseEntity<Map<String, String>> =
        if (BFF_HEALTH_FLAG in states.onNames()) {
            ResponseEntity.ok(mapOf("status" to "UP"))
        } else {
            ResponseEntity.notFound().build()
        }
}
