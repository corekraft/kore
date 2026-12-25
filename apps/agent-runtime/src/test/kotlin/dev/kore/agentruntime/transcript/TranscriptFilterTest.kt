package dev.kore.agentruntime.transcript

import dev.kore.agentruntime.credentials.madeUpCredential
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Test

private fun filler(n: Int): String = "Q7".repeat(n / 2)

private fun randomString(length: Int): String {
    val alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789"
    val random = java.util.Random(7)
    return (1..length).map { alphabet[random.nextInt(alphabet.length)] }.joinToString("")
}

private fun jsonWebToken(): String = listOf("eyJ" + "hbGciOiJIUzI1NiJ9", filler(30), filler(30)).joinToString(".")

private fun assertMasks(text: String, secret: String) {
    val masked = TranscriptFilter.mask(text)
    assertFalse(masked.contains(secret), "the secret stays unmasked")
    assertEquals(text.length, masked.length, "the masked text changes its length")
}

class TranscriptFilterTest {
    @Test
    fun `masks a Claude API key`() {
        val key = madeUpCredential("api03")

        assertMasks("ANTHROPIC_KEY=$key", key)
    }

    @Test
    fun `masks the key name of a Claude sign-in file`() {
        assertMasks("{\"claudeAiOauth\": {\"x\": 1}}", "claudeAiOauth")
    }

    @Test
    fun `masks a Claude OAuth access token and refresh token`() {
        val access = filler(40)
        val refresh = filler(40)

        assertMasks("{\"accessToken\": \"$access\"}", access)
        assertMasks("{\"refreshToken\": \"$refresh\"}", refresh)
    }

    @Test
    fun `masks a JSON Web Token`() {
        val token = jsonWebToken()

        assertMasks("token=$token", token)
    }

    @Test
    fun `masks a bearer token in an Authorization header`() {
        val value = filler(40)

        assertMasks("Authorization: Bearer $value", value)
    }

    @Test
    fun `masks a basic credential in an Authorization header`() {
        val value = filler(32)

        assertMasks("Authorization: Basic $value", value)
    }

    @Test
    fun `masks each kind of GitHub token`() {
        listOf("ghp_", "gho_", "ghu_", "ghs_", "ghr_").forEach { prefix ->
            val token = prefix + filler(36)

            assertMasks("token $token", token)
        }
        val fineGrained = "github" + "_pat_" + filler(60)

        assertMasks("token $fineGrained", fineGrained)
    }

    @Test
    fun `masks a GitHub App installation token in a log line`() {
        val token = "ghs" + "_" + filler(36)

        assertMasks("installation token $token", token)
    }

    @Test
    fun `masks an AWS access key ID`() {
        listOf("AKIA", "ASIA").forEach { prefix ->
            val keyId = prefix + filler(16)

            assertMasks("key $keyId", keyId)
        }
    }

    @Test
    fun `masks a Google API key`() {
        val key = "AIza" + filler(35)

        assertMasks("key $key", key)
    }

    @Test
    fun `masks a Slack token`() {
        val token = "xox" + "b-" + filler(30)

        assertMasks("slack $token", token)
    }

    @Test
    fun `masks a Stripe live or test secret key`() {
        listOf("live", "test").forEach { mode ->
            val key = "sk_" + mode + "_" + filler(24)

            assertMasks(key, key)
        }
    }

    @Test
    fun `masks a private key block`() {
        val body = filler(64)
        val block = "-----BEGIN RSA PRIVATE KEY-----\n$body\n-----END RSA PRIVATE KEY-----"

        assertMasks(block, body)
    }

    @Test
    fun `masks an age secret identity`() {
        val identity = "AGE-SECRET-KEY-1" + filler(58)

        assertMasks(identity, identity)
    }

    @Test
    fun `masks the value of a Cookie header`() {
        val value = filler(40)

        assertMasks("Cookie: session=$value", value)
    }

    @Test
    fun `masks the value of a Set-Cookie header`() {
        val value = filler(40)

        assertMasks("Set-Cookie: session=$value", value)
    }

    @Test
    fun `masks the password in a URL and keeps the host`() {
        val password = filler(20)

        assertMasks("https://user:$password@example.invalid/x", password)
    }

    @Test
    fun `masks the value of a password assignment`() {
        val value = filler(20)

        assertMasks("PASSWORD=$value", value)
    }

    @Test
    fun `masks the value of a token line in a kubeconfig`() {
        val value = filler(40)

        assertMasks("token: $value", value)
    }

    @Test
    fun `masks a service account token read from a token file`() {
        val token = jsonWebToken()

        assertMasks(token, token)
    }

    @Test
    fun `masks an unknown long random string beside token, key, password or secret`() {
        val value = randomString(32)

        listOf("token: $value", "key=$value", "password $value", "secret: $value").forEach { text ->
            assertMasks(text, value)
        }
    }

    @Test
    fun `masks the value of an environment name that ends in a secret word`() {
        val value = filler(20)

        listOf("DB_PASSWORD", "API_KEY", "CLIENT_SECRET", "GITHUB_TOKEN", "AWS_SECRET_ACCESS_KEY", "PGPASSWORD")
            .forEach { name -> assertMasks("$name=$value", value) }
    }

    @Test
    fun `masks a quoted value after a password, token or secret word`() {
        val double = filler(20)
        val single = filler(22)
        val yaml = filler(24)

        assertMasks("PASSWORD=\"$double\"", double)
        assertMasks("token='$single'", single)
        assertMasks("secret: \"$yaml\"", yaml)
    }

    @Test
    fun `masks the value of a quoted JSON or YAML key that names a secret`() {
        val password = filler(20)
        val clientSecret = filler(22)
        val accessToken = filler(24)
        val refreshToken = filler(26)

        assertMasks("\"password\":\"$password\"", password)
        assertMasks("\"client_secret\": \"$clientSecret\"", clientSecret)
        assertMasks("\"access_token\": \"$accessToken\"", accessToken)
        assertMasks("\"refresh_token\": \"$refreshToken\"", refreshToken)
    }

    @Test
    fun `masks the password of a URL whose user name is empty`() {
        val password = filler(20)

        assertMasks("https://:$password@example.invalid/x", password)
    }

    @Test
    fun `masks a quoted value that follows a token or password after a space`() {
        val token = filler(24)
        val password = filler(26)

        assertMasks("token \"$token\"", token)
        assertMasks("--password '$password'", password)
    }

    @Test
    fun `masks a password and its value escaped inside a JSON string`() {
        val value = filler(20)

        assertMasks("{\\\"password\\\":\\\"$value\\\"}", value)
    }

    @Test
    fun `masks a quoted password that holds a backslash, plain and escaped inside a JSON string`() {
        val head = filler(10)
        val tail = filler(10)

        assertMasks("PASSWORD=\"$head\\$tail\"", head + "\\" + tail)
        assertMasks("{\\\"password\\\":\\\"$head\\\\$tail\\\"}", head + "\\\\" + tail)
    }

    @Test
    fun `masks a value after a passphrase or a credential word`() {
        val passphrase = filler(20)
        val credential = filler(22)

        assertMasks("passphrase=$passphrase", passphrase)
        assertMasks("credential: $credential", credential)
    }

    @Test
    fun `keeps the text around a masked form and its length`() {
        val token = "ghp" + "_" + filler(36)

        val masked = TranscriptFilter.mask("before $token after")

        assertEquals("before " + "*".repeat(token.length) + " after", masked)
    }
}
