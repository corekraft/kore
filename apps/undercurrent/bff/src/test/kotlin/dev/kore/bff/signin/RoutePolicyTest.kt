package dev.kore.bff.signin

import io.kotest.core.spec.style.DescribeSpec
import io.kotest.matchers.shouldBe
import org.springframework.util.AntPathMatcher

class RoutePolicyTest :
    DescribeSpec({
        val matcher = AntPathMatcher()

        fun isPublic(path: String): Boolean =
            RoutePolicy.publicPatterns.any { matcher.match(it, path) }

        describe("the route policy") {
            it(
                "makes only the health, tile, event and liveness routes public, all else needs sign-in"
            ) {
                val publicPaths =
                    listOf(
                        "/actuator/health",
                        "/actuator/health/liveness",
                        "/actuator/health/readiness",
                        "/login",
                        "/oauth2/authorization/golden-path",
                        "/login/oauth2/code/golden-path",
                        "/api/tiles",
                        "/api/events",
                        "/api/liveness",
                    )
                val protectedPaths =
                    listOf(
                        "/",
                        "/api/orders",
                        "/api/whoami",
                        "/api/liveness/extra",
                        "/api/livenessx",
                        "/api/tiles/extra",
                        "/actuator/env",
                        "/actuator/healthz",
                        "/actuator/health-admin",
                        "/oauth2x",
                    )
                publicPaths.filter { isPublic(it) } shouldBe publicPaths
                protectedPaths.filter { isPublic(it) } shouldBe emptyList()
            }
        }
    })
