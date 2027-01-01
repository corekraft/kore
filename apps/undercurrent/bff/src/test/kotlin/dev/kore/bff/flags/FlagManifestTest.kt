package dev.kore.bff.flags

import io.kotest.core.spec.style.DescribeSpec
import io.kotest.matchers.shouldBe
import tools.jackson.databind.json.JsonMapper

class FlagManifestTest :
    DescribeSpec({
        describe("the flags.yaml manifest") {
            it("lists the flag names of a manifest in the order the manifest declares them") {
                val manifest =
                    FlagManifest.parse(
                        """
                        {"service":"undercurrent","flags":[
                          {"name":"undercurrent.cockpit-screen"},
                          {"name":"undercurrent.new-search"}
                        ]}
                        """
                            .trimIndent()
                    )

                manifest.names shouldBe
                    listOf("undercurrent.cockpit-screen", "undercurrent.new-search")
            }

            it(
                "names each declared flag in the flags.yaml on the classpath, in declaration order"
            ) {
                val text =
                    javaClass.getResourceAsStream("/flags.yaml")!!.use {
                        it.readBytes().decodeToString()
                    }

                FlagManifest.parse(text).names shouldBe
                    listOf(
                        "undercurrent.cockpit-screen",
                        "undercurrent.cockpit-ingest",
                        "undercurrent.cockpit-availability",
                        "undercurrent.cockpit-heartbeat",
                        "undercurrent.cockpit-records",
                        "undercurrent.cockpit-snapshot",
                        "undercurrent.cockpit-activation-source",
                        "undercurrent.cockpit-lanes",
                        "undercurrent.cockpit-lane-limits",
                        "undercurrent.cockpit-factory",
                        "undercurrent.cockpit-uptime-strip",
                        "undercurrent.cockpit-glance-stages",
                        "undercurrent.cockpit-product-card",
                        "undercurrent.cockpit-lane-publish",
                        "undercurrent.cockpit-text-check",
                        "undercurrent.tile-probe-rate-limit",
                        "undercurrent.cockpit-mandate-values",
                        "undercurrent.cockpit-feature-cells",
                        "undercurrent.cockpit-platform-cards",
                        "undercurrent.liveness-route",
                        "undercurrent.bff-health-route",
                        "undercurrent.session-end",
                        "undercurrent.outside-check",
                        "undercurrent.signin-test-read-only",
                        "undercurrent.registration",
                        "undercurrent.cockpit-lane-subjects",
                        "undercurrent.cockpit-sandboxes",
                    )
            }

            it(
                "ships the sign-in test read-only flag off as feature-flagged, with an owner and expiry"
            ) {
                val text =
                    javaClass.getResourceAsStream("/flags.yaml")!!.use {
                        it.readBytes().decodeToString()
                    }
                val flag =
                    JsonMapper.builder().build().readTree(text).get("flags").first {
                        it.get("name").asString() == "undercurrent.signin-test-read-only"
                    }

                flag.get("default").booleanValue() shouldBe false
                flag.get("owner").asString() shouldBe "undercurrent-lead"
                flag.get("safetyPattern").asString() shouldBe "feature-flagged"
                flag.get("expiry").asString() shouldBe "2027-06-30"
            }

            it("ships the platform cards flag off as feature-flagged, with an owner and expiry") {
                val text =
                    javaClass.getResourceAsStream("/flags.yaml")!!.use {
                        it.readBytes().decodeToString()
                    }
                val flag =
                    JsonMapper.builder().build().readTree(text).get("flags").first {
                        it.get("name").asString() == "undercurrent.cockpit-platform-cards"
                    }

                flag.get("default").booleanValue() shouldBe false
                flag.get("owner").asString() shouldBe "undercurrent-lead"
                flag.get("safetyPattern").asString() shouldBe "feature-flagged"
                flag.get("expiry").asString() shouldBe "2027-06-30"
            }

            it("ships the mandate values flag off as feature-flagged, with an owner and expiry") {
                val text =
                    javaClass.getResourceAsStream("/flags.yaml")!!.use {
                        it.readBytes().decodeToString()
                    }
                val flag =
                    JsonMapper.builder().build().readTree(text).get("flags").first {
                        it.get("name").asString() == "undercurrent.cockpit-mandate-values"
                    }

                flag.get("default").booleanValue() shouldBe false
                flag.get("owner").asString() shouldBe "undercurrent-lead"
                flag.get("safetyPattern").asString() shouldBe "feature-flagged"
                flag.get("expiry").asString() shouldBe "2027-06-30"
            }

            it(
                "ships the activation source flag off, as feature-flagged with an owner and an expiry"
            ) {
                val text =
                    javaClass.getResourceAsStream("/flags.yaml")!!.use {
                        it.readBytes().decodeToString()
                    }
                val flag =
                    JsonMapper.builder().build().readTree(text).get("flags").first {
                        it.get("name").asString() == "undercurrent.cockpit-activation-source"
                    }

                flag.get("default").booleanValue() shouldBe false
                flag.get("owner").asString() shouldBe "undercurrent-lead"
                flag.get("safetyPattern").asString() shouldBe "feature-flagged"
                flag.get("expiry").asString() shouldBe "2027-06-30"
            }

            it("ships the lane limits flag off as feature-flagged, with an owner and expiry") {
                val text =
                    javaClass.getResourceAsStream("/flags.yaml")!!.use {
                        it.readBytes().decodeToString()
                    }
                val flag =
                    JsonMapper.builder().build().readTree(text).get("flags").first {
                        it.get("name").asString() == "undercurrent.cockpit-lane-limits"
                    }

                flag.get("default").booleanValue() shouldBe false
                flag.get("owner").asString() shouldBe "undercurrent-lead"
                flag.get("safetyPattern").asString() shouldBe "feature-flagged"
                flag.get("expiry").asString() shouldBe "2027-06-30"
            }

            it("ships the liveness route flag off, feature-flagged, with an owner and an expiry") {
                val text =
                    javaClass.getResourceAsStream("/flags.yaml")!!.use {
                        it.readBytes().decodeToString()
                    }
                val flag =
                    JsonMapper.builder().build().readTree(text).get("flags").first {
                        it.get("name").asString() == "undercurrent.liveness-route"
                    }

                flag.get("default").booleanValue() shouldBe false
                flag.get("owner").asString() shouldBe "undercurrent-lead"
                flag.get("safetyPattern").asString() shouldBe "feature-flagged"
                flag.get("expiry").asString() shouldBe "2027-06-30"
            }
        }
    })
