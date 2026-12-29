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
            it("makes only health, sign-in, tile, event routes public, others sign in") {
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
                        "/api/health",
                    )
                val protectedPaths =
                    listOf(
                        "/",
                        "/api/healthz",
                        "/api/health/extra",
                        "/api/orders",
                        "/api/whoami",
                        "/api/liveness",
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
