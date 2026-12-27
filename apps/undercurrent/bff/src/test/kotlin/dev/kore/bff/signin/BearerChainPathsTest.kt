package dev.kore.bff.signin

import dev.kore.bff.cockpit.FACTORY_PATH
import dev.kore.bff.cockpit.INGEST_PATH
import dev.kore.bff.cockpit.LANE_PATH
import dev.kore.bff.registration.REGISTRATION_PATH
import io.kotest.core.spec.style.DescribeSpec
import io.kotest.matchers.collections.shouldNotContain
import io.kotest.matchers.shouldBe

class BearerChainPathsTest :
    DescribeSpec({
        describe("the bearer chain") {
            it("takes the registration path beside the three publisher paths, and no other path") {
                SecurityConfiguration.BEARER_PATHS shouldBe
                    listOf(INGEST_PATH, LANE_PATH, FACTORY_PATH, REGISTRATION_PATH)
            }

            it("keeps the registration path out of the sign-in public routes") {
                RoutePolicy.publicPatterns shouldNotContain REGISTRATION_PATH
            }
        }
    })
