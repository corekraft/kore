package dev.kore.bff.flags

import io.kotest.core.spec.style.DescribeSpec
import io.kotest.matchers.shouldBe
import java.nio.file.Files
import java.nio.file.Path
import org.springframework.mock.env.MockEnvironment

class FlagConfigurationTest :
    DescribeSpec({
        describe("the flag state file") {
            it(
                "reads the flag state from the path the BFF reads today when no start property names one"
            ) {
                flagStatePath(MockEnvironment()) shouldBe Path.of("/etc/kore/flags/flags.json")
            }

            it(
                "reads the flag state from the path that the start property undercurrent.flags.state-file names"
            ) {
                val environment =
                    MockEnvironment()
                        .withProperty("undercurrent.flags.state-file", "/run/test/flags.json")

                flagStatePath(environment) shouldBe Path.of("/run/test/flags.json")
            }

            it("reads the flags that are on from the file that the start property names") {
                val file = Files.createTempFile("undercurrent-flags", ".json")
                try {
                    Files.writeString(file, """{"undercurrent.signin-test-read-only":true}""")
                    val environment =
                        MockEnvironment()
                            .withProperty("undercurrent.flags.state-file", file.toString())

                    FlagConfiguration().flagStates(environment).onNames() shouldBe
                        setOf("undercurrent.signin-test-read-only")
                } finally {
                    Files.deleteIfExists(file)
                }
            }
        }
    })
