package dev.kore.lanes.redaction

import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class RedactionTest {
    @Test
    fun `passes a text that names a claim and holds no secret`() {
        assertThat(refusal("claim 12 ended")).isNull()
    }

    @Test
    fun `refuses a text with a ghp token and names token-shape`() {
        val token = "ghp_" + "0123456789abcdefABCDwxyz"

        assertThat(refusal("deployed with $token")).isEqualTo("token-shape")
    }

    @Test
    fun `refuses a text with a fine-grained github_pat token and names token-shape`() {
        val token = "github_pat_" + "11AAAAAA0abcdefghijk"

        assertThat(refusal("set $token in the pane")).isEqualTo("token-shape")
    }

    @Test
    fun `refuses a text with a bearer credential and names token-shape`() {
        val credential = "Bearer " + "abcdefghij0123456789"

        assertThat(refusal("header $credential")).isEqualTo("token-shape")
    }

    @Test
    fun `refuses a text with a run of 32 hexadecimal characters and names token-shape`() {
        val run = "0123456789abcdef" + "0123456789ABCDEF"

        assertThat(refusal("digest $run")).isEqualTo("token-shape")
    }

    @Test
    fun `refuses a text with an oauth, user-to-server, server-to-server or refresh token and names token-shape`() {
        for (prefix in listOf("gho_", "ghu_", "ghs_", "ghr_")) {
            val token = prefix + "0123456789abcdefABCDwxyz"

            assertThat(refusal("token $token")).describedAs(prefix).isEqualTo("token-shape")
        }
    }

    @Test
    fun `refuses a text with an AWS access key id and names token-shape`() {
        val keyId = listOf("AKIA", "IOSFODNN7EXAMPLE").joinToString("")

        assertThat(refusal("key $keyId")).isEqualTo("token-shape")
    }

    @Test
    fun `refuses a text with a JSON web token and names token-shape`() {
        val jwt =
            listOf(
                listOf("ey", "JhbGciOiJIUzI1NiJ9"),
                listOf("ey", "JzdWIiOiIxMjM0In0"),
                listOf("abcdefghij", "0123456789"),
            ).joinToString(".") { it.joinToString("") }

        assertThat(refusal("bearer $jwt")).isEqualTo("token-shape")
    }

    @Test
    fun `passes a ghp prefix followed by fewer than 20 letters or digits`() {
        val almost = "ghp_" + "0123456789abcdef"

        assertThat(refusal("prefix $almost")).isNull()
    }

    @Test
    fun `passes a run of 31 hexadecimal characters`() {
        val run = "0123456789abcdef" + "0123456789abcde"

        assertThat(refusal("digest $run")).isNull()
    }

    @Test
    fun `passes the word Bearer followed by ordinary prose`() {
        assertThat(refusal("Bearer authentication is required here")).isNull()
    }

    @Test
    fun `refuses a PKCS8 private key header with no algorithm word and names private-key`() {
        assertThat(refusal("-----BEGIN PRIVATE KEY-----")).isEqualTo("private-key")
    }

    @Test
    fun `refuses a text with a home-directory path and names private-path`() {
        for (path in listOf("/home/agent/plan.md", "/Users/agent/plan.md", "~/lanes/beads")) {
            assertThat(refusal("see $path")).describedAs(path).isEqualTo("private-path")
        }
    }

    @Test
    fun `names token-shape before private-path when a text holds both`() {
        val token = "ghp_" + "0123456789abcdefABCDwxyz"

        assertThat(refusal("see ~/lanes with $token")).isEqualTo("token-shape")
    }
}
