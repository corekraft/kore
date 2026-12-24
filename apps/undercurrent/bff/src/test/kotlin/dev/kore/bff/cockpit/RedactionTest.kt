package dev.kore.bff.cockpit

import io.kotest.core.spec.style.DescribeSpec
import io.kotest.matchers.shouldBe
import tools.jackson.databind.json.JsonMapper

internal val textsWithAPathStart =
    listOf("read [/invented]", "read </invented>", "read first,/invented")

class RedactionTest :
    DescribeSpec({
        val mapper = JsonMapper.builder().build()

        describe("the redaction check of a snapshot post") {
            it("refuses a post with a GitHub token") {
                for (token in listOf("ghp_" + "0123456789abcdef", "github_pat_" + "11AAAAAA0abc")) {
                    val post =
                        mapper.readTree(
                            """{"services":[{"name":"undercurrent","note":"deployed with $token"}]}"""
                        )

                    findSecrets(post) shouldBe listOf("/services/0/note")
                }
            }

            it("refuses a post with key material") {
                val header = "-----BEGIN PRIVATE" + " KEY-----"
                val post =
                    mapper.readTree("""{"services":[{"name":"undercurrent","key":"$header"}]}""")

                findSecrets(post) shouldBe listOf("/services/0/key")
            }

            it("refuses a post with a home-directory path") {
                for (path in listOf("/home/agent/plan.md", "/Users/agent/plan.md", "~/plan.md")) {
                    val post =
                        mapper.readTree("""{"services":[{"name":"undercurrent","file":"$path"}]}""")

                    findSecrets(post) shouldBe listOf("/services/0/file")
                }
            }

            it("refuses a path wherever it starts") {
                val others =
                    listOf(
                        "/invented",
                        "https://example.test/invented",
                        "https://github.com/corekraft,/invented",
                        "https://github.com/other/invented",
                        "https://github.com/corekraft",
                    )
                for (text in textsWithAPathStart + others) {
                    val post = mapper.readTree("""{"note":"$text"}""")

                    findSecrets(post) shouldBe listOf("/note")
                }
            }

            it("passes a slash after a letter or a digit, and an allowed https address") {
                for (text in
                    listOf(
                        "and/or 24/7",
                        "infra/plans/invented.md",
                        "https://github.com/corekraft/kore/pull/1",
                        "see (https://github.com/corekraft/kore), then stop",
                    )) {
                    val post = mapper.readTree("""{"note":"$text"}""")

                    findSecrets(post) shouldBe emptyList()
                }
            }

            it("passes a clean post") {
                val post =
                    mapper.readTree(
                        """
                        {"services":[{"name":"undercurrent","repo":"https://github.com/corekraft/undercurrent",
                          "note":"a link start/homepage and a ghp without underscore",
                          "ideas":[{"title":"Show the cockpit","flag":null,"stage":"building"}]}]}
                        """
                            .trimIndent()
                    )

                findSecrets(post) shouldBe emptyList()
            }

            it("names the JSON pointer of each offending string and not the string itself") {
                val post =
                    mapper.readTree(
                        """{"a":"${"ghp_" + "0123456789abcdef"}","b":[{"c":"/home/agent"}],"d/e~f":"~/x"}"""
                    )

                findSecrets(post) shouldBe listOf("/a", "/b/0/c", "/d~1e~0f")
            }

            it("ignores numbers, booleans and nulls") {
                val post =
                    mapper.readTree("""{"count":3,"ok":true,"missing":null,"list":[1,false]}""")

                findSecrets(post) shouldBe emptyList()
            }
        }
    })
