package dev.kore.bff.signin

import dev.kore.bff.liveness.LIVENESS_PATH

object RoutePolicy {
    val publicPatterns: List<String> =
        listOf(
            "/actuator/health",
            "/actuator/health/**",
            "/login",
            "/oauth2/**",
            "/login/oauth2/**",
            "/api/tiles",
            "/api/events",
            LIVENESS_PATH,
        )
}
