package dev.kore.bff.liveness

import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.RestController

const val LIVENESS_PATH = "/api/liveness"

@RestController
class LivenessController {
    @GetMapping(LIVENESS_PATH) fun up(): String = "up"
}
